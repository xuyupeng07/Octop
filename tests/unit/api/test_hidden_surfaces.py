"""Host-hidden surfaces keep their code but mount no HTTP routes."""

from __future__ import annotations

from pathlib import Path

import pytest
from tests.support.app import ensure_control_plane_bound

from octop.api.app import build_app
from octop.infra.server import OctopServer

_HIDDEN_ENV_KEYS = ("OCTOP_ENABLE_REMOTE_DESKTOP", "OCTOP_ENABLE_AGENT_COLLAB")


def _route_paths(server: OctopServer) -> set[str]:
    return set(build_app(server).openapi()["paths"])


async def _start(tmp_octop_home: Path) -> OctopServer:
    srv = OctopServer(home=tmp_octop_home)
    await srv.start()
    await ensure_control_plane_bound(srv)
    return srv


async def test_hidden_surfaces_mount_no_routes(
    tmp_octop_home: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for key in _HIDDEN_ENV_KEYS:
        monkeypatch.delenv(key, raising=False)
    srv = await _start(tmp_octop_home)
    try:
        paths = _route_paths(srv)
        assert "/api/acp" not in paths
        assert "/api/desktop/status" not in paths
    finally:
        await srv.stop()


async def test_hidden_surfaces_mount_when_enabled(
    tmp_octop_home: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for key in _HIDDEN_ENV_KEYS:
        monkeypatch.setenv(key, "1")
    srv = await _start(tmp_octop_home)
    try:
        paths = _route_paths(srv)
        assert "/api/acp" in paths
        assert "/api/desktop/status" in paths
    finally:
        await srv.stop()
