"""Account-level USER.md projection for shared experts.

A user's profile belongs to the **account**, not to one expert.  The canonical
file lives under ``OCTOP_HOME/users/<user_id>/USER.md``.  Each agent workspace
gets a projected copy because the harness reads ``USER.md`` from the workspace
at session start.

Projection rules:

* account file wins on session start;
* after a turn, a workspace copy changed by the agent is captured back to the
  account file, so the next expert sees the same profile;
* ``MEMORY.md`` stays per-agent (it is strong memory scoped to one expert).
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from octop_harness.backends.workspace import BackendWorkspace

PROFILE_FILE = "USER.md"

ACCOUNT_PROFILE_STUB = """# USER.md · 用户画像

<!-- 由 Agent 维护，账号级，所有专家共享；用户无需手动填写。 -->

## 基本信息

- 称呼：待确认
- 身份：
- 公司：
- 所在地：
- 行业：

## 沟通偏好

- 待确认
"""

_AGENT_TEMPLATE_MARKERS = (
    "关于我（Agent）",
    "USER.md · 用户档案",
    "行为准则",
)

_LOCK = asyncio.Lock()


def account_profile_path(users_dir: str | Path, user_id: int) -> Path:
    return Path(users_dir) / str(int(user_id)) / PROFILE_FILE


def read_account_profile(users_dir: str | Path, user_id: int) -> str | None:
    path = account_profile_path(users_dir, user_id)
    try:
        return path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return None


def write_account_profile(users_dir: str | Path, user_id: int, content: str) -> None:
    path = account_profile_path(users_dir, user_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(content, encoding="utf-8")
    tmp.replace(path)


async def read_workspace_profile(workspace: BackendWorkspace) -> str | None:
    data = await workspace.adownload_bytes(PROFILE_FILE)
    return data.decode("utf-8") if data is not None else None


async def project_account_profile(
    workspace: BackendWorkspace,
    *,
    users_dir: str | Path,
    user_id: int,
) -> str | None:
    """Copy the account profile into the workspace.

    Returns the projected content.  If the account file does not exist yet,
    the existing workspace copy is promoted to the account (one-time
    migration), then projected back unchanged.
    """
    async with _LOCK:
        account = read_account_profile(users_dir, user_id)
        workspace_profile = await read_workspace_profile(workspace)
        if account is None:
            # Do not promote an agent-centric bootstrap template into the
            # account profile; only a genuine user profile is migratable.
            if workspace_profile and not any(
                marker in workspace_profile for marker in _AGENT_TEMPLATE_MARKERS
            ):
                write_account_profile(users_dir, user_id, workspace_profile)
                return workspace_profile
            write_account_profile(users_dir, user_id, ACCOUNT_PROFILE_STUB)
            await workspace.aupload_bytes(PROFILE_FILE, ACCOUNT_PROFILE_STUB.encode("utf-8"))
            return ACCOUNT_PROFILE_STUB
        if workspace_profile != account:
            await workspace.aupload_bytes(PROFILE_FILE, account.encode("utf-8"))
        return account


async def capture_workspace_profile(
    workspace: BackendWorkspace,
    *,
    users_dir: str | Path,
    user_id: int,
) -> str | None:
    """Promote a workspace USER.md changed by the agent back to the account."""
    async with _LOCK:
        workspace_profile = await read_workspace_profile(workspace)
        if workspace_profile is None:
            return read_account_profile(users_dir, user_id)
        if read_account_profile(users_dir, user_id) != workspace_profile:
            write_account_profile(users_dir, user_id, workspace_profile)
        return workspace_profile


__all__ = [
    "PROFILE_FILE",
    "account_profile_path",
    "capture_workspace_profile",
    "project_account_profile",
    "read_account_profile",
    "read_workspace_profile",
    "write_account_profile",
]
