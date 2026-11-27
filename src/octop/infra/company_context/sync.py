"""Mirror a user's canonical company context into every agent workspace.

The canonical directory is user-scoped; each agent workspace has a
``企业上下文/`` folder with the same Markdown files.  The sync is two-way and
manifest-based:

* canonical files changed elsewhere are copied into the workspace unless the
  workspace copy itself was edited since the last sync;
* workspace edits, additions and deletions are copied back to the canonical
  directory (which the dashboard reads).

Running this before a turn creates the shared folder even when it is empty, so
every expert sees where company context belongs.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import shutil
import threading
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Any

from octop.infra.company_context.store import (
    CONTEXT_DIRNAME,
    CONTEXT_FILES,
    LEGACY_SYNC_STATE_FILENAME,
    SYNC_STATE_FILENAME,
    WORKSPACE_DIRNAME,
    company_context_dir,
    ensure_heading,
)
from octop.infra.company_context.templates import STARTER_TEMPLATES, ensure_starter_templates

if TYPE_CHECKING:
    from octop_harness.backends.workspace import BackendWorkspace

logger = logging.getLogger(__name__)

_MANIFEST_VERSION = 1
_MIGRATION_LOCK = threading.Lock()
_LOCKS: dict[tuple[int, int], asyncio.Lock] = {}


def _hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _read_canonical(root: str | Path, user_id: int) -> dict[str, bytes]:
    directory = company_context_dir(root, user_id)
    try:
        paths = [path for path in directory.iterdir() if path.is_file()]
    except FileNotFoundError:
        return {}
    out: dict[str, bytes] = {}
    for path in paths:
        if path.suffix.lower() != ".md" or path.name.startswith("."):
            continue
        try:
            out[path.name] = path.read_bytes()
        except OSError:
            logger.debug("company context: could not read %s", path, exc_info=True)
    return out


def _write_canonical(root: str | Path, user_id: int, name: str, data: bytes) -> None:
    directory = company_context_dir(root, user_id)
    directory.mkdir(parents=True, exist_ok=True)
    tmp = directory / f".{name}.tmp"
    tmp.write_bytes(data)
    tmp.replace(directory / name)


def _delete_canonical(root: str | Path, user_id: int, name: str) -> None:
    path = company_context_dir(root, user_id) / name
    try:
        path.unlink()
    except FileNotFoundError:
        return
    except OSError:
        logger.debug("company context: could not delete %s", path, exc_info=True)


def migrate_legacy_company_context(root: str | Path, user_id: int) -> None:
    """Move the pre-isolation global directory into the first user's folder."""
    canonical = company_context_dir(root, user_id)
    legacy = Path(root) / CONTEXT_DIRNAME
    with _MIGRATION_LOCK:
        if canonical.exists() or not legacy.is_dir():
            return
        canonical.mkdir(parents=True, exist_ok=True)
        for path in legacy.iterdir():
            if path.is_file() and path.suffix.lower() == ".md":
                shutil.copy2(path, canonical / path.name)
        archive = legacy.with_name(f"{CONTEXT_DIRNAME}.migrated")
        suffix = 1
        while archive.exists():
            suffix += 1
            archive = legacy.with_name(f"{CONTEXT_DIRNAME}.migrated.{suffix}")
        try:
            legacy.rename(archive)
        except OSError:
            logger.warning("company context: could not archive legacy directory", exc_info=True)


def _user_lock(user_id: int) -> asyncio.Lock:
    key = (id(asyncio.get_running_loop()), int(user_id))
    lock = _LOCKS.get(key)
    if lock is None:
        lock = asyncio.Lock()
        _LOCKS[key] = lock
    return lock


async def _load_manifest(workspace: BackendWorkspace) -> dict[str, Any]:
    rel = workspace.system_rel(SYNC_STATE_FILENAME)
    raw = await workspace.adownload_bytes(rel)
    if not raw:
        return {}
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


async def _save_manifest(workspace: BackendWorkspace, manifest: dict[str, Any]) -> None:
    rel = workspace.system_rel(SYNC_STATE_FILENAME)
    await workspace.aupload_bytes(
        rel,
        json.dumps(manifest, ensure_ascii=False, sort_keys=True).encode("utf-8"),
    )


async def _drop_legacy_manifest(workspace: BackendWorkspace) -> None:
    """Remove the old workspace-root/context-folder sync files.

    Earlier builds kept the sync manifest next to the context Markdown, where
    agents could mistake it for context data and edit it.  The manifest is now
    under the hidden system directory; delete the old copies so they cannot
    mislead an agent or mask workspace changes.
    """
    for rel in (
        LEGACY_SYNC_STATE_FILENAME,
        f"{WORKSPACE_DIRNAME}/{LEGACY_SYNC_STATE_FILENAME}",
    ):
        try:
            if await workspace.aexists(rel):
                await workspace.adelete(rel)
        except Exception:
            logger.debug("company context: could not remove legacy manifest %s", rel, exc_info=True)


