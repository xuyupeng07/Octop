"""Agent tools for the per-user company context."""

from __future__ import annotations

from pathlib import Path

import pytest
from langchain_core.runnables.config import var_child_runnable_config

from octop.infra.company_context.store import CompanyContextStore
from octop.infra.company_context.tools import build_company_context_tools


def _tools(root: Path, default_user_id: int | None = 1, language: str = "zh"):
    return {
        tool.name: tool
        for tool in build_company_context_tools(
            root=root,
            default_user_id=default_user_id,
            language=language,
        )
    }


def test_write_then_read_roundtrip(tmp_path: Path) -> None:
    tools = _tools(tmp_path)
    written = tools["company_context_write"].invoke(
        {"key": "profile", "content": "# 企业画像\n\n测试企业"}
    )
    assert "企业画像" in written
    assert CompanyContextStore(tmp_path, 1).read("profile").content.startswith("# 企业画像")

    text = tools["company_context_read"].invoke({"key": "profile"})
    assert "测试企业" in text
    assert "企业画像" in text


def test_new_file_key_creates_a_new_tab(tmp_path: Path) -> None:
    tools = _tools(tmp_path)
    tools["company_context_write"].invoke(
        {"key": "企业绩效", "content": "# 企业绩效\n\n利润率 18%"}
    )
    store = CompanyContextStore(tmp_path, 1)
    assert [item.filename for item in store.read_all()] == ["企业绩效.md"]
    assert "利润率 18%" in tools["company_context_read"].invoke({})


def test_write_appends_by_default(tmp_path: Path) -> None:
    tools = _tools(tmp_path)
    tools["company_context_write"].invoke({"key": "culture", "content": "第一条"})
    tools["company_context_write"].invoke({"key": "culture", "content": "第二条"})
    content = CompanyContextStore(tmp_path, 1).read("culture").content
    assert "第一条" in content
    assert "第二条" in content


def test_write_replace_overwrites(tmp_path: Path) -> None:
    tools = _tools(tmp_path)
    tools["company_context_write"].invoke({"key": "strategy", "content": "旧战略"})
    tools["company_context_write"].invoke(
        {"key": "strategy", "content": "新战略", "mode": "replace"}
    )
    content = CompanyContextStore(tmp_path, 1).read("strategy").content
    assert "新战略" in content
    assert "旧战略" not in content


def test_delete_removes_the_tab(tmp_path: Path) -> None:
    tools = _tools(tmp_path)
    tools["company_context_write"].invoke({"key": "企业绩效", "content": "内容"})
    result = tools["company_context_delete"].invoke({"key": "企业绩效"})
    assert "已删除" in result
    assert CompanyContextStore(tmp_path, 1).read("企业绩效").content == ""


def test_invalid_key_is_rejected(tmp_path: Path) -> None:
    tools = _tools(tmp_path)
    with pytest.raises(Exception, match="invalid company context filename"):
        tools["company_context_read"].invoke({"key": "../secret"})


def test_acting_user_overrides_the_default(tmp_path: Path) -> None:
    tools = _tools(tmp_path, default_user_id=1)
    token = var_child_runnable_config.set({"configurable": {"user": "2"}})
    try:
        tools["company_context_write"].invoke({"key": "profile", "content": "用户二的企业"})
    finally:
        var_child_runnable_config.reset(token)

    assert "用户二的企业" not in CompanyContextStore(tmp_path, 1).read("profile").content
    assert "用户二的企业" in CompanyContextStore(tmp_path, 2).read("profile").content


@pytest.mark.asyncio
async def test_managed_mcp_roundtrip_uses_the_scope_user(tmp_path: Path) -> None:
    from octop.infra.agents.acp.company_context_mcp import (
        CompanyContextScope,
        handle_company_context_mcp,
    )

    scope = CompanyContextScope(user_id=3, locale="zh")
    listed = await handle_company_context_mcp(
        {"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        root=tmp_path,
        scope=scope,
    )
    names = {tool["name"] for tool in listed["result"]["tools"]}
    assert {
        "company_context_read",
        "company_context_write",
        "company_context_delete",
    } <= names

    written = await handle_company_context_mcp(
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "company_context_write",
                "arguments": {"key": "profile", "content": "托管专家写入"},
            },
        },
        root=tmp_path,
        scope=scope,
    )
    assert written["result"]["isError"] is False
    assert "企业画像" in written["result"]["content"][0]["text"]
    assert "托管专家写入" in CompanyContextStore(tmp_path, 3).read("profile").content
