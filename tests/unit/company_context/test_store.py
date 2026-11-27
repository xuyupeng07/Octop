"""Per-user company context directory and prompt rendering."""

from __future__ import annotations

from pathlib import Path

import pytest

from octop.infra.company_context.store import (
    PROMPT_MARKER,
    CompanyContextStore,
    append_company_context,
    company_context_dir,
    resolve_filename,
    strip_company_context,
)

USER_ID = 7


def _store(root: Path, user_id: int = USER_ID) -> CompanyContextStore:
    return CompanyContextStore(root, user_id)


def test_missing_context_renders_empty(tmp_path: Path) -> None:
    store = _store(tmp_path)
    assert store.render_prompt("zh") == ""
    assert store.render_prompt("en") == ""
    assert store.read_all() == []


def test_write_roundtrip_and_prompt(tmp_path: Path) -> None:
    store = _store(tmp_path)
    saved = store.write("profile", "# 企业画像\n\n测试企业")
    assert saved.key == "company-profile.md"
    assert saved.filename == "company-profile.md"
    assert saved.label_zh == "企业画像"
    assert saved.content == "# 企业画像\n\n测试企业"
    assert saved.updated_at is not None
    assert store.path("profile") == (company_context_dir(tmp_path, USER_ID) / "company-profile.md")

    prompt = store.render_prompt("zh")
    assert prompt.startswith(PROMPT_MARKER)
    assert "测试企业" in prompt
    assert "memory_search" in prompt
    assert "company_context_write" in prompt
    assert "企业上下文/" in prompt
    assert prompt.rstrip().endswith("</company_context>")

    english = store.render_prompt("en")
    # The tab/injection label follows the Markdown heading, even in an English
    # prompt, so the user sees 企业画像/企业战略 rather than a filename.
    assert "企业画像" in english
    assert "测试企业" in english


def test_new_markdown_file_becomes_a_tab(tmp_path: Path) -> None:
    store = _store(tmp_path)
    store.write("企业绩效", "# 企业绩效\n\n利润率 18%")
    store.write("custom-note", "# 自定义\n\n内容")

    files = store.read_all()
    assert {item.filename for item in files} == {"企业绩效.md", "custom-note.md"}
    assert next(item for item in files if item.filename == "企业绩效.md").label_zh == "企业绩效"
    assert "利润率 18%" in store.render_prompt("zh")
    assert "自定义" in store.render_prompt("en")


def test_users_are_isolated(tmp_path: Path) -> None:
    _store(tmp_path, 1).write("profile", "用户一的企业")
    _store(tmp_path, 2).write("profile", "用户二的企业")

    assert "用户一的企业" in _store(tmp_path, 1).read("profile").content
    assert "用户二的企业" in _store(tmp_path, 2).read("profile").content
    assert "用户二" not in _store(tmp_path, 1).render_prompt("zh")


def test_delete_removes_the_file(tmp_path: Path) -> None:
    store = _store(tmp_path)
    store.write("企业绩效", "内容")
    assert store.delete("企业绩效") is True
    assert store.read("企业绩效").content == ""
    assert store.delete("企业绩效") is False


def test_filename_resolution_rejects_paths(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        resolve_filename("../escape")
    with pytest.raises(ValueError):
        resolve_filename(".hidden")
    assert resolve_filename("profile") == "company-profile.md"
    assert resolve_filename("企业绩效") == "企业绩效.md"


def test_append_company_context_is_idempotent(tmp_path: Path) -> None:
    _store(tmp_path).write("rules", "使用规则")
    once = append_company_context("persona", root=tmp_path, user_id=USER_ID, language="zh")
    twice = append_company_context(once, root=tmp_path, user_id=USER_ID, language="zh")
    assert once.startswith("persona")
    assert once.count(PROMPT_MARKER) == 1
    assert twice == once


def test_append_company_context_without_content_keeps_prompt(tmp_path: Path) -> None:
    assert (
        append_company_context("persona", root=tmp_path, user_id=USER_ID, language="zh")
        == "persona"
    )
    assert append_company_context(None, root=tmp_path, user_id=USER_ID, language="zh") == ""


def test_strip_company_context_roundtrip(tmp_path: Path) -> None:
    _store(tmp_path).write("profile", "事实")
    prompt = append_company_context("persona", root=tmp_path, user_id=USER_ID, language="zh")
    assert strip_company_context(prompt) == "persona"
    assert strip_company_context("persona") == "persona"


def test_write_adds_a_heading_when_missing(tmp_path: Path) -> None:
    store = _store(tmp_path)
    saved = store.write("notes", "只有正文，没有标题")
    assert saved.content.startswith("# notes")
    assert "只有正文" in saved.content
    assert [item.filename for item in store.read_all()] == ["notes.md"]


def test_writer_prompt_is_added_for_the_ai_writer(tmp_path: Path) -> None:
    store = _store(tmp_path)
    store.write("profile", "# 企业画像\n\n测试企业")

    prompt = store.render_prompt("zh", writer=True)
    assert "写作模式" in prompt
    assert "不需要说「写入企业上下文」" in prompt
    assert "company-context-sync.json" in prompt
    assert "测试企业" in prompt
    assert PROMPT_MARKER in prompt

    english = store.render_prompt("en", writer=True)
    assert "Writer mode" in english
    assert "does not" in english
    assert "company-context-sync.json" in english


def test_writer_prompt_without_files_still_tells_the_model_to_create_one(tmp_path: Path) -> None:
    store = _store(tmp_path)
    prompt = store.render_prompt("zh", writer=True)
    assert "写作模式" in prompt
    assert "还没有文件" in prompt


def test_writer_prompt_can_omit_existing_context(tmp_path: Path) -> None:
    store = _store(tmp_path)
    store.write("profile", "# 企业画像\n\n不应出现的企业事实")

    prompt = store.render_prompt("zh", writer=True, include_context=False)
    assert "写作模式" in prompt
    assert "不应出现的企业事实" not in prompt


def test_listing_includes_headingless_files_but_tabs_do_not(tmp_path: Path) -> None:
    store = _store(tmp_path)
    store.directory.mkdir(parents=True, exist_ok=True)
    (store.directory / "loose.md").write_text("没有一级标题", encoding="utf-8")
    (store.directory / "valid.md").write_text("# 有效标题\n\n正文", encoding="utf-8")

    listing = {item.filename: item for item in store.read_listing()}
    assert set(listing) == {"loose.md", "valid.md"}
    assert listing["loose.md"].is_tab is False
    assert listing["valid.md"].is_tab is True
    assert [item.filename for item in store.read_all()] == ["valid.md"]


def test_empty_and_headingless_files_do_not_become_tabs(tmp_path: Path) -> None:
    store = _store(tmp_path)
    store.directory.mkdir(parents=True, exist_ok=True)
    (store.directory / "empty.md").write_text("", encoding="utf-8")
    (store.directory / "loose.md").write_text("没有一级标题", encoding="utf-8")
    (store.directory / "valid.md").write_text("# 有效标题\n\n正文", encoding="utf-8")

    assert [item.filename for item in store.read_all()] == ["valid.md"]
