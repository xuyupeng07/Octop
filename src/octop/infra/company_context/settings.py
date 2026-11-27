"""Per-user switch for injecting the company context into prompts.

The context files stay on disk either way; this flag only decides whether the
rendered ``<company_context>`` block reaches that user's prompts.  It is stored
in the control-plane ``settings`` KV table, one key per user, and defaults to
on so a fresh account is injected without extra setup.
"""

from __future__ import annotations

from typing import Protocol

COMPANY_CONTEXT_ENABLED_KEY = "company_context_enabled"


class SettingsKV(Protocol):
    """Minimal slice of :class:`~octop.infra.db.repos.settings.SettingsRepo`."""

    def get(self, key: str) -> str | None: ...

    def set(self, key: str, value: str) -> None: ...


def settings_key(user_id: int) -> str:
    return f"{COMPANY_CONTEXT_ENABLED_KEY}:{int(user_id)}"


def injection_enabled(settings: SettingsKV, user_id: int) -> bool:
    """Context is injected unless that user explicitly turned it off."""
    return (settings.get(settings_key(user_id)) or "1").strip() != "0"


def set_injection_enabled(settings: SettingsKV, user_id: int, enabled: bool) -> None:
    """Persist one user's injection switch."""
    settings.set(settings_key(user_id), "1" if enabled else "0")


__all__ = [
    "COMPANY_CONTEXT_ENABLED_KEY",
    "SettingsKV",
    "injection_enabled",
    "set_injection_enabled",
    "settings_key",
]
