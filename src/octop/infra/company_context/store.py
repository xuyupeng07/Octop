"""Per-user company context — the single memory source for that user's agents.

The canonical data is a directory of Markdown files under
``{OCTOP_HOME}/users/<user_id>/company-context``.  Every agent workspace gets a
``企业上下文/`` folder that mirrors this directory, so all experts acting for
the user can add, edit and delete context files with ordinary file tools.  The
dashboard reads the canonical directory, so new Markdown files appear as new
tabs automatically.

``render_prompt`` turns every non-empty Markdown file into one
``<company_context>`` block that a per-turn middleware appends to the runtime
system prompt (managed ACP experts receive the same block as a per-turn note).
"""

from __future__ import annotations

import re
import threading
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

CONTEXT_DIRNAME = "company-context"
WORKSPACE_DIRNAME = "企业上下文"
# Sync state is internal bookkeeping, not company context.  Keep it under the
# hidden system directory so the workspace tree, the AI, and users do not
# mistake it for an editable context file.
SYNC_STATE_FILENAME = ".octop/company-context-sync.json"
LEGACY_SYNC_STATE_FILENAME = "company-context-sync.json"
PROMPT_MARKER = "<company_context>"
PROMPT_CLOSE_MARKER = "</company_context>"

_MD_SUFFIX = ".md"
_FILENAME_RE = re.compile(r"^[\w .()（）\-]+\.md$", re.UNICODE)
_LOCK = threading.Lock()

_WRITER_ZH = (
    "## 写作模式\n"
    "你正在企业上下文页面的「AI 帮写」面板中工作。用户不需要说「写入企业上下文」："
    "只要对话里出现企业事实、资料、修正或补充，就主动判断归属并立即写入，不要只给建议。"
    "先用 company_context_read 了解现有 tab；属于已有主题就写入对应文件，"
    "属于新主题就新增一个 Markdown 文件。每个文件第一行必须是一级标题（`# 标题`），"
    "标题就是 tab 名称。用户没有提供或确认的数字、结论要标注「待确认」，不要编造。"
    "不要编辑 company-context-sync.json 或其他同步状态文件；同步由系统自动完成。"
    "每次写完后用一两句话说明更新了哪个 tab。"
)
_WRITER_EN = (
    "## Writer mode\n"
    "You are working in the Company Context page's AI writer panel. The user does not "
    'need to say "write to the company context": whenever the conversation contains '
    "company facts, materials, corrections, or additions, decide where they belong and "
    "write them immediately instead of only giving advice. Read the existing tabs with "
    "company_context_read first; append to the matching file for an existing topic and "
    "create a new Markdown file for a new topic. Every file must start with a level-1 "
    "heading (`# Title`); that heading is the tab name. Mark numbers and conclusions the "
    'user has not provided or confirmed as "pending confirmation"; do not invent them. '
    "Do not edit company-context-sync.json or any other sync-state file; the system "
    "maintains them automatically. After writing, say in one or two sentences which tab "
    "you updated."
)


def writer_instruction(language: str = "zh") -> str:
    """Instructions that turn any expert into the company-context writer."""
    return _WRITER_EN if str(language).lower().startswith("en") else _WRITER_ZH


@dataclass(frozen=True)
class ContextFileDef:
    key: str
    filename: str
    label_zh: str
    label_en: str


# Known starter files: stable aliases for the API/tools, display order, and
# labels.  The directory remains the source of truth; any other ``*.md`` file
# is listed after these.
CONTEXT_FILES: tuple[ContextFileDef, ...] = (
    ContextFileDef("profile", "company-profile.md", "企业画像", "Company profile"),
    ContextFileDef("strategy", "company-strategy.md", "企业战略", "Company strategy"),
    ContextFileDef("culture", "company-culture.md", "企业文化", "Company culture"),
    ContextFileDef("goals", "business-goals.md", "经营目标", "Business goals"),
    ContextFileDef("rules", "context-rules.md", "使用规则", "Usage rules"),
)

_BY_KEY = {item.key: item for item in CONTEXT_FILES}
_BY_FILENAME = {item.filename: item for item in CONTEXT_FILES}
_ORDER = {item.filename: index for index, item in enumerate(CONTEXT_FILES)}


@dataclass(frozen=True)
class CompanyContextFile:
    key: str
    filename: str
    label_zh: str
    label_en: str
    content: str
    updated_at: str | None = None
    is_tab: bool = False

    def label(self, language: str = "zh") -> str:
        return self.label_en if str(language).lower().startswith("en") else self.label_zh


def company_context_dir(root: str | Path, user_id: int) -> Path:
    """Directory holding one user's company context Markdown files."""
    return Path(root) / "users" / str(int(user_id)) / CONTEXT_DIRNAME


