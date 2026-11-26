"""Admin conversation audit API: scope, filters, transcript and Excel export."""

from __future__ import annotations

import json
import time
from typing import Any

import pytest
from langchain_core.messages import AIMessage, HumanMessage, message_to_dict

from octop.infra.db.repos.thread_messages import ThreadMessageInput


def _wire(message: Any) -> str:
    return json.dumps(message_to_dict(message), ensure_ascii=False)


def _seed_agent(srv: Any, agent_id: str, *, user_id: int) -> None:
    now = int(time.time())
    with srv.services.db.connect() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO agents (agent_id, user_id, name, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (agent_id, user_id, agent_id, now, now),
        )


def _seed_conversation(
    srv: Any,
    *,
    thread_id: str,
    agent_id: str,
    user_id: int,
    title: str,
    human_text: str,
    ai_text: str,
    duration_ms: int = 1200,
) -> None:
    _seed_agent(srv, agent_id, user_id=user_id)
    srv.services.thread_repo.insert(
        thread_id=thread_id,
        agent_id=agent_id,
        user_id=user_id,
        channel_type="dashboard",
        session_key=f"dashboard:{agent_id}:{user_id}",
        title=title,
    )
    srv.services.thread_message_repo.append_if_ready(
        thread_id,
        [
            ThreadMessageInput(
                message_id=f"{thread_id}-user",
                role="human",
                message_json=_wire(HumanMessage(content=human_text, id=f"{thread_id}-user")),
                created_at=1_000,
            ),
            ThreadMessageInput(
                message_id=f"{thread_id}-ai",
                role="ai",
                message_json=_wire(
                    AIMessage(
                        content=ai_text,
                        id=f"{thread_id}-ai",
                        additional_kwargs={"turn_duration_ms": duration_ms},
                        tool_calls=[
                            {
                                "name": "read_file",
                                "args": {"path": "SOUL.md"},
                                "id": f"{thread_id}-call",
                                "type": "tool_call",
                            }
                        ],
                    )
                ),
                created_at=1_001,
            ),
        ],
    )
    srv.services.usage_repo.record(
        agent_id=agent_id,
        user_id=user_id,
        thread_id=thread_id,
        model="openai:gpt-4o-mini",
        input_tokens=100,
        output_tokens=40,
        ts=1_002,
    )


@pytest.fixture
async def env_conversation(env_usage: Any) -> Any:
    _client, srv, _admin_auth, _alice_auth, ctx = env_usage
    _seed_conversation(
        srv,
        thread_id="thread-alice-1",
        agent_id="conv-agent-1",
        user_id=ctx["alice_id"],
        title="Alice planning",
        human_text="alphaword please summarise the plan",
        ai_text="Here is the plan.",
    )
    _seed_conversation(
        srv,
        thread_id="thread-alice-2",
        agent_id="conv-agent-1",
        user_id=ctx["alice_id"],
        title="Budget review",
        human_text="check the budget",
        ai_text="Budget looks fine.",
    )
    yield env_usage


