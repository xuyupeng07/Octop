"""Shared agent list and ownership behavior."""

from __future__ import annotations

import pytest

from octop.infra.gateway.threads import ThreadRegistry
from tests.support.auth import create_user, resolve_user_id


@pytest.fixture
async def env(env_with_provider):
    yield env_with_provider


async def _shared_agent(env) -> tuple[object, dict[str, str], dict[str, str], str]:
    client, _srv, admin_auth = env
    owner_auth = await create_user(client, admin_auth, username="share_owner")
    peer_auth = await create_user(client, admin_auth, username="share_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "shared-bot"},
    )
    assert response.status_code == 201, response.text
    return client, owner_auth, peer_auth, response.json()["agent_id"]


async def test_shared_agent_appears_for_other_user(env) -> None:
    client, owner_auth, peer_auth, agent_id = await _shared_agent(env)

    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text
    assert response.json()["is_shared"] is True

    response = await client.get("/api/agents", headers=owner_auth)
    assert response.status_code == 200
    owned = {row["agent_id"]: row for row in response.json()}
    assert owned[agent_id]["is_shared"] is True
    assert owned[agent_id]["is_owner"] is True

    response = await client.get("/api/agents", headers=peer_auth)
    assert response.status_code == 200
    agents = {row["agent_id"]: row for row in response.json()}
    assert agent_id in agents
    assert agents[agent_id]["is_owner"] is False
    assert agents[agent_id]["owner_username"] == "share_owner"

    response = await client.get(f"/api/agents/{agent_id}", headers=peer_auth)
    assert response.status_code == 200
    assert response.json()["is_shared"] is True
    assert response.json()["is_owner"] is False


async def test_create_agent_can_be_shared(env) -> None:
    client, _srv, admin_auth = env
    owner_auth = await create_user(client, admin_auth, username="shared_create_owner")
    peer_auth = await create_user(client, admin_auth, username="shared_create_peer")

    response = await client.post(
        "/api/agents",
        headers=owner_auth,
        json={"name": "created-shared-bot", "config": {}, "is_shared": True},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    assert response.json()["is_shared"] is True

    response = await client.get("/api/agents", headers=peer_auth)
    assert response.status_code == 200
    assert agent_id in {row["agent_id"] for row in response.json()}


async def test_peer_cannot_patch_shared_agent(env) -> None:
    client, owner_auth, peer_auth, agent_id = await _shared_agent(env)
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=peer_auth,
        json={"name": "hijack"},
    )
    assert response.status_code == 403


async def test_peer_cannot_mutate_shared_agent_workspace_or_skills(env) -> None:
    client, owner_auth, peer_auth, agent_id = await _shared_agent(env)
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    response = await client.put(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "AGENTS.md"},
        json={"content": "peer mutation"},
    )
    assert response.status_code == 404

    response = await client.post(
        f"/api/agents/{agent_id}/skills/example/disable",
        headers=peer_auth,
    )
    assert response.status_code == 403

    response = await client.get(
        f"/api/agents/{agent_id}/skills",
        headers=peer_auth,
    )
    assert response.status_code == 200, response.text

    response = await client.post(
        "/api/mbti/apply",
        headers={**peer_auth, "X-Octop-Agent-Id": agent_id},
        json={"code": "INTJ"},
    )
    assert response.status_code == 403

    response = await client.get(
        f"/api/agents/{agent_id}/terminal/context",
        headers=peer_auth,
    )
    assert response.status_code == 403

    response = await client.get(
        f"/api/agents/{agent_id}/chat/welcome",
        headers=peer_auth,
    )
    assert response.status_code == 200, response.text
    assert "welcome_message" in response.json()

    response = await client.get(f"/api/agents/{agent_id}/threads", headers=peer_auth)
    assert response.status_code == 200, response.text


