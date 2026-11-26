"""Render agent-maintained sections into the workspace memory documents.

Structured memory is the canonical store for facts the agent records.  The
workspace ``USER.md`` / ``MEMORY.md`` files are the always-loaded prompt
documents.  This module owns the deterministic projection of a bounded,
high-value subset of atoms into a clearly marked section of each file.  Any
content outside that section is hand-written and is never modified.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

AUTO_SECTION_START = "<!-- octop:auto-memory:start -->"
AUTO_SECTION_END = "<!-- octop:auto-memory:end -->"
_AUTO_SECTION_RE = re.compile(
    re.escape(AUTO_SECTION_START) + r".*?" + re.escape(AUTO_SECTION_END),
    re.DOTALL,
)

USER_DOCUMENT = "USER.md"
MEMORY_DOCUMENT = "MEMORY.md"

# Keep the files small enough to load on every session.  Low-importance facts
# stay in SQLite and are recalled on demand instead of being copied here.
MAX_ITEMS_PER_DOCUMENT = 40
MAX_ITEMS_PER_GROUP = 15
MAX_FOCUS_AGE_DAYS = 30

_LOW_IMPORTANCE = "low"
# Identity/profile facts are the only User-entity facts that belong in the
# shared account profile.  Without a dedicated extractor kind this narrow
# keyword gate avoids moving business facts into USER.md.
_PROFILE_PATTERN = re.compile(
    r"(称呼|名字|姓名|我叫|叫我|用户叫|来自|所在地|位于|住在|时区|生日|邮箱|电话|手机|微信|"
    r"\bname\b|\bcalled\b|based in|located|timezone|email|phone|role)",
    re.IGNORECASE,
)
_IMPORTANCE_RANK = {"high": 2, "medium": 1, "low": 0}

_TITLES = {
    "zh": {
        "preferences": "偏好",
        "profile": "基本信息",
        "focus": "当前重点",
        "decisions": "决定",
        "facts": "事实",
        "prefix": "自动维护 · ",
        "note": "本区由 Octop 根据结构化记忆自动维护，请勿手改；手写内容请放在本区之外。",
    },
    "en": {
        "preferences": "Preferences",
        "profile": "Profile",
        "focus": "Current focus",
        "decisions": "Decisions",
        "facts": "Facts",
        "prefix": "Auto-maintained · ",
        "note": "Maintained automatically by Octop from structured memory. Do not edit this section; keep hand-written notes outside it.",
    },
}


@dataclass(frozen=True, slots=True)
class MemoryDocumentItem:
    """One atom ready to be projected into a document."""

    atom_id: str
    assertion: str
    kind: str | None
    entity_type: str
    importance: str
    created_at: datetime
    manual: bool = False


@dataclass(frozen=True, slots=True)
class MemoryDocumentPlan:
    """Rendered auto sections and the atom ids each section contains."""

    sections: dict[str, str] = field(default_factory=dict)
    atom_ids: dict[str, tuple[str, ...]] = field(default_factory=dict)


def extract_auto_section(content: str) -> str:
    """Return the marked auto section, or an empty string when absent."""
    match = _AUTO_SECTION_RE.search(content)
    return match.group(0) if match is not None else ""


def merge_auto_section(content: str, section: str) -> str:
    """Replace (or append) the marked auto section in *content*.

    A non-empty *section* must include the start/end markers.  Passing an empty
    section removes an existing block while preserving everything else.
    """
    if not section:
        without = _AUTO_SECTION_RE.sub("", content)
        without = re.sub(r"\n{3,}", "\n\n", without).strip("\n")
        return f"{without}\n" if without else ""

    if _AUTO_SECTION_RE.search(content) is not None:
        merged = _AUTO_SECTION_RE.sub(lambda _match: section, content, count=1)
    else:
        base = content.rstrip()
        merged = section if not base else f"{base}\n\n{section}"
    return merged if merged.endswith("\n") else f"{merged}\n"


def build_document_plan(
    items: list[MemoryDocumentItem],
    documents: dict[str, str],
    *,
    language: str = "zh",
    now: datetime | None = None,
) -> MemoryDocumentPlan:
    """Group eligible atoms into the two documents' auto sections.

    Eligibility is deliberately conservative: low-importance facts, deprecated
    atoms, facts already written by hand, and stale tasks stay out of the
    always-loaded documents.  The full set remains in SQLite for recall.
    """
    titles = _TITLES.get(language, _TITLES["zh"])
    moment = now or datetime.now(UTC)
    manual_facts = {
        name: _manual_facts(documents.get(name, "")) for name in (USER_DOCUMENT, MEMORY_DOCUMENT)
    }
    grouped: dict[str, dict[str, list[MemoryDocumentItem]]] = {
        USER_DOCUMENT: {"preferences": [], "profile": []},
        MEMORY_DOCUMENT: {"focus": [], "decisions": [], "facts": []},
    }
    seen: dict[str, set[str]] = {USER_DOCUMENT: set(), MEMORY_DOCUMENT: set()}
    for item in items:
        assertion = _single_line(item.assertion)
        normalized = _normalize_fact(assertion)
        if not assertion or not normalized or item.importance == _LOW_IMPORTANCE:
            continue
        if item.kind == "ConflictCandidate":
            continue
        document, group = _route(item)
        if group == "focus" and item.created_at < moment - timedelta(days=MAX_FOCUS_AGE_DAYS):
            continue
        if normalized in manual_facts[document] or normalized in seen[document]:
            continue
        bucket = grouped[document][group]
        if len(bucket) >= MAX_ITEMS_PER_GROUP:
            continue
        seen[document].add(normalized)
        bucket.append(
            MemoryDocumentItem(
                atom_id=item.atom_id,
                assertion=assertion,
                kind=item.kind,
                entity_type=item.entity_type,
                importance=item.importance,
                created_at=item.created_at,
                manual=item.manual,
            )
        )

    sections: dict[str, str] = {}
    atom_ids: dict[str, tuple[str, ...]] = {}
    for document, groups in grouped.items():
        ordered = [(group, _sort_items(entries)) for group, entries in groups.items()]
        section, used = _render_section(ordered, titles=titles)
        sections[document] = section
        atom_ids[document] = tuple(used)
    return MemoryDocumentPlan(sections=sections, atom_ids=atom_ids)


def document_for_item(item: MemoryDocumentItem) -> str:
    """Return the document an atom belongs to."""
    return _route(item)[0]


def _route(item: MemoryDocumentItem) -> tuple[str, str]:
    kind = item.kind or "Fact"
    if kind == "Preference":
        return USER_DOCUMENT, "preferences"
    if (
        kind in {"Fact", "Decision"}
        and (item.entity_type == "User" or item.manual)
        and _PROFILE_PATTERN.search(item.assertion)
    ):
        return USER_DOCUMENT, "profile"
    if kind == "Task":
        return MEMORY_DOCUMENT, "focus"
    if kind == "Decision":
        return MEMORY_DOCUMENT, "decisions"
    return MEMORY_DOCUMENT, "facts"


def _sort_items(items: list[MemoryDocumentItem]) -> list[MemoryDocumentItem]:
    return sorted(
        items,
        key=lambda item: (
            _IMPORTANCE_RANK.get(item.importance, 1),
            item.created_at,
            item.assertion,
        ),
        reverse=True,
    )


def _render_section(
    groups: list[tuple[str, list[MemoryDocumentItem]]],
    *,
    titles: dict[str, str],
) -> tuple[str, list[str]]:
    lines = [AUTO_SECTION_START, f"<!-- {titles['note']} -->"]
    used: list[str] = []
    for group, items in groups:
        if not items or len(used) >= MAX_ITEMS_PER_DOCUMENT:
            continue
        lines.append("")
        lines.append(f"### {titles['prefix']}{titles[group]}")
        for item in items:
            if len(used) >= MAX_ITEMS_PER_DOCUMENT:
                break
            lines.append(f"- {item.assertion}")
            used.append(item.atom_id)
    if not used:
        return "", []
    lines.append("")
    lines.append(AUTO_SECTION_END)
    return "\n".join(lines).strip() + "\n", used


def _manual_facts(content: str) -> set[str]:
    without_auto = _AUTO_SECTION_RE.sub("", content)
    facts: set[str] = set()
    for line in without_auto.splitlines():
        normalized = _normalize_fact(line)
        if normalized:
            facts.add(normalized)
    return facts


def _normalize_fact(text: str) -> str:
    stripped = re.sub(r"^\s*[-+*]\s+", "", text)
    return " ".join(stripped.replace("**", "").replace("`", "").split())


def _single_line(text: str) -> str:
    return " ".join(str(text).split())


__all__ = [
    "AUTO_SECTION_END",
    "AUTO_SECTION_START",
    "MEMORY_DOCUMENT",
    "MemoryDocumentItem",
    "MemoryDocumentPlan",
    "USER_DOCUMENT",
    "build_document_plan",
    "document_for_item",
    "extract_auto_section",
    "merge_auto_section",
]
