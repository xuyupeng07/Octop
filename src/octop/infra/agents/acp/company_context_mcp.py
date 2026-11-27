"""Loopback MCP for the company context tools of a managed expert.

Managed ACP runners cannot see Octop's in-process tools, so every managed turn
gets a loopback server bound to the acting user.  The token keeps the user id
(and locale) for the HTTP round-trip.
"""

from __future__ import annotations

import secrets
from dataclasses import dataclass
from typing import Any

from octop.infra.agents.acp.mcp_tools import dispatch


@dataclass(frozen=True)
class CompanyContextScope:
    user_id: int
    locale: str = "zh"


_SCOPES: dict[str, CompanyContextScope] = {}
_TOKENS: dict[tuple[int, str], str] = {}


def company_context_scope(token: str) -> CompanyContextScope | None:
    return _SCOPES.get(token)


def retain_company_context_scope(scope: CompanyContextScope) -> str:
    """Reuse one token per user and locale."""
    key = (int(scope.user_id), scope.locale)
    token = _TOKENS.get(key)
    if token is None:
        token = secrets.token_urlsafe(32)
        _TOKENS[key] = token
    _SCOPES[token] = scope
    return token


async def handle_company_context_mcp(
    body: dict[str, Any],
    *,
    root: Any,
    scope: CompanyContextScope,
) -> dict[str, Any]:
    from octop.infra.company_context.tools import build_company_context_tools

    tools = build_company_context_tools(
        root=root,
        default_user_id=scope.user_id,
        language=scope.locale,
    )
    return await dispatch(
        body,
        server_name="octop-company-context",
        tools=tools,
        config={"configurable": {"user": str(scope.user_id)}},
    )


__all__ = [
    "CompanyContextScope",
    "company_context_scope",
    "handle_company_context_mcp",
    "retain_company_context_scope",
]