async def test_shared_viewer_gets_isolated_workspace(env) -> None:
    client, srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="isolate_owner")
    peer_auth = await create_user(client, _admin_auth, username="isolate_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "isolated-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text
    peer_id = await resolve_user_id(client, _admin_auth, "isolate_peer")

    response = await client.put(
        f"/api/agents/{agent_id}/workspace/file",
        headers=owner_auth,
        params={"path": "inbound/shared-attachment.txt"},
        json={"content": "owner private attachment"},
    )
    assert response.status_code == 200, response.text

    # The owner's inbound file is instance data, not expert definition.
    response = await client.get(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "inbound/shared-attachment.txt"},
    )
    assert response.status_code == 404, response.text

    # The peer workspace contains the shared definition for the model, but
    # the workspace API hides shared definition from the viewer.
    response = await client.get(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "AGENTS.md"},
    )
    assert response.status_code == 404, response.text

    peer_ws = await srv.app_runtime.agent_registry.ensure_workspace_access(agent_id, peer_id)
    peer_agents = (await peer_ws.adownload_bytes("AGENTS.md")).decode("utf-8")
    await peer_ws.awrite_text("inbound/peer-only.txt", "peer private")
    response = await client.get(
        f"/api/agents/{agent_id}/workspace/file",
        headers=owner_auth,
        params={"path": "inbound/peer-only.txt"},
    )
    assert response.status_code == 404, response.text
    response = await client.get(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "inbound/peer-only.txt"},
    )
    assert response.status_code == 200, response.text

    # Peer's private workspace is a sibling of the owner workspace.
    owner_ws = srv.app_runtime.agent_registry.resolve_workspace_dir(agent_id)
    peer_host = srv.app_runtime.agent_registry.viewer_scope_for_agent(agent_id, peer_id)
    assert peer_host is not None
    assert peer_host.host_dir.parent == owner_ws.parent / ".users" / agent_id
    assert (peer_host.host_dir / "AGENTS.md").read_text(encoding="utf-8") == peer_agents


async def test_unshare_hides_agent_from_peer(env) -> None:
    client, owner_auth, peer_auth, agent_id = await _shared_agent(env)
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": False},
    )
    assert response.status_code == 200, response.text
    assert response.json()["is_shared"] is False

    response = await client.get("/api/agents", headers=peer_auth)
    assert response.status_code == 200
    assert agent_id not in {row["agent_id"] for row in response.json()}

    response = await client.get(f"/api/agents/{agent_id}", headers=peer_auth)
    assert response.status_code == 403


async def test_shared_agent_threads_are_private(env) -> None:
    client, owner_auth, peer_auth, agent_id = await _shared_agent(env)
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    response = await client.post(f"/api/agents/{agent_id}/threads", headers=owner_auth)
    assert response.status_code == 201, response.text
    owner_thread_id = response.json()["thread_id"]

    response = await client.post(f"/api/agents/{agent_id}/threads", headers=peer_auth)
    assert response.status_code == 201, response.text
    peer_thread_id = response.json()["thread_id"]

    response = await client.get(f"/api/agents/{agent_id}/threads", headers=peer_auth)
    assert response.status_code == 200, response.text
    assert {thread["thread_id"] for thread in response.json()} == {peer_thread_id}

    response = await client.get(
        f"/api/agents/{agent_id}/threads/{owner_thread_id}/history",
        headers=peer_auth,
    )
    assert response.status_code == 403


