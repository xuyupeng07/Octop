"""Skills that stay installed but are visible only to admins.

``pinyuai-assistant`` is a packaged supplement that describes operator-facing
CLI and server configuration. It must keep working for every agent, yet regular
users must not see it in any skill list (skills page, chat skill picker,
``/skills`` slash command). Admins still see it and may manage it.

Hiding is keyed by slug instead of a frontmatter flag because the workspace copy
is installed once and existing agents keep the manifest they were created with.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

# Keep the retired ``octop-assistant`` slug so stale workspaces that have not run
# the supplement rename migration do not leak the skill.
ADMIN_ONLY_SKILL_SLUGS: frozenset[str] = frozenset({"pinyuai-assistant", "octop-assistant"})


def is_admin_only_skill(slug: object) -> bool:
    """Return True when the skill may be shown only to admins."""
    normalized = str(slug or "").strip().lower()
    return normalized in ADMIN_ONLY_SKILL_SLUGS


def filter_admin_only_skills(
    rows: Sequence[dict[str, Any]],
    *,
    include_admin_only: bool,
) -> list[dict[str, Any]]:
    """Drop admin-only entries from a user-facing skill summary listing."""
    if include_admin_only:
        return list(rows)
    return [row for row in rows if not is_admin_only_skill(row.get("slug"))]


__all__ = [
    "ADMIN_ONLY_SKILL_SLUGS",
    "filter_admin_only_skills",
    "is_admin_only_skill",
]
