"""Integration tests for one-time user invites."""

from __future__ import annotations

import json

from octop.infra.agents.experts.default_agent import default_home_local_backend
from octop.infra.utils.host_dirs import host_fs_tree_root


async def test_invite_create_list_redeem_and_one_time(env) -> None:
    c, srv, auth = env

    r = await c.post(
        "/api/users/invites",
        headers=auth,
        json={"note": "for bob", "expires_in_days": 7},
    )
    assert r.status_code == 201, r.text
    invite = r.json()
    assert invite["status"] == "pending"
    assert invite["note"] == "for bob"
    assert invite["code"]
    assert invite["max_uses"] == 1
    assert invite["used_count"] == 0
    assert invite["remaining_uses"] == 1
    assert invite["invite_path"].startswith("/invite?code=")
    assert invite["invite_url"].endswith(invite["invite_path"])
    code = invite["code"]

    listed = await c.get("/api/users/invites", headers=auth)
    assert listed.status_code == 200
    assert any(row["code"] == code for row in listed.json())

    # Public validate — no auth
    v = await c.post("/api/auth/invite/validate", json={"code": code})
    assert v.status_code == 200
    assert v.json()["ok"] is True
    assert v.json()["remaining_uses"] == 1

    redeem = await c.post(
        "/api/auth/invite/redeem",
        json={
            "code": code,
            "username": "bob_invitee",
            "password": "InvitePass12",
            "phone": "13800138000",
            "display_name": "Bob",
        },
    )
    assert redeem.status_code == 200, redeem.text
    body = redeem.json()
    assert body["access_token"]
    assert body["user"]["username"] == "bob_invitee"
    assert body["user"]["role"] == "user"
    assert body["user"]["phone"] == "13800138000"
    assert body["user"]["permissions"] == []

    me = await c.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["username"] == "bob_invitee"

    # Same default expert as setup wizard (general-assistant), not pinned to ``main``.
    agents = await c.get(
        "/api/agents",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert agents.status_code == 200, agents.text
    bob_agents = agents.json()
    assert len(bob_agents) == 1
    assert bob_agents[0]["template_name"] == "general-assistant"
    assert bob_agents[0]["agent_id"] != "main"
    assert srv.app_runtime is not None
    bob_row = srv.app_runtime.agent_registry.get_row(bob_agents[0]["agent_id"])
    assert bob_row is not None
    bob_cfg = json.loads(bob_row.config_json or "{}")
    assert bob_cfg["backend"] == default_home_local_backend()
    assert bob_cfg["backend"]["root_dir"] == host_fs_tree_root()
    assert bob_cfg["workspace_dir"] == str(
        srv.paths.agent_workspace(bob_agents[0]["agent_id"]).resolve()
    )

    again = await c.post(
        "/api/auth/invite/redeem",
        json={
            "code": code,
            "username": "other_user",
            "password": "InvitePass12",
            "phone": "13800138001",
        },
    )
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "INVITE_USED"

    listed2 = await c.get("/api/users/invites", headers=auth)
    row = next(x for x in listed2.json() if x["code"] == code)
    assert row["status"] == "used"
    assert row["used_count"] == 1
    assert row["remaining_uses"] == 0


async def test_invite_redeem_requires_valid_phone(env) -> None:
    c, _srv, auth = env
    created = await c.post("/api/users/invites", headers=auth, json={})
    assert created.status_code == 201
    code = created.json()["code"]

    missing = await c.post(
        "/api/auth/invite/redeem",
        json={"code": code, "username": "no_phone", "password": "InvitePass12"},
    )
    assert missing.status_code == 422

    invalid = await c.post(
        "/api/auth/invite/redeem",
        json={
            "code": code,
            "username": "bad_phone",
            "password": "InvitePass12",
            "phone": "12345",
        },
    )
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "PHONE_INVALID"

    ok = await c.post(
        "/api/auth/invite/redeem",
        json={
            "code": code,
            "username": "good_phone",
            "password": "InvitePass12",
            "phone": "138-0013-8000",
        },
    )
    assert ok.status_code == 200, ok.text
    token = ok.json()["access_token"]
    assert ok.json()["user"]["phone"] == "13800138000"

    patched = await c.patch(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"phone": "13900139000"},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["phone"] == "13900139000"

    still_invalid = await c.patch(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"phone": "abc"},
    )
    assert still_invalid.status_code == 400
    assert still_invalid.json()["error"]["code"] == "PHONE_INVALID"


async def test_invite_multi_use_quota(env) -> None:
    c, _srv, auth = env

    created = await c.post(
        "/api/users/invites",
        headers=auth,
        json={"note": "team", "max_uses": 2},
    )
    assert created.status_code == 201, created.text
    invite = created.json()
    assert invite["max_uses"] == 2
    assert invite["used_count"] == 0
    assert invite["remaining_uses"] == 2
    code = invite["code"]

    first = await c.post(
        "/api/auth/invite/redeem",
        json={
            "code": code,
            "username": "multi_one",
            "password": "InvitePass12",
            "phone": "13800138002",
        },
    )
    assert first.status_code == 200, first.text

    validated = await c.post("/api/auth/invite/validate", json={"code": code})
    assert validated.status_code == 200
    assert validated.json()["remaining_uses"] == 1

    second = await c.post(
        "/api/auth/invite/redeem",
        json={
            "code": code,
            "username": "multi_two",
            "password": "InvitePass12",
            "phone": "13800138003",
        },
    )
    assert second.status_code == 200, second.text

    third = await c.post(
        "/api/auth/invite/redeem",
        json={
            "code": code,
            "username": "multi_three",
            "password": "InvitePass12",
            "phone": "13800138004",
        },
    )
    assert third.status_code == 409
    assert third.json()["error"]["code"] == "INVITE_USED"

    listed = await c.get("/api/users/invites", headers=auth)
    row = next(x for x in listed.json() if x["code"] == code)
    assert row["status"] == "used"
    assert row["used_count"] == 2
    assert row["remaining_uses"] == 0

    unlimited = await c.post(
        "/api/users/invites",
        headers=auth,
        json={"max_uses": 0},
    )
    assert unlimited.status_code == 201
    assert unlimited.json()["max_uses"] == 0
    assert unlimited.json()["remaining_uses"] is None

    invalid = await c.post(
        "/api/users/invites",
        headers=auth,
        json={"max_uses": -1},
    )
    assert invalid.status_code == 422


async def test_invite_revoke(env) -> None:
    c, _srv, auth = env
    created = await c.post("/api/users/invites", headers=auth, json={})
    assert created.status_code == 201
    invite_id = created.json()["id"]
    code = created.json()["code"]

    revoked = await c.post(f"/api/users/invites/{invite_id}/revoke", headers=auth)
    assert revoked.status_code == 200
    assert revoked.json()["status"] == "revoked"

    v = await c.post("/api/auth/invite/validate", json={"code": code})
    assert v.status_code == 410
    assert v.json()["error"]["code"] == "INVITE_REVOKED"


async def test_invite_admin_requires_users_permission(env) -> None:
    c, _srv, auth = env
    r = await c.post(
        "/api/users",
        headers=auth,
        json={"username": "normie", "password": "TestPass12", "role": "user"},
    )
    assert r.status_code == 201
    tok = (
        await c.post(
            "/api/auth/login",
            json={"username": "normie", "password": "TestPass12"},
        )
    ).json()["access_token"]
    denied = await c.get(
        "/api/users/invites",
        headers={"Authorization": f"Bearer {tok}"},
    )
    assert denied.status_code == 403
