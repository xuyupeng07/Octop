"""Per-viewer workspace scopes for shared experts.

A shared expert is still one ``agents`` row owned by its creator.  Every other
user who chats with it gets a **private workspace** derived from the expert's
definition files.  The owner keeps the primary workspace untouched.

Isolation rules
---------------
* A viewer never reads or writes the owner's workspace.
* A viewer never reads or writes another viewer's workspace.
* The owner's ``USER.md`` / ``MEMORY.md`` / ``output/`` / ``inbound/`` /
  ``outbound/`` / memory / sessions are **never** copied into a viewer
  workspace.
* Only expert-definition files (prompt markdown, skills, subagents, workspace
  manifest) are seeded into a viewer workspace.  Experts can extend the
  allowlist with ``config_json.shared_workspace.include`` and carve out
  instance data with ``config_json.shared_workspace.exclude``.

The seeded files are ordinary copies: a viewer may edit them locally without
touching the owner's files or another viewer's files.  When the owner changes a
shared definition file, the next chat turn syncs it into viewer workspaces that
still contain the previously seeded version (files the viewer edited are left
alone).

This module owns paths and seeding only; runtime registration lives in
``octop.infra.agents.manager.AgentManager``.
"""

from __future__ import annotations

import ctypes
import fnmatch
import json
import logging
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from octop_harness.backends.workspace import BackendWorkspace

logger = logging.getLogger(__name__)

USER_WORKSPACES_DIRNAME = ".users"
SHARED_BASE_STATE_FILE = ".octop/shared-base.json"

# File names / directories that make up the expert definition.  Keep this list
# conservative: instance data (company archives, outputs, memory) must never
# appear here.  Experts that keep method docs in a custom directory opt in via
# ``config_json.shared_workspace.include``.
DEFAULT_SHARED_INCLUDE: tuple[str, ...] = (
    "SOUL.md",
    "AGENTS.md",
    "README.md",
    "BOOTSTRAP.md",
    "PROACTIVE.md",
    "manifest.json",
    "shared/**",
    "subagents/**",
    ".octop/agents/**",
    ".octop/manifest.json",
)

# Even if an expert adds a broad glob (for example ``pinyu/**``), these paths
# stay private.  The entries also protect against accidental ``**`` includes.
DEFAULT_SHARED_EXCLUDE: tuple[str, ...] = (
    "USER.md",
    "MEMORY.md",
    "**/USER.md",
    "**/MEMORY.md",
    "skills/**",
    ".octop/skills/**",
    "output/**",
    "inbound/**",
    "outbound/**",
    "sessions/**",
    "logs/**",
    "tmp/**",
    ".octop/sessions/**",
    ".octop/memory.sqlite",
    ".octop/memory.sqlite-*",
    ".octop/checkpoints.sqlite",
    ".octop/checkpoints.sqlite-*",
    ".octop/auth/**",
    ".octop/.bootstrapped",
    ".octop/env",
    ".octop/shared-base.json",
    ".octop/*.log",
)


@dataclass(frozen=True)
class SharedWorkspacePolicy:
    """Effective include/exclude globs for seeding a viewer workspace."""

    include: tuple[str, ...]
    exclude: tuple[str, ...]

    def selected(self, rel_path: str) -> bool:
        rel = _normalize_rel(rel_path)
        if not rel or rel == ".":
            return False
        if any(_match(rel, pattern) for pattern in self.exclude):
            return False
        return any(_match(rel, pattern) for pattern in self.include)


@dataclass(frozen=True)
class ViewerWorkspace:
    """Resolved paths for one (shared agent, viewer) workspace."""

    host_dir: Path
    harness_dir: str
    runtime_key: str
    user_id: int = 0
    owner_host_dir: Path = Path()


