from octop.infra.agents.prompt_rules import (
    deliverable_markdown_rules,
    with_deliverable_markdown_rules,
)


def test_deliverable_rules_are_localized() -> None:
    zh = deliverable_markdown_rules("zh")
    assert "## 交付文件" in zh
    assert "[简报.html](outbound/简报.html)" in zh

    en = deliverable_markdown_rules("en")
    assert "## Deliverable files" in en
    assert "[brief.html](outbound/brief.html)" in en


def test_deliverable_rules_append_once() -> None:
    prompt = "You are a helpful agent."
    once = with_deliverable_markdown_rules(prompt, "en")
    twice = with_deliverable_markdown_rules(once, "en")
    assert once.startswith(prompt)
    assert once.count("## Deliverable files") == 1
    assert twice == once


def test_deliverable_rules_work_without_persona() -> None:
    assert with_deliverable_markdown_rules(None, "zh").startswith("## 交付文件")
