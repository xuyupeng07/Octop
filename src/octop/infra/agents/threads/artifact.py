"""Thread artifact path normalize, tool extraction, and API payload shaping."""

from __future__ import annotations

import json
import os
import re
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

from octop.infra.agents.workspace.visibility import (
    is_shared_definition_path,
    normalize_workspace_path,
)
from octop.infra.gateway.media.backend_files import (
    extract_workspace_rel,
    file_url_to_abs_path,
    is_host_absolute_path,
)
from octop.infra.gateway.media.tool_media import tool_name_base
from octop.infra.utils.thread_artifact import (
    ThreadArtifact,
    coerce_thread_artifact,
)

ARTIFACT_TOOL_BASES = frozenset(
    {
        "write_file",
        "edit_file",
        "send_file",
        "send_file_to_user",
        "desktop_screenshot",
        "mobile_screenshot",
    }
)

_PATH_KEYS = (
    "path",
    "file_path",
    "filepath",
    "dest",
    "target_path",
    "output_path",
)

_PATH_EXT_RE = re.compile(r"\.[A-Za-z][A-Za-z0-9._+-]{0,11}$")
_ABS_OCTOP_RE = re.compile(r"(?:/[\w.-]+)*/\.octop/agents/[^\s\"'<>]+", re.IGNORECASE)
_REL_DIR_RE = re.compile(
    r"(?:^|[\s\"'`])((?:outbound|inbound|generated)/[^\s\"'<>]+)",
    re.IGNORECASE,
)
_AGENT_HOME_PREFIX_RE = re.compile(
    r"(?:^|/)\.octop/agents/(?:\.users/[^/]+/\d+|[^/]+)/",
    re.IGNORECASE,
)

# Harness-owned workspace trees that are never user deliverables. Expert
# definition trees (``skills/``, ``shared/``, ``subagents/``, ``teachers/``,
# ``.octop/`` and the ``pinyu/`` method docs) come from
# ``visibility.is_shared_definition_path``; these are the extra system trees.
_SYSTEM_DIR_NAMES: frozenset[str] = frozenset({"agents", "sessions", "_builtin_skills"})
_SYSTEM_FILE_NAMES: frozenset[str] = frozenset(
    {
        ".bootstrapped",
        ".env",
        "MEMORY.md",
        "USER.md",
        "checkpoints.sqlite",
        "memory.sqlite",
        "memory.sqlite-shm",
        "memory.sqlite-wal",
    }
)


def _is_internal_workspace_path(rel: str) -> bool:
    """True for harness or expert-definition paths inside a workspace.

    Such paths are not user deliverables: shared-expert viewers cannot read
    them through the workspace API (the file panel would 404 on open), and
    logical system paths are stored under the ``.octop`` prefix rather than the
    workspace root, so an artifact pointing at the logical spelling cannot be
    opened by anyone.
    """
    normalized = normalize_workspace_path(rel)
    if not normalized or normalized == ".":
        return False
    parts = [part for part in normalized.split("/") if part]
    if not parts:
        return False
    if ".." in parts:
        return True
    if any(part == ".octop" for part in parts):
        return True
    if is_shared_definition_path(normalized):
        return True
    if parts[0] in _SYSTEM_DIR_NAMES:
        return True
    base = parts[-1]
    return base in _SYSTEM_FILE_NAMES or base.startswith("memory.sqlite")


def _agent_home_tail(posix: str) -> str | None:
    """Workspace-relative tail for agent-addressable paths.

    Handles the owner home ``…/.octop/agents/<id>/<tail>`` and the per-viewer
    sibling ``…/.octop/agents/.users/<id>/<uid>/<tail>``
    (``infra/agents/workspace/scopes.py``). Keeps the innermost home so a
    virtual ``root_dir`` nest still yields the workspace-relative tail.
    """
    last: re.Match[str] | None = None
    for match in _AGENT_HOME_PREFIX_RE.finditer(posix):
        last = match
    if last is None:
        return None
    tail = posix[last.end() :].strip("/")
    return tail or None


def _workspace_relative_or_none(raw: str, workspace_dir: Path) -> str | None:
    """Workspace-relative form of *raw*, or ``None`` when it lives outside."""
    if not is_host_absolute_path(raw):
        return normalize_workspace_path(raw)
    try:
        resolved = Path(raw).resolve()
        return resolved.relative_to(Path(workspace_dir).expanduser().resolve()).as_posix()
    except (OSError, ValueError):
        return None