def shared_workspace_policy(cfg: dict[str, Any] | None) -> SharedWorkspacePolicy:
    """Build the effective seeding policy from agent ``config_json``.

    ``shared_workspace.include`` extends the safe defaults; it does not replace
    them.  ``shared_workspace.exclude`` extends the private defaults.  This
    keeps a config typo from accidentally exposing ``USER.md`` or ``output/``.
    """
    include = list(DEFAULT_SHARED_INCLUDE)
    exclude = list(DEFAULT_SHARED_EXCLUDE)
    raw = (cfg or {}).get("shared_workspace")
    if isinstance(raw, dict):
        extra_include = raw.get("include")
        if isinstance(extra_include, list):
            include.extend(str(item).strip() for item in extra_include if str(item).strip())
        extra_exclude = raw.get("exclude")
        if isinstance(extra_exclude, list):
            exclude.extend(str(item).strip() for item in extra_exclude if str(item).strip())
    return SharedWorkspacePolicy(
        include=tuple(dict.fromkeys(include)),
        exclude=tuple(dict.fromkeys(exclude)),
    )


def viewer_runtime_key(agent_id: str, user_id: int) -> str:
    """Harness registry key for one viewer's runtime.

    The public ``agent_id`` stays the only identifier in the DB, HTTP APIs and
    thread rows.  This key is internal to ``HarnessAgentManager``.
    """
    return f"{agent_id}__u{int(user_id)}"


def resolve_viewer_workspace(
    *,
    agent_id: str,
    user_id: int,
    owner_host_dir: Path,
    owner_raw_workspace: str | None,
    cfg: dict[str, Any] | None = None,
) -> ViewerWorkspace:
    """Return the sibling private workspace for *user_id*.

    Layout (sibling, never nested under the owner workspace)::

        ~/.octop/agents/.users/<agent_id>/<user_id>/

    A sibling keeps ``..`` from walking into the owner's workspace for
    backends that do not enforce a filesystem jail.
    """
    parent = Path(owner_host_dir).expanduser().parent
    host_dir = parent / USER_WORKSPACES_DIRNAME / agent_id / str(int(user_id))
    raw = str(owner_raw_workspace or "").strip()
    if raw and _raw_matches_host(raw, owner_host_dir):
        harness_dir = str(host_dir)
    elif raw and raw.startswith("/"):
        posix_parent = PurePosixPath(raw).parent
        harness_dir = str(posix_parent / USER_WORKSPACES_DIRNAME / agent_id / str(int(user_id)))
    else:
        harness_dir = str(host_dir)
    return ViewerWorkspace(
        host_dir=host_dir,
        harness_dir=harness_dir,
        runtime_key=viewer_runtime_key(agent_id, user_id),
        user_id=int(user_id),
        owner_host_dir=Path(owner_host_dir).expanduser(),
    )


async def list_shared_files(
    source: BackendWorkspace,
    policy: SharedWorkspacePolicy,
) -> list[dict[str, Any]]:
    """List the definition files a viewer workspace would receive."""
    out: list[dict[str, Any]] = []
    for rel, size, _mtime in await _walk(source):
        if policy.selected(rel):
            out.append({"path": rel, "size": size})
    return out


async def list_skill_files(workspace: BackendWorkspace) -> list[dict[str, Any]]:
    """List expert-owned skill files for the shared-definition fingerprint.

    Skills are *not* copied into viewer workspaces; this list only feeds the
    restart/refresh check so a skill edit rebuilds viewer runtimes.
    """
    out: list[dict[str, Any]] = []
    for prefix in ("skills", ".octop/skills"):
        for rel, size, mtime in await _walk(workspace, prefix):
            out.append({"path": rel, "size": size, "mtime": mtime})
    out.sort(key=lambda item: str(item["path"]))
    return out


