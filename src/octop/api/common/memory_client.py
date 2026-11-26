"""Per-agent ``Memory`` instance management for the dashboard router.

Owns a tiny LRU cache of ``octop_memory.core.Memory`` instances
keyed by ``agent_id``. Backend may be sqlite (default workspace file) or
postgres when ``config_json.memory.backend`` says so.
"""

from __future__ import annotations

import asyncio
import logging
import threading
from collections import OrderedDict
from pathlib import Path
from typing import Any

from octop.api.common.agent import require_agent_row
from octop.infra.agents.memory.backend import open_memory_kwargs
from octop.infra.agents.workspace.dir import host_system_dir
from octop.infra.agents.workspace.scopes import viewer_runtime_key
from octop.infra.errors import ErrorCode, OctopError

logger = logging.getLogger(__name__)

_MEMORY_NS_PREFIX = "agent_"

# Dashboard RPCs that can change atoms; the agent-maintained documents are
# refreshed in the background so a UI edit does not wait for the next turn.
_DOCUMENT_MUTATIONS = frozenset(
    {
        "create_atom",
        "replace_atom",
        "deprecate_atom",
        "promote_candidate",
        "reject_candidate",
    }
)


def memory_namespace(agent_id: str) -> str:
    """Return the memory namespace octop-memory uses for ``agent_id``."""
    return f"{_MEMORY_NS_PREFIX}{agent_id}"


def memory_db_path(workspace_dir: Path) -> Path:
    """Return the default SQLite file path within an agent workspace.

    Prefer an explicit on-disk file. When neither exists, treat a populated
    ``.octop/_builtin_skills`` tree as the new-layout signal (empty ``.octop/``
    alone is not enough for legacy agents).
    """
    nested = workspace_dir / ".octop" / "memory.sqlite"
    root = workspace_dir / "memory.sqlite"
    if nested.exists():
        return nested
    if root.exists():
        return root
    if (workspace_dir / ".octop" / "_builtin_skills").is_dir():
        return nested
    return root


def memory_db_path_for_cfg(workspace_dir: Path, cfg: dict[str, Any] | None) -> Path:
    """Return the default SQLite file path for a specific agent config."""
    return host_system_dir(workspace_dir, cfg) / "memory.sqlite"


_MAX_CACHED = 16


class _MemoryCache:
    """Thread-safe LRU of ``(agent_id) -> (memory, bridge, fingerprint)``."""

    def __init__(self, max_size: int = _MAX_CACHED) -> None:
        self._max_size = max_size
        self._lock = threading.Lock()
        self._entries: OrderedDict[str, tuple[Any, Any, str]] = OrderedDict()

    def get_or_open(
        self,
        agent_id: str,
        *,
        backend: str,
        backend_config: dict[str, Any] | None,
        fingerprint: str,
    ) -> tuple[Any, Any]:
        from octop_memory.adapters.bridge.handlers import Bridge  # noqa: PLC0415
        from octop_memory.core import Memory  # noqa: PLC0415

        with self._lock:
            cached = self._entries.get(agent_id)
            if cached is not None and cached[2] == fingerprint:
                self._entries.move_to_end(agent_id)
                return cached[0], cached[1]

            ns = memory_namespace(agent_id)
            memory = Memory(
                namespace=ns,
                backend=backend,
                backend_config=backend_config,
            )
            bridge = Bridge(memory)
            self._entries[agent_id] = (memory, bridge, fingerprint)
            while len(self._entries) > self._max_size:
                _, evicted = self._entries.popitem(last=False)
                logger.debug("memory dashboard cache evicted agent_id=%s", evicted)
            return memory, bridge

    def invalidate(self, agent_id: str | None = None) -> None:
        with self._lock:
            if agent_id is None:
                self._entries.clear()
            else:
                self._entries.pop(agent_id, None)


_CACHE = _MemoryCache()


def _memory_scope_id(agent_id: str, viewer_user_id: int | None) -> str:
    """Memory namespace/runtime id for one agent scope."""
    if viewer_user_id is None:
        return agent_id
    return viewer_runtime_key(agent_id, viewer_user_id)


