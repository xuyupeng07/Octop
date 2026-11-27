"""Integration tests for the company context HTTP surface."""

from __future__ import annotations

import pytest


async def test_company_context_files_and_injection_switch(env) -> None:
    client, _srv, auth = env

    initial = await client.get("/api/company-context", headers=auth)
    assert initial.status_code == 200
    body = initial.json()
    assert body["enabled"] is True
    assert {item["filename"] for item in body["files"]} == {
        "company-profile.md",
        "company-strategy.md",
        "company-culture.md",
        "business-goals.md",
        "context-rules.md",
    }
    profile = next(item for item in body["files"] if item["filename"] == "company-profile.md")
    assert profile["label"] == "企业画像"

    saved = await client.put(
        "/api/company-context/profile",
        headers=auth,
        json={"content": "# 企业画像\n\n示例企业"},
    )
    assert saved.status_code == 200
    assert saved.json()["content"] == "# 企业画像\n\n示例企业"
    assert saved.json()["key"] == "company-profile.md"
    assert saved.json()["label"] == "企业画像"

    off = await client.put(
        "/api/company-context/settings",
        headers=auth,
        json={"enabled": False},
    )
    assert off.status_code == 200
    assert off.json() == {"enabled": False}
    assert (await client.get("/api/company-context", headers=auth)).json()["enabled"] is False

    back_on = await client.put(
        "/api/company-context/settings",
        headers=auth,
        json={"enabled": True},
    )
    assert back_on.json() == {"enabled": True}
    # Files survive the switch — only injection is gated.
    after = (await client.get("/api/company-context", headers=auth)).json()
    profile = next(item for item in after["files"] if item["key"] == "company-profile.md")
    assert profile["content"] == "# 企业画像\n\n示例企业"

    extra = await client.put(
        "/api/company-context/企业绩效",
        headers=auth,
        json={"content": "# 企业绩效\n\n利润率 18%"},
    )
    assert extra.status_code == 200
    assert extra.json()["key"] == "企业绩效.md"
    listed = (await client.get("/api/company-context", headers=auth)).json()
    assert {item["key"] for item in listed["files"]} == {
        "company-profile.md",
        "company-strategy.md",
        "company-culture.md",
        "business-goals.md",
        "context-rules.md",
        "企业绩效.md",
    }

    removed = await client.delete(
        "/api/company-context/企业绩效",
        headers=auth,
    )
    assert removed.status_code == 200
    assert removed.json() == {"deleted": True}


@pytest.mark.parametrize("payload", [{}, {"enabled": None}])
async def test_company_context_settings_rejects_invalid_bodies(env, payload: dict) -> None:
    client, _srv, auth = env
    r = await client.put(
        "/api/company-context/settings",
        headers=auth,
        json=payload,
    )
    assert r.status_code == 422


async def test_sync_captures_workspace_edits(env_with_main_agent) -> None:
    client, srv, auth, agent_id = env_with_main_agent
    assert srv.app_runtime is not None
    registry = srv.app_runtime.agent_registry
    workspace = registry.workspace_for_agent(agent_id, 1)
    assert workspace is not None
    await workspace.aupload_bytes(
        "企业上下文/测试同步.md",
        "# 测试同步\n\n写入工作区后由 sync 抓取。".encode(),
    )

    synced = await client.post(
        "/api/company-context/sync",
        headers=auth,
        json={"agent_id": agent_id},
    )
    assert synced.status_code == 200
    assert synced.json() == {"synced": True, "agent_id": agent_id}

    listed = (await client.get("/api/company-context", headers=auth)).json()
    files = {item["filename"]: item["content"] for item in listed["files"]}
    assert files["测试同步.md"] == "# 测试同步\n\n写入工作区后由 sync 抓取。"