async def provision_viewer_workspace(
    source: BackendWorkspace,
    target: BackendWorkspace,
    *,
    policy: SharedWorkspacePolicy,
    source_host_dir: Path | None = None,
    target_host_dir: Path | None = None,
) -> list[str]:
    """Seed/refresh *target* from the expert-definition files in *source*.

    Returns the workspace-relative paths written this call.  The function is
    idempotent: an unchanged source and untouched target skip the copy.  A
    target file whose size no longer matches the last seeded size is treated as
    a viewer edit and is never overwritten.
    """
    source_files = {rel: (size, mtime) for rel, size, mtime in await _walk(source)}
    selected = {rel: source_files[rel] for rel in source_files if policy.selected(rel)}
    state = await _read_state(target)
    previous: dict[str, dict[str, Any]] = {}
    if isinstance(state, dict):
        raw_files = state.get("files")
        if isinstance(raw_files, dict):
            previous = {
                str(rel): value for rel, value in raw_files.items() if isinstance(value, dict)
            }

    target_files = {rel: (size, mtime) for rel, size, mtime in await _walk(target)}
    written: list[str] = []
    next_files: dict[str, dict[str, Any]] = {}

    for rel, (source_size, source_mtime) in selected.items():
        prev = previous.get(rel)
        target_entry = target_files.get(rel)
        target_size = target_entry[0] if target_entry is not None else None
        seeded_size = prev.get("size") if isinstance(prev, dict) else None
        viewer_edited = (
            target_entry is not None
            and seeded_size is not None
            and int(target_size or 0) != int(seeded_size)
        )
        unchanged = (
            target_entry is not None
            and prev is not None
            and int(prev.get("source_size", -1)) == int(source_size)
            and str(prev.get("source_mtime", "")) == str(source_mtime)
        )
        if viewer_edited:
            next_files[rel] = {
                "source_size": int(source_size),
                "source_mtime": str(source_mtime),
                "size": int(target_size or 0),
                "skipped": "viewer_edited",
            }
            continue
        if unchanged and target_entry is not None:
            next_files[rel] = {
                "source_size": int(source_size),
                "source_mtime": str(source_mtime),
                "size": int(target_size or 0),
            }
            continue

        copied_size: int | None = None
        if source_host_dir is not None and target_host_dir is not None:
            src_path = Path(source_host_dir) / rel
            dst_path = Path(target_host_dir) / rel
            if _copy_local_file(src_path, dst_path):
                copied_size = int(dst_path.stat().st_size)
        if copied_size is None:
            data = await source.adownload_bytes(rel)
            if data is None:
                logger.warning("shared workspace: could not read %s", rel)
                continue
            parent = PurePosixPath(rel).parent
            if str(parent) not in ("", "."):
                await target.amkdir(str(parent))
            await target.aupload_bytes(rel, data)
            copied_size = len(data)
        written.append(rel)
        next_files[rel] = {
            "source_size": int(source_size),
            "source_mtime": str(source_mtime),
            "size": copied_size,
        }

    # Remove previously seeded files that are no longer part of the definition,
    # but never delete a file the viewer has edited (size mismatch).
    removed = 0
    for rel, prev in previous.items():
        if rel in selected:
            continue
        target_entry = target_files.get(rel)
        if target_entry is None:
            continue
        seeded_size = prev.get("size")
        skill_copy = (
            rel == "skills" or rel.startswith("skills/") or rel.startswith(".octop/skills/")
        )
        if (
            not skill_copy
            and seeded_size is not None
            and int(target_entry[0] or 0) != int(seeded_size)
        ):
            continue
        try:
            await target.adelete(rel)
            removed += 1
        except Exception:  # pragma: no cover - best effort cleanup
            logger.debug("shared workspace: could not remove stale %s", rel, exc_info=True)

    if target_host_dir is not None:
        root = Path(target_host_dir)
        for rel in selected:
            # Definition files are immutable for the viewer.  The owner keeps
            # the writable source; the copy is replaced on the next sync.
            _mark_read_only(root / rel)

    if state is None or written or removed:
        await _write_state(
            target,
            {
                "version": 1,
                "files": next_files,
            },
        )
    if written or removed:
        logger.info(
            "shared workspace synced: agent_workspace=%s files=%d written=%d removed=%d",
            source_host_dir or target_host_dir or "?",
            len(next_files),
            len(written),
            removed,
        )
    return written