async def test_shared_viewer_marks_own_unread_read(env) -> None:
    client, srv, admin_auth = env
    owner_auth = await create_user(client, admin_auth, username="read_owner")
    peer_auth = await create_user(client, admin_auth, username="read_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "read-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    owner_id = await resolve_user_id(client, admin_auth, "read_owner")
    peer_id = await resolve_user_id(client, admin_auth, "read_peer")
    sessions = srv.services.session_repo
    for user_id, label in ((owner_id, "owner"), (peer_id, "peer")):
        session_key = ThreadRegistry.dashboard_key(agent_id=agent_id, user_id=user_id)
        sessions.upsert(
            session_key=session_key,
            agent_id=agent_id,
            user_id=user_id,
            channel_type="dashboard",
            chat_type="dm",
            thread_id=f"thr_{label}",
        )
        sessions.increment_unread(session_key, delta=2)

    denied = await client.post(f"/api/agents/{agent_id}/read", headers=peer_auth)
    assert denied.status_code == 403

    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    cleared = await client.post(f"/api/agents/{agent_id}/read", headers=peer_auth)
    assert cleared.status_code == 204, cleared.text

    response = await client.get("/api/agents", headers=peer_auth)
    assert response.status_code == 200
    peer_row = next(row for row in response.json() if row["agent_id"] == agent_id)
    assert peer_row["unread_count"] == 0

    response = await client.get("/api/agents", headers=owner_auth)
    assert response.status_code == 200
    owner_row = next(row for row in response.json() if row["agent_id"] == agent_id)
    assert owner_row["unread_count"] == 2


async def test_peer_cannot_rebind_session_to_owner_thread(env) -> None:
    client, owner_auth, peer_auth, agent_id = await _shared_agent(env)
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    response = await client.post(f"/api/agents/{agent_id}/threads", headers=owner_auth)
    assert response.status_code == 201, response.text
    owner_thread_id = response.json()["thread_id"]

    response = await client.patch(
        f"/api/agents/{agent_id}/session",
        headers=peer_auth,
        json={"thread_id": owner_thread_id},
    )
    assert response.status_code == 403


async def test_shared_viewer_chat_uses_private_runtime(env) -> None:
    client, srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="runtime_owner")
    await create_user(client, _admin_auth, username="runtime_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "runtime-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text
    peer_id = await resolve_user_id(client, _admin_auth, "runtime_peer")

    response = await client.put(
        f"/api/agents/{agent_id}/workspace/file",
        headers=owner_auth,
        params={"path": "skills/demo/SKILL.md"},
        json={"content": "---\nname: demo\ndescription: demo\n---\n\nbody\n"},
    )
    assert response.status_code == 200, response.text

    registry = srv.app_runtime.agent_registry
    runtime_key = f"{agent_id}__u{peer_id}"
    chunks = [
        chunk
        async for chunk in registry.stream(
            agent_id,
            {
                "messages": "hello",
                "user": str(peer_id),
                "thread_id": "thr_viewer_scope_test",
            },
        )
    ]
    assert chunks[-1]["type"] == "state_snapshot"
    assert registry._harness_manager is not None
    entry = registry._harness_manager.get_agent(runtime_key)
    peer_scope = registry.viewer_scope_for_agent(agent_id, peer_id)
    assert peer_scope is not None
    assert entry.agent.workspace.workspace_dir == peer_scope.host_dir
    assert (peer_scope.host_dir / "AGENTS.md").is_file()
    assert not (peer_scope.host_dir / "skills" / "demo").exists()
    assert not any((peer_scope.host_dir / "skills").rglob("SKILL.md"))
    assert not (peer_scope.host_dir / ".octop" / "skills" / "demo").exists()
    owner_skills = registry.resolve_workspace_dir(agent_id) / "skills"
    assert str(owner_skills) in [str(item) for item in (entry.agent.config.skills_dir or [])]

    # The owner runtime is separate and still points at the owner workspace.
    owner_entry = registry._harness_manager.get_agent(agent_id)
    assert owner_entry.agent.workspace.workspace_dir == registry.resolve_workspace_dir(agent_id)


async def test_shared_workspace_include_extensions_and_exclude(env) -> None:
    client, srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="share_globs_owner")
    peer_auth = await create_user(client, _admin_auth, username="share_globs_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "globs-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    # Peer opens the expert once, creating a scope with the default policy.
    peer_id = await resolve_user_id(client, _admin_auth, "share_globs_peer")
    await srv.app_runtime.agent_registry.ensure_workspace_access(agent_id, peer_id)

    for path, content in (
        ("pinyu/method.md", "public method"),
        ("pinyu/企业档案.md", "owner company"),
    ):
        response = await client.put(
            f"/api/agents/{agent_id}/workspace/file",
            headers=owner_auth,
            params={"path": path},
            json={"content": content},
        )
        assert response.status_code == 200, response.text

    response = await client.get(f"/api/agents/{agent_id}/shared-workspace", headers=owner_auth)
    assert response.status_code == 200, response.text
    assert response.json() == {"include": [], "exclude": []}

    response = await client.get(
        f"/api/agents/{agent_id}/shared-workspace/preview", headers=owner_auth
    )
    assert response.status_code == 200, response.text
    preview = response.json()
    paths = {item["path"] for item in preview["files"]}
    assert "AGENTS.md" in paths
    assert "pinyu/企业档案.md" not in paths

    response = await client.put(
        f"/api/agents/{agent_id}/shared-workspace",
        headers=owner_auth,
        json={"include": ["pinyu/**"], "exclude": ["pinyu/企业档案.md"]},
    )
    assert response.status_code == 200, response.text

    response = await client.get(
        f"/api/agents/{agent_id}/shared-workspace/preview", headers=owner_auth
    )
    assert response.status_code == 200, response.text
    paths = {item["path"] for item in response.json()["files"]}
    assert "pinyu/method.md" in paths
    assert "pinyu/企业档案.md" not in paths

    peer_ws = await srv.app_runtime.agent_registry.ensure_workspace_access(agent_id, peer_id)
    assert (await peer_ws.adownload_bytes("pinyu/method.md")).decode("utf-8") == "public method"
    assert await peer_ws.aexists("pinyu/企业档案.md") is False

    response = await client.get(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "pinyu/method.md"},
    )
    assert response.status_code == 404, response.text

    # Only the owner can change the share policy.
    response = await client.put(
        f"/api/agents/{agent_id}/shared-workspace",
        headers=peer_auth,
        json={"include": ["**"]},
    )
    assert response.status_code == 403