def _open_memory_for_agent(
    server: Any,
    agent_id: str,
    viewer_user_id: int | None = None,
) -> tuple[Any, Any]:
    from octop.api.common.agent_workspace import resolve_agent_workspace_dir  # noqa: PLC0415

    row = server.services.agent_repo.get(agent_id)
    owner_id = getattr(row, "user_id", None) if row is not None else None
    viewer_id = viewer_user_id
    if viewer_id is not None and owner_id is not None and int(viewer_id) == int(owner_id):
        viewer_id = None
    scope_agent_id = _memory_scope_id(agent_id, viewer_id)
    workspace = resolve_agent_workspace_dir(server, agent_id, viewer_id)
    cfg: dict[str, Any] = {}
    if row is not None and row.config_json:
        import json  # noqa: PLC0415

        try:
            parsed = json.loads(row.config_json)
            if isinstance(parsed, dict):
                cfg = parsed
        except json.JSONDecodeError:
            cfg = {}

    ns, backend, backend_config = open_memory_kwargs(
        agent_id=scope_agent_id,
        cfg=cfg,
        octop_config=server.services.config,
        workspace_dir=workspace,
    )
    fingerprint = f"{ns}:{backend}:{backend_config}"
    runtime = getattr(server, "app_runtime", None)
    if runtime is not None and viewer_id is None:
        status = runtime.agent_registry.memory_slim.status(agent_id)
        if isinstance(status, dict) and status.get("operation") == "restore":
            fingerprint += f":restore:{status.get('job_id')}:{status.get('phase')}"
    if backend == "sqlite":
        db_path = Path(
            (backend_config or {}).get("db_path") or memory_db_path_for_cfg(workspace, cfg)
        )
        if not db_path.exists():
            logger.debug(
                "memory db not yet created for agent %s; opening will create empty schema",
                agent_id,
            )
    return _CACHE.get_or_open(
        scope_agent_id,
        backend=backend,
        backend_config=backend_config,
        fingerprint=fingerprint,
    )


def call_memory_rpc(
    *,
    agent_id: str,
    method: str,
    params: dict[str, Any] | None,
    user: Any,
    as_user: int | None,
    server: Any,
) -> Any:
    row = require_agent_row(agent_id, user=user, as_user=as_user, server=server)
    # Memory is private per user: ignore admin ``as_user`` impersonation here.
    if as_user is not None and int(as_user) != int(getattr(user, "id", 0)):
        raise OctopError(ErrorCode.FORBIDDEN, "memory cannot be viewed as another user")
    viewer_id = int(getattr(user, "id", 0))
    owner_id = getattr(row, "user_id", None)
    scope_viewer = None if owner_id is not None and int(owner_id) == viewer_id else viewer_id
    runtime = server.app_runtime
    coordinator = runtime.agent_registry.memory_slim if runtime is not None else None
    if coordinator is not None and scope_viewer is None:
        status = coordinator.status(agent_id)
        if isinstance(status, dict) and status.get("phase") in {
            "backing_up",
            "inspecting",
            "cleaning",
            "deduplicating",
            "compacting",
            "draining",
            "validating",
            "backing_up_current",
            "restoring",
            "restarting",
        }:
            # Avoid synchronous dashboard writes holding the event loop in a
            # SQLite busy wait while maintenance status needs to remain visible.
            raise OctopError.localized(ErrorCode.AGENT_BUSY)
    _memory, bridge = _open_memory_for_agent(server, agent_id, scope_viewer)
    if method == "promote_candidate":
        candidate = _memory.get_candidate((params or {}).get("candidate_id", ""))
        if candidate is not None and candidate.payload.get("manual_revision"):
            workspace = runtime.agent_registry.workspace_for_agent(agent_id, scope_viewer)
            if workspace is None:
                raise OctopError.localized(ErrorCode.AGENT_BUSY)
            params = {
                **(params or {}),
                "manual_documents": {
                    name: (workspace.download_bytes(name) or b"").decode("utf-8")
                    for name in ("USER.md", "MEMORY.md")
                },
            }
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": method,
        "params": params or {},
    }
    response = bridge.handle(payload)
    if "error" in response:
        err = response["error"]
        code = err.get("code")
        message = err.get("message", "memory bridge error")
        if code == -32010:  # ERR_PATH_NOT_FOUND
            raise OctopError(ErrorCode.NOT_FOUND, message)
        if code == -32602:  # ERR_INVALID_PARAMS
            raise OctopError(ErrorCode.INTERNAL_ERROR, message, status=400)
        if code == -32601:  # ERR_METHOD_NOT_FOUND
            raise OctopError(
                ErrorCode.INTERNAL_ERROR,
                f"unknown memory dashboard method: {method!r}",
            )
        raise OctopError(ErrorCode.INTERNAL_ERROR, message)
    if method in _DOCUMENT_MUTATIONS:
        _schedule_document_sync(getattr(server, "app_runtime", None), agent_id, scope_viewer)
    return response["result"]


def _schedule_document_sync(runtime: Any, agent_id: str, viewer_id: int | None) -> None:
    """Refresh USER.md / MEMORY.md after a dashboard atom mutation."""
    registry = getattr(runtime, "agent_registry", None)
    if registry is None:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    task = loop.create_task(
        registry.sync_memory_documents(agent_id, viewer_id),
        name=f"memory-documents-sync-{agent_id}",
    )

    def _done(finished: asyncio.Task[Any]) -> None:
        if finished.cancelled():
            return
        error = finished.exception()
        if error is not None:
            logger.warning("memory document sync after dashboard edit failed", exc_info=error)

    task.add_done_callback(_done)


def invalidate_cached_memory(
    agent_id: str | None = None,
    viewer_user_id: int | None = None,
) -> None:
    if agent_id is None:
        _CACHE.invalidate(None)
        return
    _CACHE.invalidate(_memory_scope_id(agent_id, viewer_user_id))


__all__ = [
    "call_memory_rpc",
    "invalidate_cached_memory",
    "memory_db_path",
    "memory_db_path_for_cfg",
    "memory_namespace",
]
