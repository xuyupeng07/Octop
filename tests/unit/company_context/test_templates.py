"""Starter templates for the known company-context files."""

from __future__ import annotations

from pathlib import Path

from octop.infra.company_context.store import CompanyContextStore
from octop.infra.company_context.templates import ensure_starter_templates


def test_missing_files_get_headings_and_fill_guidance(tmp_path: Path) -> None:
    ensure_starter_templates(tmp_path, 1)
    files = {item.filename: item.content for item in CompanyContextStore(tmp_path, 1).read_all()}
    assert {
        "company-profile.md",
        "company-strategy.md",
        "company-culture.md",
        "business-goals.md",
        "context-rules.md",
    } <= set(files)
    assert files["company-profile.md"].startswith("# 企业画像")
    assert files["company-strategy.md"].startswith("# 企业战略")
    assert files["company-culture.md"].startswith("# 企业文化")
    assert files["business-goals.md"].startswith("# 经营目标")
    assert files["context-rules.md"].startswith("# 企业上下文使用规则")
    assert "## 怎么填" in files["company-strategy.md"]
    assert "## 怎么填" in files["company-culture.md"]


def test_existing_content_is_not_overwritten(tmp_path: Path) -> None:
    store = CompanyContextStore(tmp_path, 1)
    store.write("profile", "# 企业画像\n\n真实企业事实")
    ensure_starter_templates(tmp_path, 1)
    assert store.read("profile").content == "# 企业画像\n\n真实企业事实"


def test_empty_file_is_filled_once(tmp_path: Path) -> None:
    store = CompanyContextStore(tmp_path, 1)
    store.write("culture", "")
    ensure_starter_templates(tmp_path, 1)
    assert store.read("culture").content.startswith("# 企业文化")

    # After the first seed, an intentionally emptied file stays empty.
    store.write("culture", "")
    ensure_starter_templates(tmp_path, 1)
    assert store.read("culture").content == ""


def test_rules_explain_tab_and_heading_requirement(tmp_path: Path) -> None:
    ensure_starter_templates(tmp_path, 1)
    rules = CompanyContextStore(tmp_path, 1).read("rules").content
    assert "## Tab 显示规则" in rules
    assert "没有一级标题" in rules
    assert "空文件" in rules


def test_existing_rules_get_the_section_once(tmp_path: Path) -> None:
    store = CompanyContextStore(tmp_path, 1)
    store.write("rules", "# 使用规则\n\n## 使用规则\n\n自定义规则")
    ensure_starter_templates(tmp_path, 1)
    content = store.read("rules").content
    assert content.count("## Tab 显示规则") == 1
    assert "自定义规则" in content