async def test_shared_definition_owner_update_propagates(env) -> None:
    client, srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="propagate_owner")
    await create_user(client, _admin_auth, username="propagate_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "propagate-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text
    peer_id = await resolve_user_id(client, _admin_auth, "propagate_peer")

    registry = srv.app_runtime.agent_registry
    scope = registry.viewer_scope_for_agent(agent_id, peer_id)
    assert scope is not None
    first = registry.stream(
        agent_id,
        {"messages": "hi", "user": str(peer_id), "thread_id": "thr_propagate_1"},
    )
    try:
        await anext(first)
    finally:
        await first.aclose()
    old_agents = (scope.host_dir / "AGENTS.md").read_text(encoding="utf-8")

    response = await client.put(
        f"/api/agents/{agent_id}/workspace/file",
        headers=owner_auth,
        params={"path": "AGENTS.md"},
        json={"content": "updated shared definition"},
    )
    assert response.status_code == 200, response.text

    stream = registry.stream(
        agent_id,
        {"messages": "again", "user": str(peer_id), "thread_id": "thr_propagate_2"},
    )
    try:
        await anext(stream)
    finally:
        await stream.aclose()
    assert (scope.host_dir / "AGENTS.md").read_text(encoding="utf-8") == (
        "updated shared definition"
    )
    assert old_agents != "updated shared definition"


async def test_shared_viewer_sees_owner_avatar(env) -> None:
    client, owner_auth, peer_auth, agent_id = await _shared_agent(env)
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16
    response = await client.post(
        f"/api/agents/{agent_id}/avatar",
        headers=owner_auth,
        files={"file": ("face.png", png, "image/png")},
    )
    assert response.status_code == 201, response.text
    owner_icon = response.json()["icon_url"]
    assert owner_icon.startswith(f"/api/agents/{agent_id}/avatar")

    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    response = await client.get(owner_icon, headers=peer_auth)
    assert response.status_code == 200, response.text
    assert response.content == png
    assert response.headers["content-type"].startswith("image/png")

    listed = (await client.get("/api/agents", headers=peer_auth)).json()
    peer_row = next(row for row in listed if row["agent_id"] == agent_id)
    assert peer_row["icon_url"] == owner_icon

    # A viewer still cannot replace the owner's profile avatar.
    response = await client.post(
        f"/api/agents/{agent_id}/avatar",
        headers=peer_auth,
        files={"file": ("peer.png", png, "image/png")},
    )
    assert response.status_code == 403


async def test_shared_folder_is_distributed_by_default(env) -> None:
    client, srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="shared_dir_owner")
    peer_auth = await create_user(client, _admin_auth, username="shared_dir_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "shared-dir-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    for path, content in (
        ("shared/pinyu/method.md", "shared method"),
        ("shared/USER.md", "must stay private"),
    ):
        response = await client.put(
            f"/api/agents/{agent_id}/workspace/file",
            headers=owner_auth,
            params={"path": path},
            json={"content": content},
        )
        assert response.status_code == 200, response.text

    peer_id = await resolve_user_id(client, _admin_auth, "shared_dir_peer")
    peer_ws = await srv.app_runtime.agent_registry.ensure_workspace_access(agent_id, peer_id)
    assert (await peer_ws.adownload_bytes("shared/pinyu/method.md")).decode(
        "utf-8"
    ) == "shared method"
    assert await peer_ws.aexists("shared/USER.md") is False

    # Shared definition is hidden from the viewer workspace API.
    for path in ("shared/pinyu/method.md", "shared/USER.md"):
        response = await client.get(
            f"/api/agents/{agent_id}/workspace/file",
            headers=peer_auth,
            params={"path": path},
        )
        assert response.status_code == 404, response.text

    response = await client.put(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "shared/pinyu/method.md"},
        json={"content": "peer edit"},
    )
    assert response.status_code == 404


