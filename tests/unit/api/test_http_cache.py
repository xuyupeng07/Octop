"""Conditional GET middleware for allowlisted JSON API responses."""

from __future__ import annotations

import httpx
import pytest
from starlette.applications import Starlette
from starlette.responses import JSONResponse, PlainTextResponse
from starlette.routing import Route

from octop.api.middleware.http_cache import HttpCacheMiddleware


def _app() -> Starlette:
    async def agents(request):  # noqa: ANN001
        return JSONResponse([{"agent_id": "agent-1"}])

    async def other(request):  # noqa: ANN001
        return JSONResponse({"ok": True})

    async def text(request):  # noqa: ANN001
        return PlainTextResponse("plain")

    async def private_json(request):  # noqa: ANN001
        return JSONResponse({"secret": True}, headers={"Cache-Control": "no-store"})

    app = Starlette(
        routes=[
            Route("/api/agents", agents),
            Route("/api/other", other),
            Route("/api/agents/text", text),
            Route("/api/agents/private", private_json),
        ]
    )
    app.add_middleware(HttpCacheMiddleware)
    return app


async def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=_app()), base_url="http://test")


@pytest.mark.asyncio
async def test_cacheable_json_gets_etag_and_revalidates() -> None:
    async with await _client() as client:
        first = await client.get("/api/agents")
        assert first.status_code == 200
        assert first.headers["cache-control"] == "private, no-cache"
        etag = first.headers["etag"]
        assert etag.startswith('W/"')
        assert "authorization" in first.headers["vary"].lower()
        assert "x-octop-agent-id" in first.headers["vary"].lower()

        second = await client.get("/api/agents", headers={"If-None-Match": etag})
        assert second.status_code == 304
        assert second.content == b""
        assert second.headers["etag"] == etag


@pytest.mark.asyncio
async def test_non_allowlisted_path_is_untouched() -> None:
    async with await _client() as client:
        response = await client.get("/api/other")
    assert response.status_code == 200
    assert "etag" not in response.headers
    assert "cache-control" not in response.headers


@pytest.mark.asyncio
async def test_non_json_response_is_untouched() -> None:
    async with await _client() as client:
        response = await client.get("/api/agents/text")
    assert response.status_code == 200
    assert "etag" not in response.headers


@pytest.mark.asyncio
async def test_no_store_response_is_untouched() -> None:
    async with await _client() as client:
        response = await client.get("/api/agents/private")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert "etag" not in response.headers


@pytest.mark.asyncio
async def test_post_is_never_cached() -> None:
    async with await _client() as client:
        response = await client.post("/api/agents")
    assert response.status_code == 405
    assert "etag" not in response.headers