async def test_admin_lists_all_conversations(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, ctx = env_conversation
    r = await client.get("/api/admin/conversations?window=all", headers=admin_auth)
    assert r.status_code == 200
    payload = r.json()
    assert payload["total"] >= 2
    item = next(entry for entry in payload["items"] if entry["thread_id"] == "thread-alice-1")
    assert item["user_id"] == ctx["alice_id"]
    assert item["agent_name"] == "conv-agent-1"
    assert item["title"] == "Alice planning"
    assert item["message_count"] == 2
    assert item["user_message_count"] == 1
    assert item["assistant_message_count"] == 1
    assert item["total_tokens"] == 140
    assert item["turns"] == 1
    assert item["projection_status"] == "ready"
    assert item["last_message_role"] == "assistant"
    assert "Here is the plan." in (item["last_message_preview"] or "")
    summary = payload["summary"]
    assert summary["conversations"] == 2
    assert summary["active_users"] == 1
    assert summary["experts"] == 1
    assert summary["messages"] == 4
    assert summary["user_messages"] == 2
    assert summary["assistant_messages"] == 2
    assert summary["input_tokens"] == 200
    assert summary["output_tokens"] == 80
    assert summary["total_tokens"] == 280
    assert summary["model_calls"] == 2
    assert summary["turns"] == 2


async def test_non_admin_is_forbidden(env_conversation: Any) -> None:
    client, _srv, _admin_auth, alice_auth, _ctx = env_conversation
    for path in (
        "/api/admin/conversations?window=all",
        "/api/admin/conversations/facets",
        "/api/admin/conversations/thread-alice-1",
        "/api/admin/conversations/export.xlsx?window=all",
        "/api/admin/conversations/thread-alice-1/export.xlsx",
    ):
        r = await client.get(path, headers=alice_auth)
        assert r.status_code == 403, path


async def test_user_keyword_and_channel_filters(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, ctx = env_conversation
    r = await client.get(
        f"/api/admin/conversations?window=all&user_id={ctx['alice_id']}", headers=admin_auth
    )
    assert r.status_code == 200
    assert all(item["user_id"] == ctx["alice_id"] for item in r.json()["items"])
    assert r.json()["summary"]["conversations"] == 2

    r = await client.get(
        "/api/admin/conversations?window=all&keyword=alphaword", headers=admin_auth
    )
    assert r.status_code == 200
    ids = [item["thread_id"] for item in r.json()["items"]]
    assert ids == ["thread-alice-1"]

    r = await client.get(
        "/api/admin/conversations?window=all&channel_type=telegram", headers=admin_auth
    )
    assert r.status_code == 200
    assert r.json()["items"] == []


async def test_facets_expose_filters(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, _ctx = env_conversation
    r = await client.get("/api/admin/conversations/facets", headers=admin_auth)
    assert r.status_code == 200
    payload = r.json()
    assert "dashboard" in payload["channel_types"]
    agent = next(agent for agent in payload["agents"] if agent["agent_id"] == "conv-agent-1")
    user = next(user for user in payload["users"] if user["username"] == "alice")
    assert {"icon_name", "icon_url", "color"}.issubset(agent)
    assert {"avatar_icon", "avatar_url"}.issubset(user)


async def test_detail_returns_transcript_and_turn_metrics(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, _ctx = env_conversation
    r = await client.get("/api/admin/conversations/thread-alice-1", headers=admin_auth)
    assert r.status_code == 200
    payload = r.json()
    assert payload["thread"]["thread_id"] == "thread-alice-1"
    assert payload["message_total"] == 2
    assert payload["has_more"] is False
    roles = [message["role"] for message in payload["messages"]]
    assert roles == ["user", "assistant"]
    assert payload["messages"][0]["turn_index"] == 1
    assistant_blocks = payload["messages"][1]["content"]
    assert any(block.get("type") == "tool_use" for block in assistant_blocks)
    assert payload["messages"][1]["duration_ms"] == 1200
    assert payload["totals"]["total_tokens"] == 140
    assert payload["totals"]["models"] == ["openai:gpt-4o-mini"]
    turn = payload["turns"][0]
    assert turn["turn_index"] == 1
    assert turn["input_tokens"] == 100
    assert turn["output_tokens"] == 40
    assert turn["tool_call_count"] == 1
    assert turn["status"] == "ok"
    assert turn["duration_ms"] == 1200


async def test_detail_pagination(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, _ctx = env_conversation
    r = await client.get("/api/admin/conversations/thread-alice-1?limit=1", headers=admin_auth)
    assert r.status_code == 200
    payload = r.json()
    assert payload["has_more"] is True
    assert payload["next_before_seq"] == 2
    assert [message["role"] for message in payload["messages"]] == ["assistant"]

    r = await client.get(
        f"/api/admin/conversations/thread-alice-1?limit=1&before_seq={payload['next_before_seq']}",
        headers=admin_auth,
    )
    assert r.status_code == 200
    older = r.json()
    assert older["has_more"] is False
    assert [message["role"] for message in older["messages"]] == ["user"]


async def test_detail_unknown_thread_404(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, _ctx = env_conversation
    r = await client.get("/api/admin/conversations/missing-thread", headers=admin_auth)
    assert r.status_code == 404


async def test_list_export_returns_xlsx(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, ctx = env_conversation
    r = await client.get(
        f"/api/admin/conversations/export.xlsx?window=all&user_id={ctx['alice_id']}",
        headers=admin_auth,
    )
    assert r.status_code == 200
    assert r.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    assert r.content[:2] == b"PK"


async def test_detail_export_returns_xlsx(env_conversation: Any) -> None:
    client, _srv, admin_auth, _alice_auth, _ctx = env_conversation
    r = await client.get("/api/admin/conversations/thread-alice-1/export.xlsx", headers=admin_auth)
    assert r.status_code == 200
    assert r.content[:2] == b"PK"
