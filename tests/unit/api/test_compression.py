"""Selective gzip middleware: text compressed, binaries/SSE untouched."""

from __future__ import annotations

import httpx
import pytest
from starlette.applications import Starlette
from starlette.responses import (
    FileResponse,
    JSONResponse,
    PlainTextResponse,
    Response,
    StreamingResponse,
)
from starlette.routing import Route

from octop.api.middleware.compression import (
    SelectiveGZipMiddleware,
    is_compressible_content_type,
)


def _app() -> Starlette:
    async def big_text(request):  # noqa: ANN001
        return PlainTextResponse("x" * 5000)

    async def small_text(request):  # noqa: ANN001
        return PlainTextResponse("ok")

    async def big_json(request):  # noqa: ANN001
        return JSONResponse({"items": ["x" * 80 for _ in range(80)]})

    async def png(request):  # noqa: ANN001
        return Response(b"\x89PNG\r\n\x1a\n" + b"\x00" * 5000, media_type="image/png")

    async def sse(request):  # noqa: ANN001
        async def events():
            for index in range(3):
                yield f"data: {index}\n\n".encode()

        return StreamingResponse(events(), media_type="text/event-stream")

    app = Starlette(
        routes=[
            Route("/text", big_text),
            Route("/small", small_text),
            Route("/json", big_json),
            Route("/image", png),
            Route("/sse", sse),
        ]
    )
    app.add_middleware(SelectiveGZipMiddleware, minimum_size=1024)
    return app


@pytest.mark.asyncio
async def test_large_text_is_gzipped() -> None:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app()), base_url="http://test"
    ) as client:
        response = await client.get("/text", headers={"Accept-Encoding": "gzip"})
    assert response.status_code == 200
    assert response.headers["content-encoding"] == "gzip"
    assert "accept-encoding" in response.headers["vary"].lower()
    assert response.text == "x" * 5000


@pytest.mark.asyncio
async def test_large_json_is_gzipped() -> None:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app()), base_url="http://test"
    ) as client:
        response = await client.get("/json", headers={"Accept-Encoding": "gzip"})
    assert response.headers["content-encoding"] == "gzip"
    assert len(response.json()["items"]) == 80


@pytest.mark.asyncio
async def test_small_response_is_not_gzipped() -> None:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app()), base_url="http://test"
    ) as client:
        response = await client.get("/small", headers={"Accept-Encoding": "gzip"})
    assert "content-encoding" not in response.headers


@pytest.mark.asyncio
async def test_binary_response_is_not_gzipped() -> None:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app()), base_url="http://test"
    ) as client:
        response = await client.get("/image", headers={"Accept-Encoding": "gzip"})
    assert "content-encoding" not in response.headers
    assert response.headers["content-type"].startswith("image/png")


@pytest.mark.asyncio
async def test_event_stream_is_not_gzipped() -> None:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app()), base_url="http://test"
    ) as client:
        response = await client.get("/sse", headers={"Accept-Encoding": "gzip"})
    assert "content-encoding" not in response.headers
    assert "data: 0" in response.text


@pytest.mark.asyncio
async def test_file_response_is_gzipped(tmp_path) -> None:
    asset = tmp_path / "app.js"
    body = "console.log('x');\n" * 20_000
    asset.write_text(body)

    app = Starlette(routes=[Route("/app.js", lambda request: FileResponse(asset))])
    app.add_middleware(SelectiveGZipMiddleware, minimum_size=1024)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/app.js", headers={"Accept-Encoding": "gzip"})
    assert response.status_code == 200
    assert response.headers["content-encoding"] == "gzip"
    assert response.text == body


@pytest.mark.asyncio
async def test_identity_encoding_is_respected() -> None:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=_app()), base_url="http://test"
    ) as client:
        response = await client.get("/text", headers={"Accept-Encoding": "identity"})
    assert "content-encoding" not in response.headers
    assert response.text == "x" * 5000


def test_content_type_allowlist() -> None:
    assert is_compressible_content_type("application/json; charset=utf-8")
    assert is_compressible_content_type("text/css")
    assert is_compressible_content_type("text/event-stream") is False
    assert is_compressible_content_type("image/png") is False
    assert is_compressible_content_type("application/pdf") is False
    assert is_compressible_content_type("font/woff2") is False
