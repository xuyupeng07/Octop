from __future__ import annotations

from pathlib import Path

import httpx
import pytest
from tests.support.app import ensure_control_plane_bound
from tests.support.auth import bearer, bootstrap_admin, login

from octop.api.app import build_app
from octop.infra.server import OctopServer


@pytest.fixture
async def client(tmp_path: Path):
    srv = OctopServer(home=tmp_path)
    await srv.start()
    await ensure_control_plane_bound(srv)
    app = build_app(srv)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://testserver"
    ) as c:
        yield c, tmp_path
    await srv.stop()


async def test_download_link_opens_without_credentials(client) -> None:
    c, home = client
    await bootstrap_admin(c, home)
    token = await login(c)
    created = await c.post(
        "/api/downloads/link",
        headers=bearer(token),
        files={"file": ("报告.docx", b"hello", "application/octet-stream")},
    )
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["filename"] == "报告.docx"
    assert body["expires_in"] > 0
    assert body["url"].startswith("/api/downloads/link/")

    opened = await c.get(body["url"])
    assert opened.status_code == 200, opened.text
    assert opened.content == b"hello"
    assert opened.headers["content-type"] == "application/octet-stream"
    assert "filename*=UTF-8''%E6%8A%A5%E5%91%8A.docx" in opened.headers["content-disposition"]
    assert opened.headers["cache-control"] == "no-store"


async def test_download_link_requires_login_to_create(client) -> None:
    c, home = client
    await bootstrap_admin(c, home)
    response = await c.post(
        "/api/downloads/link",
        files={"file": ("note.txt", b"hello", "text/plain")},
    )
    assert response.status_code == 401


async def test_unknown_download_link_is_not_found(client) -> None:
    c, home = client
    await bootstrap_admin(c, home)
    response = await c.get("/api/downloads/link/not-a-real-token")
    assert response.status_code == 404


async def test_inline_html_link_renders_in_browser(client) -> None:
    c, home = client
    await bootstrap_admin(c, home)
    token = await login(c)
    created = await c.post(
        "/api/downloads/link?inline=1",
        headers=bearer(token),
        files={"file": ("报告.html", b"<h1>ok</h1>", "text/html")},
    )
    assert created.status_code == 200, created.text
    opened = await c.get(created.json()["url"])
    assert opened.status_code == 200, opened.text
    assert opened.text == "<h1>ok</h1>"
    assert opened.headers["content-type"] == "text/html; charset=utf-8"
    assert opened.headers["content-disposition"].startswith("inline;")
    # Opaque origin: the rendered file cannot read the dashboard's JWT.
    assert opened.headers["content-security-policy"] == (
        "sandbox allow-scripts allow-popups allow-forms"
    )
    assert opened.headers["x-content-type-options"] == "nosniff"


async def test_inline_link_rejects_non_html(client) -> None:
    c, home = client
    await bootstrap_admin(c, home)
    token = await login(c)
    response = await c.post(
        "/api/downloads/link?inline=1",
        headers=bearer(token),
        files={"file": ("note.txt", b"hello", "text/plain")},
    )
    assert response.status_code == 400, response.text
    assert response.json()["error"]["code"] == "ATTACHMENT_UNSUPPORTED_TYPE"