async def _workspace_files(workspace: BackendWorkspace) -> dict[str, bytes]:
    try:
        result = await workspace.als(WORKSPACE_DIRNAME)
    except Exception:
        return {}
    if result is None:
        return {}
    out: dict[str, bytes] = {}
    for entry in result.entries or []:
        if bool(entry.get("is_dir")):
            continue
        raw = str(entry.get("path") or "").replace("\\", "/").strip()
        if not raw:
            continue
        parts = PurePosixPath(raw).parts
        if len(parts) < 2 or parts[-2] != WORKSPACE_DIRNAME:
            continue
        name = parts[-1]
        if not name.lower().endswith(".md") or name.startswith("."):
            continue
        data = await workspace.adownload_bytes(f"{WORKSPACE_DIRNAME}/{name}")
        if data is not None:
            out[name] = data
    return out


async def _import_workspace_root(
    workspace: BackendWorkspace,
    root: str | Path,
    user_id: int,
    canonical: dict[str, bytes],
) -> bool:
    """Adopt legacy root-level context files into the shared folder.

    Earlier builds let an agent write ``company-profile.md`` at the workspace
    root, where the dashboard never saw it.  On the first sync we move such
    files into ``企业上下文/`` (and the canonical directory) so no content is
    lost and the agent stops editing a detached copy.  A richer root file wins
    over an older template-like canonical copy; a shorter one is left alone.
    """
    imported = False
    for item in CONTEXT_FILES:
        data = await workspace.adownload_bytes(item.filename)
        if data is None or not data.strip():
            continue
        current = canonical.get(item.filename)
        template = STARTER_TEMPLATES.get(item.filename)
        template_bytes = template.encode("utf-8") if template else None
        if (
            current is not None
            and current != template_bytes
            and len(data.strip()) <= len(current.strip())
        ):
            continue
        _write_canonical(root, user_id, item.filename, data)
        canonical[item.filename] = data
        imported = True
        target = f"{WORKSPACE_DIRNAME}/{item.filename}"
        if await workspace.adownload_bytes(target) is not None:
            continue
        try:
            await workspace.amove(item.filename, target)
        except Exception:
            logger.debug("company context: could not move legacy %s", item.filename, exc_info=True)
    return imported


async def sync_company_context_workspace(
    workspace: BackendWorkspace,
    *,
    root: str | Path,
    user_id: int,
) -> None:
    """Two-way sync between one workspace folder and the canonical directory."""
    async with _user_lock(user_id):
        await asyncio.to_thread(migrate_legacy_company_context, root, user_id)
        await asyncio.to_thread(ensure_starter_templates, root, user_id)
        canonical = await asyncio.to_thread(_read_canonical, root, user_id)
        manifest = await _load_manifest(workspace)
        state_raw = manifest.get("files")
        state: dict[str, str] = state_raw if isinstance(state_raw, dict) else {}
        await workspace.amkdir(WORKSPACE_DIRNAME)
        changed = False
        if manifest.get("root_imported") is not True:
            if await _import_workspace_root(workspace, root, user_id, canonical):
                canonical = await asyncio.to_thread(_read_canonical, root, user_id)
            manifest["root_imported"] = True
            changed = True
        local = await _workspace_files(workspace)
        local_hashes = {name: _hash(data) for name, data in local.items()}

        # 1. Capture workspace edits/additions into the canonical directory.
        for name, data in local.items():
            digest = local_hashes[name]
            if state.get(name) == digest:
                continue
            try:
                normalized = ensure_heading(name, data.decode("utf-8")).encode("utf-8")
            except UnicodeDecodeError:
                normalized = data
            if normalized != data:
                await workspace.aupload_bytes(f"{WORKSPACE_DIRNAME}/{name}", normalized)
                local[name] = normalized
                local_hashes[name] = _hash(normalized)
                data = normalized
                digest = local_hashes[name]
            await asyncio.to_thread(_write_canonical, root, user_id, name, data)
            canonical[name] = data
            state[name] = digest
            changed = True

        # 2. Remove canonical files deleted from the workspace, unless another
        #    agent changed the canonical copy after our last sync.
        for name in list(state):
            if name in local:
                continue
            current = canonical.get(name)
            if current is not None and _hash(current) == state[name]:
                await asyncio.to_thread(_delete_canonical, root, user_id, name)
                canonical.pop(name, None)
            state.pop(name, None)
            changed = True

        # 3. Pull canonical changes into the workspace unless the workspace
        #    copy itself has unsynced edits.
        for name, data in canonical.items():
            digest = _hash(data)
            local_digest = local_hashes.get(name)
            if local_digest is not None and (
                state.get(name) != local_digest or digest == local_digest
            ):
                continue
            await workspace.aupload_bytes(f"{WORKSPACE_DIRNAME}/{name}", data)
            state[name] = digest
            changed = True

        # 4. Drop workspace files whose canonical copy disappeared elsewhere.
        for name in list(state):
            if name in canonical or name not in local:
                continue
            if local_hashes.get(name) == state[name]:
                try:
                    await workspace.adelete(f"{WORKSPACE_DIRNAME}/{name}")
                except Exception:
                    logger.debug("company context: could not remove %s", name, exc_info=True)
            state.pop(name, None)
            changed = True

        manifest["version"] = _MANIFEST_VERSION
        manifest["files"] = state
        if changed or not manifest:
            await _save_manifest(workspace, manifest)
        await _drop_legacy_manifest(workspace)


__all__ = [
    "migrate_legacy_company_context",
    "sync_company_context_workspace",
]
