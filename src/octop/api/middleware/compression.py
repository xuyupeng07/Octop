"""Selective gzip compression for text responses.

Starlette's ``GZipMiddleware`` compresses every response type except
``text/event-stream``. That would also spend CPU gzipping PNG/JPEG/PDF and
already-compressed assets, so this module wraps the same responders with a
content-type allowlist.

SSE is excluded as well: the responder buffers until ``minimum_size`` and a
long-lived event stream would never flush.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from starlette.datastructures import Headers, MutableHeaders
from starlette.middleware.gzip import GZipResponder, IdentityResponder
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_COMPRESSIBLE_PREFIXES = (
    "text/",
    "application/json",
    "application/javascript",
    "application/x-javascript",
    "application/xml",
    "application/xhtml+xml",
    "application/manifest+json",
    "application/ld+json",
    "application/wasm",
    "image/svg+xml",
)

_SKIP_SUFFIXES = (
    "+zip",
    "+gzip",
)

_MINIMUM_SIZE = 1024
_COMPRESS_LEVEL = 6


def is_compressible_content_type(content_type: str) -> bool:
    """True for textual payloads worth gzipping."""
    media_type = content_type.split(";", 1)[0].strip().lower()
    if not media_type:
        return False
    if media_type.startswith("text/event-stream"):
        return False
    if any(media_type.endswith(suffix) for suffix in _SKIP_SUFFIXES):
        return False
    return any(
        media_type == prefix or media_type.startswith(prefix) for prefix in _COMPRESSIBLE_PREFIXES
    )


def _add_vary(headers: MutableHeaders) -> None:
    vary = headers.get("vary")
    if vary and "accept-encoding" in vary.lower():
        return
    headers.add_vary_header("Accept-Encoding")


class _SelectiveGZipResponder(GZipResponder):
    """GZipResponder that falls back to identity for binary content."""

    async def send_with_compression(self, message: Message) -> None:
        if message["type"] == "http.response.start":
            content_type = Headers(raw=message["headers"]).get("content-type", "")
            await super().send_with_compression(message)
            if is_compressible_content_type(content_type):
                _add_vary(MutableHeaders(raw=message["headers"]))
            else:
                # The base class only excludes text/event-stream; reuse its
                # identity branch for every non-text payload.
                self.content_type_is_excluded = True
            return
        await super().send_with_compression(message)


class _SelectiveIdentityResponder(IdentityResponder):
    """Identity responder that still advertises ``Vary: Accept-Encoding``."""

    content_encoding = "identity"

    async def send_with_compression(self, message: Message) -> None:
        if message["type"] == "http.response.start":
            content_type = Headers(raw=message["headers"]).get("content-type", "")
            if is_compressible_content_type(content_type):
                _add_vary(MutableHeaders(raw=message["headers"]))
        await super().send_with_compression(message)


class SelectiveGZipMiddleware:
    """Compress text responses; leave binaries, SSE and WebSockets alone."""

    def __init__(
        self,
        app: ASGIApp,
        minimum_size: int = _MINIMUM_SIZE,
        compresslevel: int = _COMPRESS_LEVEL,
    ) -> None:
        self.app = app
        self.minimum_size = minimum_size
        self.compresslevel = compresslevel

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        if "gzip" in headers.get("accept-encoding", ""):
            responder: Callable[..., Any] = _SelectiveGZipResponder(
                self.app,
                self.minimum_size,
                compresslevel=self.compresslevel,
            )
        else:
            responder = _SelectiveIdentityResponder(self.app, self.minimum_size)
        await responder(scope, receive, send)


def install(app: Any) -> None:
    """Attach compression to a FastAPI app (outermost middleware)."""
    app.add_middleware(SelectiveGZipMiddleware)
