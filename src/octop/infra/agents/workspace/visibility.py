"""Workspace visibility for shared-expert viewers.

A viewer's physical workspace contains the harness-required copies of the
expert definition (SOUL/AGENTS/shared/...).  Those files must remain available
to the model but must not appear in the viewer's workspace browser or be
readable through the workspace file API.  This module owns that path policy.

Owner/admin viewers see everything.  For a shared viewer:

* visible: USER.md, MEMORY.md, output/**, inbound/**, outbound/**,
  generated/**, temp/**, user-created root files, pinyu/企业档案.md
* hidden: SOUL.md, AGENTS.md, BOOTSTRAP.md, PROACTIVE.md, README.md,
  manifest.json, shared/**, teachers/**, skills/**, subagents/**, .octop/**,
  pinyu method documents/templates/README
"""

from __future__ import annotations

from pathlib import Path, PurePosixPath

SHARED_ROOT_FILES: frozenset[str] = frozenset(
    {
        "SOUL.md",
        "AGENTS.md",
        "BOOTSTRAP.md",
        "PROACTIVE.md",
        "README.md",
        "manifest.json",
    }
)

SHARED_TOP_LEVEL_DIRS: frozenset[str] = frozenset(
    {
        "shared",
        "teachers",
        "skills",
        "subagents",
        ".octop",
    }
)

# The only file in pinyu/ that belongs to the viewer.  Everything else in
# pinyu/ is the shared method mother.
VISIBLE_PINYU_FILES: frozenset[str] = frozenset({"pinyu/企业档案.md"})


def normalize_workspace_path(path: str | Path) -> str:
    text = str(path).replace("\\", "/").strip()
    while text.startswith("./"):
        text = text[2:]
    return text.strip("/")


def workspace_relative_path(
    path: str | Path,
    *,
    workspace_dir: str | Path,
    from_workspace: bool = False,
) -> str:
    """Best-effort workspace-relative normalization for visibility checks."""
    text = str(path).replace("\\", "/").strip()
    if not text:
        return "."
    if from_workspace:
        return normalize_workspace_path(text) or "."
    try:
        resolved = Path(text)
    except (OSError, ValueError):
        return normalize_workspace_path(text) or "."
    if resolved.is_absolute():
        try:
            return resolved.resolve().relative_to(Path(workspace_dir).resolve()).as_posix()
        except (OSError, ValueError):
            # Agent-facing absolute path such as /pinyu/企业档案.md.
            return normalize_workspace_path(text) or "."
    return normalize_workspace_path(text) or "."


def is_shared_definition_path(path: str | Path) -> bool:
    """True when *path* is expert definition, not viewer-private data."""
    rel = normalize_workspace_path(path)
    if not rel or rel == ".":
        return False
    parts = PurePosixPath(rel).parts
    if not parts:
        return False
    if rel in SHARED_ROOT_FILES:
        return True
    if parts[0] in SHARED_TOP_LEVEL_DIRS:
        return True
    if parts[0] == "pinyu":
        if rel in VISIBLE_PINYU_FILES:
            return False
        # The pinyu directory itself must be listable so the viewer can see
        # its private 企业档案.md child.
        return len(parts) != 1
    return False


def row_is_visible_to_viewer(path: str | Path) -> bool:
    return not is_shared_definition_path(path)


__all__ = [
    "SHARED_ROOT_FILES",
    "SHARED_TOP_LEVEL_DIRS",
    "VISIBLE_PINYU_FILES",
    "is_shared_definition_path",
    "normalize_workspace_path",
    "row_is_visible_to_viewer",
    "workspace_relative_path",
]
