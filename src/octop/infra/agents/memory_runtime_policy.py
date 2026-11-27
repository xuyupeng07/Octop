"""Read block for per-agent memory documents.

``octop-harness`` always appends workspace ``USER.md`` / ``MEMORY.md`` to the
memory sources, and its ``memory_enabled=False`` policy still tells the model
to edit those files.  The product now sources memory exclusively from the
per-user company context, so this module strips those two files from the runtime
memory paths and replaces the harness memory policy prompt.

The patch is intentionally a host-side compatibility shim: it disappears once
``octop-harness`` exposes a first-class "no workspace memory documents" switch.
"""

from __future__ import annotations

import threading
from pathlib import PurePosixPath
from typing import Any

from octop.infra.agents.settings.memory_switch import AGENT_MEMORY_ENABLED

_BLOCKED_NAMES = frozenset({"USER.md", "MEMORY.md"})

_LOCK = threading.Lock()
_INSTALLED = False

_ZH_POLICY = """## 记忆

企业上下文是唯一的记忆来源，位于系统提示的 <company_context> 中；它按用户隔离，属于当前用户。
工作区内的业务文档可以作为事实参考，但 USER.md、MEMORY.md 等个人记忆文档不会被加载；不要读取、修改或依赖它们。

不要调用 memory_search、memory_get 或 memory_save。
企业上下文也在工作区的 `企业上下文/` 文件夹里；用户提供或修正企业事实、文化、战略、画像时，直接在该文件夹新增/修改/删除 Markdown 文件，或调用 company_context_read / company_context_write / company_context_delete。每个文件必须以一级标题（`# 标题`）开头，标题就是 tab 名称；空文件、没有一级标题的文件不会生成 tab。创建账号或首次打开时会自动写入 5 个带标题的模板。新增上下文类型时第一行先写一级标题（例如 `# 企业绩效`）。不要写入个人记忆文件。"""

_EN_POLICY = """## Memory

The company context is the only memory source; it is the <company_context> block in this system prompt and is isolated per user.
Workspace business files may be used as factual references, but personal memory documents such as USER.md and MEMORY.md are not loaded; do not read, edit, or rely on them.

Do not call memory_search, memory_get, or memory_save.
The context also lives in the workspace `企业上下文/` folder. When the user provides or corrects company facts, culture, strategy, or profile, add/edit/delete Markdown files there (or call company_context_read / company_context_write / company_context_delete). Every file must start with a level-1 heading (`# Title`); that heading is the tab name. Empty files and files without a level-1 heading do not become tabs. The first page load seeds five templates with headings. When adding a new context type, write the level-1 heading first (for example `# Company performance`). Do not write personal memory files."""


def _memory_file_name(path: Any) -> str:
    return PurePosixPath(str(path).replace("\\", "/")).name


def install_memory_read_block() -> None:
    """Install the read block once per process."""
    global _INSTALLED
    if _INSTALLED or AGENT_MEMORY_ENABLED:
        return
    with _LOCK:
        if _INSTALLED or AGENT_MEMORY_ENABLED:
            return
        try:
            import octop_harness.agent as harness_agent
            from octop_harness.backends.workspace import BackendWorkspace
        except Exception:  # pragma: no cover - harness is a hard dependency
            return

        original_memory_paths = BackendWorkspace.memory_paths

        def memory_paths(self: Any, *args: Any, **kwargs: Any) -> list[str]:
            paths = original_memory_paths(self, *args, **kwargs)
            return [path for path in paths if _memory_file_name(path) not in _BLOCKED_NAMES]

        backend_cls: Any = BackendWorkspace
        backend_cls.memory_paths = memory_paths

        original_policy = getattr(harness_agent, "render_memory_policy_prompt", None)
        if callable(original_policy):

            def render_memory_policy_prompt(*args: Any, **kwargs: Any) -> str:
                language = kwargs.get("language", args[0] if args else "en")
                memory_enabled = kwargs.get(
                    "memory_enabled",
                    args[1] if len(args) > 1 else True,
                )
                if bool(memory_enabled):
                    return str(original_policy(*args, **kwargs))
                return _ZH_POLICY if str(language).lower() != "en" else _EN_POLICY

            harness_module: Any = harness_agent
            harness_module.render_memory_policy_prompt = render_memory_policy_prompt

        _INSTALLED = True


__all__ = ["install_memory_read_block"]
