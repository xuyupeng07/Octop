"""Per-viewer memory settings overlays for shared experts.

The owner keeps settings in ``agents.config_json.memory`` and the agent-level
``proactive_care_config`` row.  A viewer gets a private overlay in the control
plane KV store:

    memory_scope:<agent_id>:<user_id> -> {"memory": {...}}

This module only reads/writes the overlay; applying it to a harness config is
done by ``AgentManager._build_harness_config``.
"""

from __future__ import annotations

import json
from typing import Any

from octop.infra.db.repos.settings import SettingsRepo

_MEMORY_PREFIX = "memory_scope:"


def memory_scope_key(agent_id: str, user_id: int) -> str:
    return f"{_MEMORY_PREFIX}{agent_id}:{int(user_id)}"


def load_memory_scope(settings_repo: SettingsRepo, agent_id: str, user_id: int) -> dict[str, Any]:
    raw = settings_repo.get(memory_scope_key(agent_id, user_id))
    if not raw:
        return {}
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def save_memory_scope(
    settings_repo: SettingsRepo,
    agent_id: str,
    user_id: int,
    memory: dict[str, Any],
) -> None:
    payload = {"memory": dict(memory)}
    settings_repo.set(
        memory_scope_key(agent_id, user_id),
        json.dumps(payload, ensure_ascii=False, sort_keys=True),
    )


def merge_memory_scope(owner_cfg: dict[str, Any], scope: dict[str, Any]) -> dict[str, Any]:
    """Return a config copy with the viewer's memory overlay applied."""
    out = dict(owner_cfg)
    owner_memory = owner_cfg.get("memory")
    base = dict(owner_memory) if isinstance(owner_memory, dict) else {}
    overlay = scope.get("memory")
    if isinstance(overlay, dict):
        base.update(overlay)
    out["memory"] = base
    return out


__all__ = [
    "load_memory_scope",
    "memory_scope_key",
    "merge_memory_scope",
    "save_memory_scope",
]
