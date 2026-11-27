"""Append the acting user's company context to every model call.

Reading the files per model call (instead of baking one block into the compiled
system prompt) means an edit on the Company context page, or a write by another
expert, is visible on the very next turn without restarting the agent.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import TYPE_CHECKING, Any

from langchain.agents.middleware import AgentMiddleware, ModelRequest, ModelResponse
from langchain_core.messages import SystemMessage
from langgraph.config import get_config

from octop.infra.company_context.settings import injection_enabled
from octop.infra.company_context.store import (
    PROMPT_MARKER,
    CompanyContextStore,
    strip_company_context,
)
from octop.infra.company_context.sync import sync_company_context_workspace

if TYPE_CHECKING:
    from octop.infra.company_context.settings import SettingsKV

logger = logging.getLogger(__name__)


def _configurable() -> dict[str, Any]:
    try:
        raw = get_config().get("configurable") or {}
    except RuntimeError:
        return {}
    return raw if isinstance(raw, dict) else {}


def _configured_user_id() -> int | None:
    raw = _configurable().get("user")
    if raw is None or isinstance(raw, bool):
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


class CompanyContextMiddleware(AgentMiddleware[Any, Any]):
    """Keep the current user's ``<company_context>`` block on the system prompt."""

    def __init__(
        self,
        *,
        root: Any,
        settings: SettingsKV,
        default_user_id: int | None = None,
        language: str = "zh",
        workspace: Any | None = None,
    ) -> None:
        super().__init__()
        self._root = root
        self._settings = settings
        self._default_user_id = default_user_id
        self._language = "en" if str(language).lower().startswith("en") else "zh"
        self._workspace = workspace

    def _user_id(self) -> int | None:
        return _configured_user_id() or self._default_user_id

    def _render(self) -> str:
        user_id = self._user_id()
        if user_id is None:
            return ""
        enabled = injection_enabled(self._settings, user_id)
        writer = bool(_configurable().get("company_context_writer"))
        if not enabled and not writer:
            return ""
        return CompanyContextStore(self._root, user_id).render_prompt(
            self._language,
            writer=writer,
            include_context=enabled,
        )

    async def _sync_workspace(self) -> None:
        """Mirror the latest canonical files before the model call."""
        user_id = self._user_id()
        if self._workspace is None or user_id is None:
            return
        try:
            await sync_company_context_workspace(
                self._workspace,
                root=self._root,
                user_id=user_id,
            )
        except Exception:
            logger.warning("company context workspace sync failed", exc_info=True)

    @staticmethod
    def _apply(request: ModelRequest[Any], block: str) -> ModelRequest[Any]:
        system = request.system_message
        raw = system.text if system is not None else ""
        had_block = PROMPT_MARKER in raw
        if not block and not had_block:
            return request
        base = strip_company_context(raw).rstrip()
        text = f"{base}\n\n{block}".strip() if block else base
        if system is not None and text == system.text:
            return request
        return request.override(system_message=SystemMessage(content=text) if text else None)

    def wrap_model_call(
        self,
        request: ModelRequest[Any],
        handler: Callable[[ModelRequest[Any]], ModelResponse[Any]],
    ) -> ModelResponse[Any]:
        return handler(self._apply(request, self._render()))

    async def awrap_model_call(
        self,
        request: ModelRequest[Any],
        handler: Callable[[ModelRequest[Any]], Awaitable[ModelResponse[Any]]],
    ) -> ModelResponse[Any]:
        await self._sync_workspace()
        block = await asyncio.to_thread(self._render)
        return await handler(self._apply(request, block))


__all__ = ["CompanyContextMiddleware"]
