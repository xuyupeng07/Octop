"""Agent-maintained memory document rendering."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from octop.infra.agents.memory.document_sync import items_signature
from octop.infra.agents.memory.documents import (
    AUTO_SECTION_END,
    AUTO_SECTION_START,
    MEMORY_DOCUMENT,
    USER_DOCUMENT,
    MemoryDocumentItem,
    build_document_plan,
    extract_auto_section,
    merge_auto_section,
)

NOW = datetime(2026, 11, 26, 12, 0, tzinfo=UTC)


def _item(
    atom_id: str,
    assertion: str,
    *,
    kind: str | None = "Fact",
    entity_type: str = "Fact",
    importance: str = "medium",
    created_at: datetime = NOW,
    manual: bool = False,
) -> MemoryDocumentItem:
    return MemoryDocumentItem(
        atom_id=atom_id,
        assertion=assertion,
        kind=kind,
        entity_type=entity_type,
        importance=importance,
        created_at=created_at,
        manual=manual,
    )


def test_merge_appends_auto_section_and_keeps_manual_text() -> None:
    merged = merge_auto_section(
        "# 强记忆\n\n手写约定\n", f"{AUTO_SECTION_START}\n- 自动事实\n{AUTO_SECTION_END}\n"
    )

    assert "手写约定" in merged
    assert "- 自动事实" in merged
    assert merged.rstrip().endswith(AUTO_SECTION_END)


def test_merge_replaces_existing_auto_section_only() -> None:
    original = (
        f"# 强记忆\n\n手工内容\n\n{AUTO_SECTION_START}\n- 旧事实\n{AUTO_SECTION_END}\n\n尾部说明\n"
    )
    merged = merge_auto_section(
        original,
        f"{AUTO_SECTION_START}\n- 新事实\n{AUTO_SECTION_END}\n",
    )

    assert "手工内容" in merged and "尾部说明" in merged
    assert "旧事实" not in merged
    assert "新事实" in merged


def test_merge_empty_section_removes_markers() -> None:
    original = f"# 强记忆\n\n{AUTO_SECTION_START}\n- 旧事实\n{AUTO_SECTION_END}\n"
    assert merge_auto_section(original, "") == "# 强记忆\n"


def test_extract_auto_section_returns_marked_block() -> None:
    original = f"前文\n{AUTO_SECTION_START}\n- 事实\n{AUTO_SECTION_END}\n后文\n"
    assert extract_auto_section(original) == f"{AUTO_SECTION_START}\n- 事实\n{AUTO_SECTION_END}"


def test_plan_routes_preferences_to_user_and_facts_to_memory() -> None:
    plan = build_document_plan(
        [
            _item("a1", "称呼我为小许", kind="Preference"),
            _item("a2", "小许来自杭州环际云计算有限公司", kind="Fact", entity_type="User"),
            _item("a5", "我叫小许", kind="Fact", manual=True),
            _item("a4", "公司分红按产品线核算利润", kind="Decision", entity_type="User"),
            _item("a3", "项目使用 Augment 模式", kind="Decision", entity_type="Project"),
        ],
        {},
        now=NOW,
    )

    user_section = plan.sections[USER_DOCUMENT]
    memory_section = plan.sections[MEMORY_DOCUMENT]
    assert "称呼我为小许" in user_section
    assert "小许来自杭州环际云计算有限公司" in user_section
    assert "我叫小许" in user_section
    assert "公司分红按产品线核算利润" not in user_section
    assert "公司分红按产品线核算利润" in memory_section
    assert "项目使用 Augment 模式" in memory_section


def test_plan_keeps_manual_duplicates_out_of_auto_section() -> None:
    plan = build_document_plan(
        [_item("a1", "称呼我为小许", kind="Preference")],
        {USER_DOCUMENT: "# USER.md\n\n- 称呼我为小许\n"},
        now=NOW,
    )

    assert plan.sections[USER_DOCUMENT] == ""
    assert plan.atom_ids[USER_DOCUMENT] == ()


def test_plan_skips_low_importance_and_stale_tasks() -> None:
    plan = build_document_plan(
        [
            _item("low", "低价值事实", importance="low"),
            _item(
                "old-task",
                "一个月前的任务",
                kind="Task",
                created_at=datetime(2026, 9, 1, tzinfo=UTC),
            ),
            _item("new-task", "当前任务", kind="Task"),
        ],
        {},
        now=NOW,
    )

    memory_section = plan.sections[MEMORY_DOCUMENT]
    assert "低价值事实" not in memory_section
    assert "一个月前的任务" not in memory_section
    assert "当前任务" in memory_section


def test_plan_deduplicates_normalized_assertions() -> None:
    plan = build_document_plan(
        [
            _item("a1", "用户喜欢 美式咖啡"),
            _item("a2", "用户喜欢 美式咖啡"),
        ],
        {},
        now=NOW,
    )

    assert plan.sections[MEMORY_DOCUMENT].count("- 用户喜欢 美式咖啡") == 1


def test_plan_caps_each_group() -> None:
    items = [_item(f"a{index}", f"事实 {index}") for index in range(20)]
    plan = build_document_plan(items, {}, now=NOW)

    assert plan.sections[MEMORY_DOCUMENT].count("\n- ") <= 15


def test_items_signature_is_order_independent() -> None:
    first = _item("a1", "事实一")
    second = _item("a2", "事实二")

    assert items_signature([first, second]) == items_signature([second, first])
    assert items_signature([first, second]) != items_signature([first])


@pytest.mark.parametrize("language", ["zh", "en"])
def test_plan_renders_language_specific_headers(language: str) -> None:
    plan = build_document_plan([_item("a1", "fact")], {}, language=language, now=NOW)

    section = plan.sections[MEMORY_DOCUMENT]
    assert AUTO_SECTION_START in section and AUTO_SECTION_END in section
    assert ("自动维护" if language == "zh" else "Auto-maintained") in section