async def _walk(workspace: BackendWorkspace, path: str = ".") -> list[tuple[str, int, str]]:
    """Recursively list files as ``(relpath, size, mtime)``."""
    out: list[tuple[str, int, str]] = []
    seen: set[str] = set()

    async def _visit(rel: str) -> None:
        result = await workspace.als(rel)
        if result is None:
            return
        for entry in result.entries or []:
            raw = str(entry.get("path") or "").replace("\\", "/").strip()
            if not raw:
                continue
            child = _normalize_rel(raw)
            if not child or child in seen:
                continue
            seen.add(child)
            if bool(entry.get("is_dir")):
                await _visit(child)
            else:
                out.append(
                    (child, int(entry.get("size") or 0), str(entry.get("modified_at") or ""))
                )

    await _visit(path)
    out.sort(key=lambda item: item[0])
    return out


async def _read_state(target: BackendWorkspace) -> dict[str, Any] | None:
    try:
        raw = await target.adownload_bytes(SHARED_BASE_STATE_FILE)
    except Exception:  # pragma: no cover - missing state is normal
        return None
    if not raw:
        return None
    try:
        value = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    return value if isinstance(value, dict) else None


async def _write_state(target: BackendWorkspace, state: dict[str, Any]) -> None:
    await target.amkdir(".octop")
    await target.awrite_text(
        SHARED_BASE_STATE_FILE,
        json.dumps(state, ensure_ascii=False, sort_keys=True),
    )


def _mark_read_only(path: Path) -> None:
    """Best-effort chmod 444; keeps agent file tools from editing defaults."""
    try:
        path.chmod(0o444)
    except OSError:  # pragma: no cover - Windows ACLs / remote
        logger.debug("shared workspace: could not mark %s read-only", path, exc_info=True)


def _copy_local_file(src: Path, dst: Path) -> bool:
    """Copy one local file, using APFS clonefile when available.

    The target is a per-viewer copy, so COW clones are safe: later writes to
    either path fork their own extents.  Returns ``False`` to let the backend
    byte-copy path handle remote/odd filesystems.
    """
    try:
        if not src.is_file():
            return False
        dst.parent.mkdir(parents=True, exist_ok=True)
        if dst.exists():
            dst.unlink()
        if sys.platform == "darwin":
            libc = ctypes.CDLL(None, use_errno=True)
            clonefile = getattr(libc, "clonefile", None)
            if clonefile is not None:
                clonefile.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_int]
                clonefile.restype = ctypes.c_int
                if clonefile(str(src).encode(), str(dst).encode(), 0) == 0:
                    return True
                # Fall through to a plain copy (cross-device, permissions, …).
        shutil.copyfile(src, dst)
        return True
    except OSError:
        return False


def _normalize_rel(raw: str) -> str:
    text = raw.replace("\\", "/").strip()
    while text.startswith("./"):
        text = text[2:]
    return text.lstrip("/")


def _match(rel: str, pattern: str) -> bool:
    pat = str(pattern or "").strip().replace("\\", "/")
    if not pat:
        return False
    pat = pat.lstrip("/").rstrip("/")
    if not pat:
        return False
    if fnmatch.fnmatchcase(rel, pat):
        return True
    # ``dir`` and ``dir/`` both cover descendants.
    return fnmatch.fnmatchcase(rel, f"{pat}/*")


def _raw_matches_host(raw: str, host_dir: Path) -> bool:
    try:
        return Path(raw).expanduser().resolve() == Path(host_dir).expanduser().resolve()
    except (OSError, ValueError):
        return False


__all__ = [
    "DEFAULT_SHARED_EXCLUDE",
    "DEFAULT_SHARED_INCLUDE",
    "SHARED_BASE_STATE_FILE",
    "SharedWorkspacePolicy",
    "USER_WORKSPACES_DIRNAME",
    "ViewerWorkspace",
    "list_shared_files",
    "list_skill_files",
    "provision_viewer_workspace",
    "resolve_viewer_workspace",
    "shared_workspace_policy",
    "viewer_runtime_key",
]
