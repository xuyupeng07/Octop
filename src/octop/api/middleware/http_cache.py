"""Conditional-GET support for read-only API responses.

The dashboard has its own in-memory query cache; this middleware covers the
other half: a browser reload (or a second tab) can revalidate a JSON response
with ``If-None-Match`` and receive ``304`` instead of the full body.

Only allowlisted resource prefixes are touched. Responses are marked
``private, no-cache`` (never ``max-age``) so a shared browser profile always
revalidates against the current account and an expired JWT cannot be bypassed
by a cached body.
"""

from __future__ import annotations

import hashlib
from typing import Any

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_CACHEABLE_PREFIXES = (
    "/api/agents",
    "/api/experts",
    "/api/skill-packages",
    "/api/knowledge-bases",
    "/api/connector-instances",
    "/api/connectors",
    "/api/models",
    "/api/providers",
    "/api/cron",
    "/api/settings/timezone",
    "/api/i18n",
    "/api/admin/users",
    "/api/admin/usage",
    "/api/user-groups",
    "/api/user-roles",
    "/api/teams",
    "/api/config/channels",
    "/api/company-context",
)

_VARY_HEADERS = ("Authorization", "Accept-Language", "X-Octop-Agent-Id")


def is_cacheable_api_path(path: str) -> bool:
    if not any(path == prefix or path.startswith(f"{prefix}/") for prefix in _CACHEABLE_PREFIXES):
        return False
    # Channel live status is polled; never turn it into a 304.
    return not path.endswith("/status")


def _etag(body: bytes) -> str:
    return f'W/"{hashlib.sha256(body).hexdigest()[:32]}"'


def _etag_matches(header_value: str, etag: str) -> bool:
    candidates = [part.strip() for part in header_value.split(",") if part.strip()]
    if "*" in candidates:
        return True
    normalized = etag.removeprefix("W/")
    return any(candidate.removeprefix("W/") == normalized for candidate in candidates)


def _add_vary(headers: MutableHeaders) -> None:
    existing = (headers.get("vary") or "").lower()
    for header in _VARY_HEADERS:
        if header.lower() not in existing:
            headers.add_vary_header(header)


class HttpCacheMiddleware:
    """Add ETag/304 to allowlisted JSON GETs without buffering streams."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] != "GET"
            or not is_cacheable_api_path(scope.get("path", ""))
        ):
            await self.app(scope, receive, send)
            return

        request_headers = Headers(scope=scope)
        if_none_match = request_headers.get("if-none-match", "")

        start_message: Message | None = None
        body = bytearray()
        passthrough = False
        buffered_bodies: list[Message] = []

        async def flush_passthrough() -> None:
            nonlocal passthrough
            passthrough = True
            if start_message is not None:
                await send(start_message)
            for buffered in buffered_bodies:
                await send(buffered)
            buffered_bodies.clear()

        async def capture(message: Message) -> None:
            nonlocal start_message
            if message["type"] == "http.response.start":
                start_message = message
                headers = Headers(raw=message["headers"])
                content_type = headers.get("content-type", "")
                cache_control = headers.get("cache-control", "").lower()
                if (
                    message["status"] != 200
                    or not content_type.startswith("application/json")
                    or "content-encoding" in headers
                    or "no-store" in cache_control
                ):
                    await flush_passthrough()
                return

            if message["type"] != "http.response.body":
                await send(message)
                return

            if passthrough:
                await send(message)
                return

            buffered_bodies.append(message)
            if message.get("more_body", False):
                # Unexpected streaming response; stop buffering and forward.
                await flush_passthrough()
                return

            assert start_message is not None
            for buffered in buffered_bodies:
                body.extend(buffered.get("body", b""))
            buffered_bodies.clear()

            headers = MutableHeaders(raw=start_message["headers"])
            tag = _etag(bytes(body))
            headers["etag"] = tag
            if "cache-control" not in headers:
                headers["cache-control"] = "private, no-cache"
            _add_vary(headers)

            if if_none_match and _etag_matches(if_none_match, tag):
                if "content-length" in headers:
                    del headers["content-length"]
                await send(
                    {
                        "type": "http.response.start",
                        "status": 304,
                        "headers": headers.raw,
                    }
                )
                await send({"type": "http.response.body", "body": b"", "more_body": False})
                return

            await send(start_message)
            await send(
                {
                    "type": "http.response.body",
                    "body": bytes(body),
                    "more_body": False,
                }
            )

        await self.app(scope, receive, capture)


def install(app: Any) -> None:
    """Attach conditional-GET support (inside compression, outside routes)."""
    app.add_middleware(HttpCacheMiddleware)
