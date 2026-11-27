"""Account-level USER.md projection."""

from __future__ import annotations

from pathlib import Path

import pytest

from octop.infra.agents.workspace.account_profile import (
    account_profile_path,
    capture_workspace_profile,
    project_account_profile,
    read_account_profile,
)


def _workspace(path: Path):
    from deepagents.backends.local_shell import LocalShellBackend
    from octop_harness.backends.workspace import BackendWorkspace

    path.mkdir(parents=True, exist_ok=True)
    backend = LocalShellBackend(root_dir=str(path), virtual_mode=False)
    return BackendWorkspace(backend, path)


@pytest.mark.asyncio
async def test_workspace_profile_migrates_and_projects(tmp_path: Path) -> None:
    users = tmp_path / "users"
    first = _workspace(tmp_path / "agent-a")
    second = _workspace(tmp_path / "agent-b")
    await first.awrite_text("USER.md", "姓名：小王", force=True)

    projected = await project_account_profile(first, users_dir=users, user_id=7)
    assert projected == "姓名：小王"
    assert account_profile_path(users, 7).read_text(encoding="utf-8") == "姓名：小王"

    projected = await project_account_profile(second, users_dir=users, user_id=7)
    assert projected == "姓名：小王"
    assert (await second.adownload_bytes("USER.md")) == "姓名：小王".encode()

    await second.awrite_text("USER.md", "姓名：小李", force=True)
    await capture_workspace_profile(second, users_dir=users, user_id=7)
    assert read_account_profile(users, 7) == "姓名：小李"

    projected = await project_account_profile(first, users_dir=users, user_id=7)
    assert projected == "姓名：小李"
    assert (await first.adownload_bytes("USER.md")) == "姓名：小李".encode()


@pytest.mark.asyncio
async def test_account_profile_wins_on_projection(tmp_path: Path) -> None:
    users = tmp_path / "users"
    workspace = _workspace(tmp_path / "agent")
    account = account_profile_path(users, 3)
    account.parent.mkdir(parents=True)
    account.write_text("account", encoding="utf-8")
    await workspace.awrite_text("USER.md", "stale workspace", force=True)

    projected = await project_account_profile(workspace, users_dir=users, user_id=3)
    assert projected == "account"
    assert (await workspace.adownload_bytes("USER.md")) == b"account"


@pytest.mark.asyncio
async def test_thread_memory_refresh_excludes_personal_memory_documents(tmp_path: Path) -> None:
    from types import SimpleNamespace

    from octop.infra.agents.manager import AgentManager

    workspace = _workspace(tmp_path / "agent")
    await workspace.awrite_text("AGENTS.md", "agent rules", force=True)
    await workspace.awrite_text("SOUL.md", "persona", force=True)
    await workspace.awrite_text("USER.md", "new profile", force=True)
    await workspace.awrite_text("MEMORY.md", "old memory", force=True)
    updates: list[dict[str, object]] = []

    async def update_state(_config, values):
        updates.append(values)

    agent = SimpleNamespace(
        workspace=workspace,
        graph=SimpleNamespace(aupdate_state=update_state),
    )
    manager = object.__new__(AgentManager)
    manager._harness_manager = SimpleNamespace(get_agent=lambda _key: SimpleNamespace(agent=agent))

    await AgentManager._refresh_thread_memory(manager, "a1", "t1")
    assert updates
    contents = updates[0]["memory_contents"]
    assert "agent rules" in contents.values()
    assert "persona" in contents.values()
    assert "new profile" not in contents.values()
    assert "old memory" not in contents.values()
