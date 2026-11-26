"""Viewer-scoped proactive care configuration and scheduler registration."""

from __future__ import annotations

import pytest

from tests.support.auth import create_user


@pytest.mark.asyncio
async def test_shared_viewer_proactive_config_is_private(env_with_provider) -> None:
    client, _srv, admin_auth = env_with_provider
    owner_auth = await create_user(client, admin_auth, username="care_owner")
    peer_auth = await create_user(client, admin_auth, username="care_peer")
    response = await client.post(
        "/api/agents/from-expert/default",
        headers=owner_auth,
        json={"name": "care-scope-bot"},
    )
    assert response.status_code == 201, response.text
    agent_id = response.json()["agent_id"]
    response = await client.patch(
        f"/api/agents/{agent_id}",
        headers=owner_auth,
        json={"is_shared": True},
    )
    assert response.status_code == 200, response.text

    owner = await client.get(f"/api/agents/{agent_id}/proactive-care", headers=owner_auth)
    assert owner.status_code == 200, owner.text
    assert owner.json()["enabled"] is True

    peer_put = await client.put(
        f"/api/agents/{agent_id}/proactive-care",
        headers=peer_auth,
        json={"enabled": False, "min_interval_hours": 8, "max_interval_hours": 12},
    )
    assert peer_put.status_code == 200, peer_put.text
    assert peer_put.json()["enabled"] is False
    assert peer_put.json()["min_interval_hours"] == 8

    peer_get = await client.get(f"/api/agents/{agent_id}/proactive-care", headers=peer_auth)
    assert peer_get.status_code == 200, peer_get.text
    assert peer_get.json()["enabled"] is False

    owner_after = await client.get(f"/api/agents/{agent_id}/proactive-care", headers=owner_auth)
    assert owner_after.status_code == 200, owner_after.text
    assert owner_after.json()["enabled"] is True