def resolve_filename(key: str) -> str:
    """Map an API/tool key (alias or filename) to a safe Markdown filename."""
    text = str(key or "").strip().replace("\\", "/")
    if not text:
        raise ValueError("company context key must not be empty")
    if "/" in text:
        raise ValueError(f"invalid company context filename: {text!r}")
    if text in _BY_KEY:
        return _BY_KEY[text].filename
    if not text.lower().endswith(_MD_SUFFIX):
        text = f"{text}{_MD_SUFFIX}"
    if text.startswith(".") or not _FILENAME_RE.match(text):
        raise ValueError(f"invalid company context filename: {text!r}")
    return text


def _iso_mtime(path: Path) -> str | None:
    try:
        return datetime.fromtimestamp(path.stat().st_mtime, UTC).isoformat()
    except OSError:
        return None


def _heading_label(content: str) -> str | None:
    for line in content.splitlines():
        text = line.strip()
        if text.startswith("# "):
            heading = text[2:].strip()
            if heading:
                return heading
    return None


def _label_from_content(filename: str, content: str) -> str:
    heading = _heading_label(content)
    if heading:
        return heading
    stem = Path(filename).stem.replace("-", " ").replace("_", " ").strip()
    return stem or filename


def ensure_heading(filename: str, content: str) -> str:
    """Prefix a non-empty Markdown body with a level-1 heading when missing."""
    text = str(content or "")
    if not text.strip() or _heading_label(text):
        return text
    known = _BY_FILENAME.get(filename)
    label = known.label_zh if known is not None else _label_from_content(filename, text)
    return f"# {label}\n\n{text.lstrip()}"