def _stored_artifact_is_internal(path: str, workspace_dir: Path) -> bool:
    """True when a stored artifact path is harness state, not a deliverable."""
    raw = _coerce_raw_path(path)
    if not raw:
        return True
    rel = _workspace_relative_or_none(raw, workspace_dir)
    if rel is not None:
        return _is_internal_workspace_path(rel)
    # Outside the workspace: reject agent-home definition/system tails.
    tail = _agent_home_tail(raw)
    return tail is not None and _is_internal_workspace_path(tail)


def _artifact_path_allowed(posix: str) -> bool:
    if not posix or posix in {".", "/"}:
        return False
    tail = _agent_home_tail(posix)
    if tail is not None:
        relation = tail
    elif not is_host_absolute_path(posix):
        relation = posix
    else:
        relation = ""
    if relation and _is_internal_workspace_path(relation):
        return False
    if "/_builtin_skills/" in f"/{posix}/" or posix.lstrip("/").startswith("_builtin_skills"):
        return False
    base = posix.rstrip("/").split("/")[-1] or posix
    if re.fullmatch(r"[\d.]+", base):
        return False
    return bool(_PATH_EXT_RE.search(base))


def artifact_path_allowed(path: str) -> bool:
    """True when *path* looks like a user-facing workspace file artifact."""
    raw = _coerce_raw_path(path)
    return bool(raw) and _artifact_path_allowed(raw)


def _coerce_raw_path(path: str) -> str:
    raw = (path or "").strip().replace("\\", "/")
    if not raw:
        return ""
    if raw.startswith("file://"):
        return file_url_to_abs_path(raw).replace("\\", "/")
    return raw


def normalize_artifact_path(path: str, workspace_dir: Path) -> str:
    """Return a path for ``threads.artifacts``, or ``""``.

    Host-absolute paths are stored as-is. Relative paths are joined under
    ``workspace_dir`` (the agent work area — not backend ``root_dir``).
    Harness state and expert-definition paths are rejected: the file panel can
    only open user deliverables.
    """
    raw = _coerce_raw_path(path)
    if not raw or not _artifact_path_allowed(raw):
        return ""
    rel = _workspace_relative_or_none(raw, workspace_dir)
    if rel is not None and _is_internal_workspace_path(rel):
        return ""
    if is_host_absolute_path(raw):
        return raw
    rel = extract_workspace_rel(raw) or raw.lstrip("/")
    if rel.startswith("workspace/"):
        rel = rel.removeprefix("workspace/")
    if not rel:
        return ""
    rel = normalize_workspace_path(rel)
    if not rel or _is_internal_workspace_path(rel) or not _artifact_path_allowed(rel):
        return ""
    # Keep the configured workspace spelling stable. On macOS, ``/home`` is a
    # firmlink and ``Path.resolve()`` rewrites it to ``/System/Volumes/Data/home``,
    # which breaks artifact de-duplication against already-absolute entries.
    ws = workspace_dir.expanduser()
    return str((ws / rel).as_posix())


def is_artifact_tool_name(name: str | None) -> bool:
    base = tool_name_base(name or "").lower()
    return base in ARTIFACT_TOOL_BASES


def extract_artifact_paths(
    *,
    tool_name: str = "",
    args: str | Mapping[str, Any] | None = None,
    result: Any = None,
    workspace_dir: Path | None = None,
) -> list[str]:
    """Return workspace paths from a write/edit/send/screenshot tool.

    Prefer structured path keys on tool *args*. Scan the tool result text only
    when args did not yield a path (screenshots, send_file without a path key).
    """
    if not is_artifact_tool_name(tool_name):
        return []
    ws = workspace_dir.expanduser() if workspace_dir is not None else None
    from_args = _dedupe_paths(_paths_from_args(args), ws)
    if from_args:
        return from_args
    return _dedupe_paths(_paths_from_content(result), ws)


def _artifact_identity(path: str, agent_id: str, workspace_dir: Path) -> str:
    """Canonical dedupe key for one stored artifact.

    A workspace file can be stored workspace-relative, under the owner home, or
    under a per-viewer workspace (``.users/<agent>/<user>/``); all spellings
    must collapse so the API never lists one file twice.
    """
    raw = _coerce_raw_path(path)
    rel = _workspace_relative_or_none(raw, workspace_dir)
    if rel is None:
        rel = _agent_home_tail(raw)
    key = rel if rel is not None else raw
    if os.name == "nt":
        key = key.casefold()
    return f"{agent_id}\0{key}"