async def test_shared_viewer_can_read_but_never_edit_owner_skills(env) -> None:
    client, _srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="skill_owner")
    peer_auth = await create_user(client, _admin_auth, username="skill_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "skill-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    response = await client.put(
        f"/api/agents/{agent_id}/workspace/file",
        headers=owner_auth,
        params={"path": "skills/demo/SKILL.md"},
        json={"content": "---\nname: demo\ndescription: demo skill\n---\n\nbody\n"},
    )
    assert response.status_code == 200, response.text

    owner_skills = await client.get(f"/api/agents/{agent_id}/skills", headers=owner_auth)
    assert owner_skills.status_code == 200, owner_skills.text
    assert "demo" in {row["slug"] for row in owner_skills.json()}

    # The read-only profile shows the shared skill catalog to viewers.
    peer_skills = await client.get(f"/api/agents/{agent_id}/skills", headers=peer_auth)
    assert peer_skills.status_code == 200, peer_skills.text
    assert "demo" in {row["slug"] for row in peer_skills.json()}

    response = await client.get(f"/api/agents/{agent_id}/skills/demo", headers=peer_auth)
    assert response.status_code == 403

    response = await client.get(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "skills/demo/SKILL.md"},
    )
    assert response.status_code == 404

    response = await client.get(f"/api/agents/{agent_id}/skills/demo/export", headers=peer_auth)
    assert response.status_code == 403


async def test_shared_viewer_can_list_own_workspace_tree(env) -> None:
    client, srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="tree_owner")
    peer_auth = await create_user(client, _admin_auth, username="tree_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "tree-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text
    peer_id = await resolve_user_id(client, _admin_auth, "tree_peer")

    ws = await srv.app_runtime.agent_registry.ensure_workspace_access(agent_id, peer_id)
    await ws.awrite_text("generated/hello.md", "hello", force=True)
    await ws.awrite_text("USER.md", "peer profile", force=True)

    response = await client.get(
        f"/api/agents/{agent_id}/workspace/tree",
        headers=peer_auth,
        params={"path": "/generated", "from_workspace": "true"},
    )
    assert response.status_code == 200, response.text
    assert any(row["path"].endswith("hello.md") for row in response.json())

    # Shared definition stays hidden; private files stay visible.
    response = await client.get(
        f"/api/agents/{agent_id}/workspace/tree",
        headers=peer_auth,
        params={"path": "/", "from_workspace": "true"},
    )
    assert response.status_code == 200, response.text
    peer_root = {row["path"] for row in response.json()}
    assert "generated" in peer_root
    assert "USER.md" in peer_root
    assert "SOUL.md" not in peer_root
    assert "shared" not in peer_root
    assert "teachers" not in peer_root

    response = await client.get(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "/SOUL.md", "from_workspace": "true"},
    )
    assert response.status_code == 404

    # The owner workspace does not contain the viewer's generated file.
    response = await client.get(
        f"/api/agents/{agent_id}/workspace/tree",
        headers=owner_auth,
        params={"path": "/generated", "from_workspace": "true"},
    )
    assert response.status_code == 404


