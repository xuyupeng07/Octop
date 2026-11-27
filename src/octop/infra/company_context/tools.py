"""Agent tools for reading and updating the acting user's company context."""

from typing import Annotated, Any, Literal

from langchain_core.tools import StructuredTool
from langgraph.config import get_config
from pydantic import Field

from octop.infra.company_context.store import (
    CONTEXT_FILES,
    WORKSPACE_DIRNAME,
    CompanyContextFile,
    CompanyContextStore,
    resolve_filename,
)

_KEY_HELP = " / ".join(f"{item.key}（{item.label_zh}）" for item in CONTEXT_FILES)
_KEY_HELP_EN = " / ".join(f"{item.key} ({item.label_en})" for item in CONTEXT_FILES)


def _context_user_id(default_user_id: int | None) -> int:
    try:
        configurable = get_config().get("configurable") or {}
    except RuntimeError:
        configurable = {}
    raw = configurable.get("user")
    if raw is not None and not isinstance(raw, bool):
        try:
            return int(raw)
        except (TypeError, ValueError):
            pass
    if default_user_id is None:
        raise ValueError("company context is unavailable: this run has no acting user")
    return int(default_user_id)


def _render_file(item: CompanyContextFile, language: str) -> str:
    label = item.label_en if language == "en" else item.label_zh
    header = f"## {label} ({item.filename})"
    body = item.content.strip() or ("(empty)" if language == "en" else "（空）")
    return f"{header}\n\n{body}"


def build_company_context_tools(
    *,
    root: Any,
    default_user_id: int | None = None,
    language: str = "zh",
) -> list[StructuredTool]:
    """Build the read/write/delete company context tools for one agent.

    The acting user is read from ``configurable.user`` at call time so a shared
    expert writes to the caller's context, not the owner's.  ``default_user_id``
    covers unattended runs (cron) that do not set a chat user.
    """
    lang = "en" if str(language).lower().startswith("en") else "zh"

    def read_company_context(
        key: Annotated[
            str,
            Field(
                description=(
                    "Optional file key or filename. Omit it to read every tab. "
                    f"Starter aliases: {_KEY_HELP_EN if lang == 'en' else _KEY_HELP}"
                )
            ),
        ] = "",
    ) -> str:
        store = CompanyContextStore(root, _context_user_id(default_user_id))
        selected = str(key or "").strip()
        if selected:
            item = store.read(selected)
            return _render_file(item, lang)
        files = store.read_all()
        if not any(item.content.strip() for item in files):
            return "Company context is empty." if lang == "en" else "企业上下文目前为空。"
        return "\n\n".join(_render_file(item, lang) for item in files if item.content.strip())

    def write_company_context(
        key: Annotated[
            str,
            Field(
                description=(
                    "File key or filename to update; a new filename creates a new tab. "
                    f"Starter aliases: {_KEY_HELP_EN if lang == 'en' else _KEY_HELP}"
                )
            ),
        ],
        content: Annotated[
            str,
            Field(
                description=(
                    "Markdown content to record in this tab. Start with a level-1 "
                    "heading (`# Title`); the heading becomes the tab name. A missing "
                    "heading is added automatically."
                )
            ),
        ],
        mode: Annotated[
            Literal["append", "replace"],
            Field(
                description=(
                    "'append' keeps existing content and adds the new Markdown; "
                    "'replace' overwrites the whole tab."
                )
            ),
        ] = "append",
    ) -> str:
        user_id = _context_user_id(default_user_id)
        store = CompanyContextStore(root, user_id)
        filename = resolve_filename(key)
        text = str(content or "").strip()
        if not text:
            raise ValueError("content must not be empty")
        if mode == "replace":
            saved = store.write(filename, text)
        else:
            existing = store.read(filename).content.strip()
            merged = f"{existing}\n\n{text}".strip() if existing else text
            saved = store.write(filename, f"{merged}\n")
        label = saved.label_en if lang == "en" else saved.label_zh
        if lang == "en":
            return (
                f"Updated company context tab {label} ({saved.filename}), "
                f"{len(saved.content)} characters."
            )
        return f"已更新企业上下文「{label}」（{saved.filename}），共 {len(saved.content)} 个字符。"

    def delete_company_context(
        key: Annotated[
            str,
            Field(description="File key or filename of the tab to delete."),
        ],
    ) -> str:
        store = CompanyContextStore(root, _context_user_id(default_user_id))
        filename = resolve_filename(key)
        removed = store.delete(filename)
        if lang == "en":
            return (
                f"Deleted company context tab {filename}."
                if removed
                else f"Company context tab {filename} was already absent."
            )
        return (
            f"已删除企业上下文「{filename}」。" if removed else f"企业上下文「{filename}」不存在。"
        )

    folder = WORKSPACE_DIRNAME
    read_tool = StructuredTool.from_function(
        func=read_company_context,
        name="company_context_read",
        description=(
            "Read this user's company context (all Markdown files in the shared "
            f"`{folder}/` workspace folder). Use it when the conversation needs "
            "company facts or before updating a tab."
            if lang == "en"
            else "读取当前用户的企业上下文（共享文件夹 `企业上下文/` 里的全部 Markdown 文件）。"
            "需要企业事实或更新某个 tab 之前调用。"
        ),
    )
    write_tool = StructuredTool.from_function(
        func=write_company_context,
        name="company_context_write",
        description=(
            "Record company facts the user provides or corrects into the shared "
            f"`{folder}/` workspace folder. A new key creates a new context tab. "
            "Use mode='append' by default; use 'replace' only when rewriting a tab."
            if lang == "en"
            else "把用户提供或修正的企业信息写入共享文件夹 `企业上下文/`。"
            "传入新的文件名会新建一个上下文 tab；content 必须以一级标题（`# 标题`）开头，"
            "标题就是 tab 名称。空文件、没有一级标题的文件不会生成 tab。"
            "默认 mode='append' 追加；只有整段重写时才用 'replace'。"
        ),
    )
    delete_tool = StructuredTool.from_function(
        func=delete_company_context,
        name="company_context_delete",
        description=(
            "Delete a company context tab the user no longer wants."
            if lang == "en"
            else "删除用户不再需要的企业上下文 tab。"
        ),
    )
    return [read_tool, write_tool, delete_tool]


__all__ = ["build_company_context_tools"]
