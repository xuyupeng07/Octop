"""Per-viewer proactive care configuration overlays."""

from __future__ import annotations

import json
from typing import Any

from octop.infra.db.repos.proactive_care_config import ProactiveCareConfig, ProactiveCareConfigRepo
from octop.infra.db.repos.settings import SettingsRepo

_PREFIX = "proactive_scope:"


def proactive_scope_key(agent_id: str, user_id: int) -> str:
    return f"{_PREFIX}{agent_id}:{int(user_id)}"


def load_scope_config(
    owner_repo: ProactiveCareConfigRepo,
    agent_id: str,
    user_id: int,
    *,
    settings_repo: SettingsRepo | None = None,
) -> ProactiveCareConfig:
    """Return the viewer's config, inheriting owner defaults for unset fields."""
    base = owner_repo.get(agent_id)
    if settings_repo is None:
        return base
    raw = settings_repo.get(proactive_scope_key(agent_id, user_id))
    if not raw:
        return base
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return base
    if not isinstance(value, dict):
        return base
    return ProactiveCareConfig(
        agent_id=agent_id,
        enabled=bool(value.get("enabled", base.enabled)),
        active_hours_start=str(value.get("active_hours_start", base.active_hours_start)),
        active_hours_end=str(value.get("active_hours_end", base.active_hours_end)),
        min_interval_hours=int(value.get("min_interval_hours", base.min_interval_hours)),
        max_interval_hours=int(value.get("max_interval_hours", base.max_interval_hours)),
    )


def save_scope_config(
    settings_repo: SettingsRepo,
    agent_id: str,
    user_id: int,
    config: dict[str, Any],
) -> None:
    settings_repo.set(
        proactive_scope_key(agent_id, user_id),
        json.dumps(config, ensure_ascii=False, sort_keys=True),
    )


__all__ = [
    "load_scope_config",
    "proactive_scope_key",
    "save_scope_config",
]