async def test_shared_viewer_can_manage_private_files_but_not_definitions(env) -> None:
    client, _srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="write_owner")
    peer_auth = await create_user(client, _admin_auth, username="write_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "write-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    for path, content in (
        ("generated/note.md", "private note"),
        ("USER.md", "peer profile"),
        ("pinyu/企业档案.md", "peer company"),
    ):
        response = await client.put(
            f"/api/agents/{agent_id}/workspace/file",
            headers=peer_auth,
            params={"path": f"/{path}", "from_workspace": "true"},
            json={"content": content},
        )
        assert response.status_code == 200, (path, response.text)

    for path in ("SOUL.md", "AGENTS.md", "shared/pinyu/杨老师方法论总纲.md"):
        response = await client.put(
            f"/api/agents/{agent_id}/workspace/file",
            headers=peer_auth,
            params={"path": path, "from_workspace": "true"},
            json={"content": "forbidden"},
        )
        assert response.status_code == 404, (path, response.text)

    response = await client.post(
        f"/api/agents/{agent_id}/workspace/mkdir",
        headers=peer_auth,
        params={"path": "generated/new", "from_workspace": "true"},
    )
    assert response.status_code == 201, response.text
    response = await client.post(
        f"/api/agents/{agent_id}/workspace/mkdir",
        headers=peer_auth,
        params={"path": "shared/new", "from_workspace": "true"},
    )
    assert response.status_code == 404, response.text

    response = await client.delete(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "generated/note.md", "from_workspace": "true"},
    )
    assert response.status_code == 204, response.text
    response = await client.delete(
        f"/api/agents/{agent_id}/workspace/file",
        headers=peer_auth,
        params={"path": "SOUL.md", "from_workspace": "true"},
    )
    assert response.status_code == 404, response.text


async def test_viewer_memory_api_is_account_scoped_and_shared(env) -> None:
    client, _srv, _admin_auth = env
    owner_auth = await create_user(client, _admin_auth, username="memory_owner")
    peer_auth = await create_user(client, _admin_auth, username="memory_peer")
    agent_ids: list[str] = []
    for name in ("memory-bot-a", "memory-bot-b"):
        response = await client.post(
            "/api/agents/from-expert/default",
            headers=owner_auth,
            json={"name": name},
        )
        assert response.status_code == 201, response.text
        agent_id = response.json()["agent_id"]
        response = await client.patch(
            f"/api/agents/{agent_id}",
            headers=owner_auth,
            json={"is_shared": True},
        )
        assert response.status_code == 200, response.text
        agent_ids.append(agent_id)

    response = await client.put(
        f"/api/agents/{agent_ids[0]}/memory/user",
        headers=peer_auth,
        json={"content": "账号画像：广州环际，偏好短句"},
    )
    assert response.status_code == 200, response.text

    response = await client.get(
        f"/api/agents/{agent_ids[1]}/memory/user",
        headers=peer_auth,
    )
    assert response.status_code == 200, response.text
    assert response.json()["content"] == "账号画像：广州环际，偏好短句"

    response = await client.get(
        f"/api/agents/{agent_ids[1]}/memory/user",
        headers=owner_auth,
    )
    assert response.status_code == 200, response.text
    assert response.json()["content"] != "账号画像：广州环际，偏好短句"

    response = await client.put(
        f"/api/agents/{agent_ids[0]}/memory/strong",
        headers=peer_auth,
        json={"content": "# 强记忆\n\n- 记住：回款口径"},
    )
    assert response.status_code == 200, response.text
    response = await client.get(
        f"/api/agents/{agent_ids[0]}/memory/strong",
        headers=peer_auth,
    )
    assert response.status_code == 200, response.text
    assert "回款口径" in response.json()["content"]