class CompanyContextStore:
    """Read/write one user's company context directory."""

    def __init__(self, root: str | Path, user_id: int) -> None:
        self.root = Path(root)
        self.user_id = int(user_id)

    @property
    def directory(self) -> Path:
        return company_context_dir(self.root, self.user_id)

    def path(self, key: str) -> Path:
        return self.directory / resolve_filename(key)

    def _file(self, path: Path) -> CompanyContextFile:
        filename = path.name
        try:
            content = path.read_text(encoding="utf-8")
        except FileNotFoundError:
            content = ""
        known = _BY_FILENAME.get(filename)
        heading = _heading_label(content)
        if heading:
            label_zh = label_en = heading
        elif known is not None:
            label_zh, label_en = known.label_zh, known.label_en
        else:
            label = _label_from_content(filename, content)
            label_zh = label_en = label
        return CompanyContextFile(
            key=filename,
            filename=filename,
            label_zh=label_zh,
            label_en=label_en,
            content=content,
            updated_at=_iso_mtime(path),
            is_tab=heading is not None,
        )

    def read(self, key: str) -> CompanyContextFile:
        return self._file(self.path(key))

    def read_listing(self) -> list[CompanyContextFile]:
        """List every Markdown file, known starter files first.

        The dashboard file tree shows the whole directory, including files
        without a level-1 heading; ``read_all`` keeps the stricter tab/prompt
        view (only headed, non-empty files) used by injection.
        """
        try:
            paths = [path for path in self.directory.iterdir() if path.is_file()]
        except FileNotFoundError:
            return []
        markdown = [
            path
            for path in paths
            if path.suffix.lower() == _MD_SUFFIX and not path.name.startswith(".")
        ]
        markdown.sort(
            key=lambda path: (
                _ORDER.get(path.name, len(_ORDER)),
                path.name.casefold(),
            )
        )
        return [self._file(path) for path in markdown]

    def read_all(self) -> list[CompanyContextFile]:
        """List the files that are valid context tabs (level-1 heading)."""
        return [item for item in self.read_listing() if item.is_tab]

    def non_empty(self) -> list[CompanyContextFile]:
        return [item for item in self.read_all() if item.content.strip()]

    def write(self, key: str, content: str) -> CompanyContextFile:
        """Create or replace one context file atomically."""
        if not isinstance(content, str):
            raise TypeError("company context content must be a string")
        filename = resolve_filename(key)
        content = ensure_heading(filename, content)
        path = self.directory / filename
        with _LOCK:
            self.directory.mkdir(parents=True, exist_ok=True)
            tmp = path.with_name(f".{path.name}.tmp")
            tmp.write_text(content, encoding="utf-8")
            tmp.replace(path)
        return self._file(path)

    def delete(self, key: str) -> bool:
        """Delete one context file. Returns whether it existed."""
        path = self.path(key)
        with _LOCK:
            try:
                path.unlink()
            except FileNotFoundError:
                return False
        return True

    def render_prompt(
        self,
        language: str = "zh",
        *,
        writer: bool = False,
        include_context: bool = True,
    ) -> str:
        """Render every non-empty file as one prompt block (or ``""``).

        ``writer`` adds the AI-writer instructions used by the Company Context
        page.  ``include_context=False`` keeps those instructions but omits the
        user's files (the writer still reads them through the tools).
        """
        lang = "en" if str(language).lower().startswith("en") else "zh"
        files = self.non_empty() if include_context else []
        if not files and not writer:
            return ""
        if lang == "en":
            lines = [PROMPT_MARKER]
            if writer:
                lines.extend((writer_instruction("en"), ""))
            if files:
                lines.append(
                    "The following is your company context. "
                    "It is shared by every expert and agent of this user. "
                    "The same files are mirrored in the workspace folder "
                    f"`{WORKSPACE_DIRNAME}/`; add, edit or delete Markdown files there "
                    "(or call company_context_read / company_context_write / "
                    "company_context_delete) when the user provides or corrects company facts. "
                    "Every context file must start with a level-1 heading (`# Title`); "
                    "the heading is the tab name. Empty files and files without a level-1 "
                    "heading do not become tabs. The first page load seeds the five starter "
                    "files with headings. "
                    "Structured per-agent memory is disabled: never call memory_search, "
                    "memory_get or memory_save."
                )
                lines.append("")
                for item in files:
                    lines.extend(
                        (f"## {item.label_en} ({item.filename})", item.content.strip(), "")
                    )
            elif writer:
                lines.extend(
                    (
                        "There are no company context files yet. If the user provides "
                        "company information, create a Markdown file with a level-1 heading.",
                        "",
                    )
                )
        else:
            lines = [PROMPT_MARKER]
            if writer:
                lines.extend((writer_instruction("zh"), ""))
            if files:
                lines.append(
                    "以下内容是你的企业上下文，当前用户的所有专家和 Agent 共享同一份。"
                    "同样的文件会镜像到工作区的 `企业上下文/` 文件夹；"
                    "用户提供或修正企业信息时，直接在该文件夹里新增、修改或删除 Markdown 文件，"
                    "也可以调用 company_context_read / company_context_write / "
                    "company_context_delete。"
                    "每个企业上下文文件必须以一级标题（`# 标题`）开头，这个标题就是 tab 名称；"
                    "空文件、没有一级标题的文件不会生成 tab。"
                    "创建账号或首次打开企业上下文时，系统会自动写入 5 个带一级标题的模板文件。"
                    "新增上下文类型时，第一行先写一级标题，例如 `# 企业绩效`。"
                    "结构化记忆已关闭：不要调用 memory_search、memory_get 或 memory_save。"
                )
                lines.append("")
                for item in files:
                    lines.extend(
                        (f"## {item.label_zh}（{item.filename}）", item.content.strip(), "")
                    )
            elif writer:
                lines.extend(
                    (
                        "企业上下文目前还没有文件。用户提供企业信息时，"
                        "直接新建一个带一级标题的 Markdown 文件。",
                        "",
                    )
                )
        lines.append(PROMPT_CLOSE_MARKER)
        return "\n".join(lines).strip()


def strip_company_context(system_prompt: str | None) -> str:
    """Remove a previously injected ``<company_context>`` block."""
    text = system_prompt or ""
    start = text.find(PROMPT_MARKER)
    if start < 0:
        return text
    end = text.find(PROMPT_CLOSE_MARKER, start)
    if end < 0:
        return text[:start].strip()
    return (text[:start] + text[end + len(PROMPT_CLOSE_MARKER) :]).strip()


def append_company_context(
    system_prompt: str | None,
    *,
    root: str | Path,
    user_id: int,
    language: str = "zh",
    writer: bool = False,
    include_context: bool = True,
) -> str:
    """Append one user's company context block once."""
    block = CompanyContextStore(root, user_id).render_prompt(
        language,
        writer=writer,
        include_context=include_context,
    )
    base = (system_prompt or "").strip()
    if not block or PROMPT_MARKER in base:
        return base
    return f"{base}\n\n{block}".strip() if base else block


__all__ = [
    "CONTEXT_DIRNAME",
    "CONTEXT_FILES",
    "PROMPT_CLOSE_MARKER",
    "PROMPT_MARKER",
    "LEGACY_SYNC_STATE_FILENAME",
    "SYNC_STATE_FILENAME",
    "WORKSPACE_DIRNAME",
    "CompanyContextFile",
    "CompanyContextStore",
    "ContextFileDef",
    "append_company_context",
    "company_context_dir",
    "ensure_heading",
    "resolve_filename",
    "strip_company_context",
    "writer_instruction",
]
