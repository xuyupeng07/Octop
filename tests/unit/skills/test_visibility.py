"""Tests for admin-only skill visibility."""

from __future__ import annotations

from octop.infra.skills.visibility import (
    filter_admin_only_skills,
    is_admin_only_skill,
)


def test_is_admin_only_skill_matches_packaged_and_legacy_slugs() -> None:
    assert is_admin_only_skill("pinyuai-assistant")
    assert is_admin_only_skill(" PinYuAI-Assistant ")
    assert is_admin_only_skill("octop-assistant")
    assert not is_admin_only_skill("pdf-reader")
    assert not is_admin_only_skill(None)


def test_filter_admin_only_skills_hides_entries_for_regular_users() -> None:
    rows = [
        {"slug": "pinyuai-assistant", "name": "PinYu AI Assistant"},
        {"slug": "pdf-reader", "name": "PDF Reader"},
    ]

    visible = filter_admin_only_skills(rows, include_admin_only=False)

    assert [row["slug"] for row in visible] == ["pdf-reader"]


def test_filter_admin_only_skills_keeps_entries_for_admins() -> None:
    rows = [
        {"slug": "pinyuai-assistant", "name": "PinYu AI Assistant"},
        {"slug": "pdf-reader", "name": "PDF Reader"},
    ]

    assert filter_admin_only_skills(rows, include_admin_only=True) == rows
