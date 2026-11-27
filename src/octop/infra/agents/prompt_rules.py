"""Runtime system-prompt rules shared by every Octop agent.

The dashboard renders workspace deliverables only from the Markdown links the
model writes.  Keep this contract in the system prompt (never persisted to the
agent row) so editing a persona cannot silently disable file delivery.
"""

from __future__ import annotations

_MARKER_ZH = "## 交付文件"
_MARKER_EN = "## Deliverable files"

_RULES_ZH = f"""{_MARKER_ZH}

当你在工作区里生成或修改了用户需要拿到的文件时，必须在回复正文中用 Markdown 引用它：

- 文件：[简报.html](outbound/简报.html)
- 图片：![流程图](generated/流程图.png)

要求：
1. 路径使用工作区内的相对路径（用 `/` 分隔），例如 `outbound/简报.html`；不要使用 `file://`、本机绝对路径、临时目录或编造的 URL。
2. 只链接确实存在、且是你本轮实际写入的文件；路径必须与你写入时一致。
3. 链接直接写在正文里，不要放进代码块。
4. 文件名尽量不含空格；含空格时在链接中写成 `%20`。
5. 不要链接 SOUL.md、AGENTS.md、MEMORY.md、USER.md、.octop/ 等内部文件。
6. 调用 send_file_to_user 之后，仍要在正文里补上同一个文件的 Markdown 链接。"""

_RULES_EN = f"""{_MARKER_EN}

When you create or modify a file the user should receive, you must reference it in your reply with Markdown:

- File: [brief.html](outbound/brief.html)
- Image: ![diagram](generated/diagram.png)

Rules:
1. Use a workspace-relative path with forward slashes (for example `outbound/brief.html`). Do not use `file://`, host-absolute paths, temp directories, or invented URLs.
2. Only link files that exist and that you actually wrote this turn; the path must match what you wrote.
3. Put the link directly in the reply text, not inside a code block.
4. Avoid spaces in file names; if unavoidable, write `%20` in the link.
5. Do not link internal files such as SOUL.md, AGENTS.md, MEMORY.md, USER.md, or anything under .octop/.
6. After calling send_file_to_user, still include the same file's Markdown link in your reply."""


def deliverable_markdown_rules(language: str | None) -> str:
    """Return the deliverable-link rules for a supported agent language."""
    return _RULES_ZH if (language or "").lower() == "zh" else _RULES_EN


def with_deliverable_markdown_rules(
    system_prompt: str | None,
    language: str | None,
) -> str:
    """Append the deliverable rules once, keeping any existing persona text."""
    base = (system_prompt or "").strip()
    if _MARKER_ZH in base or _MARKER_EN in base:
        return base
    rules = deliverable_markdown_rules(language)
    return f"{base}\n\n{rules}".strip() if base else rules


__all__ = ["deliverable_markdown_rules", "with_deliverable_markdown_rules"]