def artifacts_for_response(
    artifacts: Sequence[object],
    workspace_dir: Path,
    *,
    default_agent_id: str = "",
) -> list[ThreadArtifact]:
    """Normalize stored artifacts into structured refs for API / UI.

    Entries that already carry ``agent_id`` keep their path as stored.
    Legacy bare paths are joined to *workspace_dir* and stamped with
    *default_agent_id* when set.
    """
    out: list[ThreadArtifact] = []
    seen: set[str] = set()
    default_aid = (default_agent_id or "").strip()
    for raw in artifacts:
        entry = coerce_thread_artifact(raw)
        if entry is None:
            continue
        if entry.agent_id:
            path = entry.path.strip()
            aid = entry.agent_id
        else:
            path = normalize_artifact_path(entry.path, workspace_dir)
            aid = default_aid
        # Drop recorded harness state (older rows may predate the record gate).
        if not path or _stored_artifact_is_internal(path, workspace_dir):
            continue
        resolved = ThreadArtifact(path=path, agent_id=aid)
        key = _artifact_identity(resolved.path, resolved.agent_id, workspace_dir)
        if key in seen:
            continue
        seen.add(key)
        out.append(resolved)
    return out


def artifact_paths_for_response(refs: Sequence[ThreadArtifact]) -> list[str]:
    """Legacy ``artifacts`` field: unique paths in ref order."""
    out: list[str] = []
    seen: set[str] = set()
    for ref in refs:
        path = ref.path.strip()
        if not path:
            continue
        key = path.casefold() if os.name == "nt" else path
        if key in seen:
            continue
        seen.add(key)
        out.append(path)
    return out


def artifact_refs_for_response(refs: Sequence[ThreadArtifact]) -> list[dict[str, str]]:
    """Structured ``artifact_refs`` field."""
    return [ref.as_ref() for ref in refs]


def thread_artifacts_payload(
    artifacts: Sequence[object],
    workspace_dir: Path,
    *,
    default_agent_id: str = "",
) -> dict[str, Any]:
    """API payload with both legacy path strings and structured refs."""
    refs = artifacts_for_response(
        artifacts,
        workspace_dir,
        default_agent_id=default_agent_id,
    )
    return {
        "artifacts": artifact_paths_for_response(refs),
        "artifact_refs": artifact_refs_for_response(refs),
    }


def _dedupe_paths(paths: Sequence[str], workspace_dir: Path | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in paths:
        if workspace_dir is None:
            key = raw.strip().replace("\\", "/")
            if not key or key in seen:
                continue
            seen.add(key)
            out.append(key)
            continue
        resolved = normalize_artifact_path(raw, workspace_dir)
        if not resolved:
            continue
        dedupe_key = resolved.casefold() if os.name == "nt" else resolved
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        out.append(resolved)
    return out


def _pick_path_from_object(parsed: Mapping[str, Any]) -> str:
    for key in _PATH_KEYS:
        value = parsed.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _paths_from_args(raw: str | Mapping[str, Any] | None) -> list[str]:
    if raw is None:
        return []
    if isinstance(raw, Mapping):
        picked = _pick_path_from_object(raw)
        return [picked] if picked else []
    text = raw.strip()
    if not text:
        return []
    try:
        parsed = json.loads(text)
    except (ValueError, TypeError):
        parsed = None
    if isinstance(parsed, dict):
        picked = _pick_path_from_object(parsed)
        return [picked] if picked else _paths_from_text(text)
    return _paths_from_text(text)


def _paths_from_content(content: Any) -> list[str]:
    if content is None:
        return []
    if isinstance(content, str):
        stripped = content.strip()
        if stripped and stripped[0] in "{[":
            try:
                parsed = json.loads(stripped)
            except (ValueError, TypeError):
                parsed = None
            if isinstance(parsed, dict):
                return _paths_from_content(parsed)
            if isinstance(parsed, list):
                found: list[str] = []
                for item in parsed:
                    found.extend(_paths_from_content(item))
                return found
        return _paths_from_text(stripped)
    if isinstance(content, Mapping):
        found = []
        picked = _pick_path_from_object(content)
        if picked:
            found.append(picked)
        nested = content.get("source")
        if isinstance(nested, Mapping):
            url = nested.get("url")
            if isinstance(url, str) and url.strip():
                found.append(url.strip())
        return found
    if isinstance(content, list):
        found = []
        for item in content:
            found.extend(_paths_from_content(item))
        return found
    return []


def _paths_from_text(text: str) -> list[str]:
    if not text:
        return []
    abs_match = _ABS_OCTOP_RE.search(text)
    if abs_match:
        return [abs_match.group(0)]
    rel_match = _REL_DIR_RE.search(text)
    if rel_match:
        return [rel_match.group(1)]
    return []


__all__ = [
    "ARTIFACT_TOOL_BASES",
    "ThreadArtifact",
    "artifact_path_allowed",
    "artifact_paths_for_response",
    "artifact_refs_for_response",
    "artifacts_for_response",
    "extract_artifact_paths",
    "is_artifact_tool_name",
    "normalize_artifact_path",
    "thread_artifacts_payload",
]
