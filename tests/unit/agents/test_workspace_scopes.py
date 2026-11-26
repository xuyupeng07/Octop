"""Per-viewer workspace scopes for shared experts."""

from __future__ import annotations

import os
import stat
from pathlib import Path

import pytest

from octop.infra.agents.workspace.scopes import (
    SHARED_BASE_STATE_FILE,
    provision_viewer_workspace,
    resolve_viewer_workspace,
    shared_workspace_policy,
)

posix_only = pytest.mark.skipif(os.name != "posix", reason="POSIX permission bits")


def _workspace(tmp_path: Path):
    from deepagents.backends.local_shell import LocalShellBackend
    from octop_harness.backends.workspace import BackendWorkspace

    backend = LocalShellBackend(root_dir=str(tmp_path), virtual_mode=False)
    return BackendWorkspace(backend, tmp_path)


def _seed_source(tmp_path: Path) -> Path:
    src = tmp_path / "main"
    (src / "skills" / "demo").mkdir(parents=True)
    (src / "skills" / "demo" / "SKILL.md").write_text("skill", encoding="utf-8")
    (src / ".octop" / "skills" / "demo").mkdir(parents=True)
    (src / ".octop" / "skills" / "demo" / "SKILL.md").write_text("skill", encoding="utf-8")
    (src / "SOUL.md").write_text("soul", encoding="utf-8")
    (src / "AGENTS.md").write_text("agents", encoding="utf-8")
    (src / "USER.md").write_text("private owner profile", encoding="utf-8")
    (src / "MEMORY.md").write_text("private memory", encoding="utf-8")
    (src / "shared" / "pinyu").mkdir(parents=True)
    (src / "shared" / "pinyu" / "method.md").write_text("shared method", encoding="utf-8")
    (src / "shared" / "USER.md").write_text("private in shared?", encoding="utf-8")
    (src / "pinyu").mkdir()
    (src / "pinyu" / "method.md").write_text("method", encoding="utf-8")
    (src / "pinyu" / "企业档案.md").write_text("owner company", encoding="utf-8")
    (src / "output").mkdir()
    (src / "output" / "plan.docx").write_bytes(b"private output")
    (src / "inbound").mkdir()
    (src / "inbound" / "attachment.txt").write_text("private inbound", encoding="utf-8")
    (src / ".octop" / "sessions").mkdir(parents=True)
    (src / ".octop" / "sessions" / "2026-11-26.jsonl").write_text("{}", encoding="utf-8")
    (src / ".octop" / "memory.sqlite").write_bytes(b"sqlite")
    return src


def test_resolver_uses_sibling_user_dir(tmp_path: Path) -> None:
    owner = tmp_path / "agents" / "main"
    viewer = resolve_viewer_workspace(
        agent_id="main",
        user_id=7,
        owner_host_dir=owner,
        owner_raw_workspace=str(owner),
    )
    assert viewer.host_dir == tmp_path / "agents" / ".users" / "main" / "7"
    assert viewer.harness_dir == str(viewer.host_dir)
    assert viewer.runtime_key == "main__u7"


def test_resolver_keeps_scoped_agent_facing_path(tmp_path: Path) -> None:
    viewer = resolve_viewer_workspace(
        agent_id="main",
        user_id=3,
        owner_host_dir=tmp_path / "jail" / ".octop" / "workspaces" / "main",
        owner_raw_workspace="/.octop/workspaces/main",
        cfg={"backend": {"type": "local_shell", "root_dir": str(tmp_path / "jail")}},
    )
    assert viewer.harness_dir == "/.octop/workspaces/.users/main/3"


def test_policy_is_safe_by_default() -> None:
    policy = shared_workspace_policy({})
    assert policy.selected("SOUL.md")
    assert not policy.selected("skills/demo/SKILL.md")
    assert not policy.selected(".octop/skills/demo/SKILL.md")
    assert policy.selected("shared/pinyu/杨老师方法论总纲.md")
    assert not policy.selected("shared/USER.md")
    assert not policy.selected("shared/MEMORY.md")
    assert not policy.selected("USER.md")
    assert not policy.selected("MEMORY.md")
    assert not policy.selected("output/plan.docx")
    assert not policy.selected("inbound/attachment.txt")
    assert not policy.selected("pinyu/企业档案.md")
    assert not policy.selected(".octop/memory.sqlite")
    assert not policy.selected(".octop/sessions/2026-11-26.jsonl")


def test_policy_can_extend_without_losing_private_defaults() -> None:
    policy = shared_workspace_policy(
        {"shared_workspace": {"include": ["pinyu/**"], "exclude": ["pinyu/企业档案.md"]}}
    )
    assert policy.selected("pinyu/method.md")
    assert not policy.selected("pinyu/企业档案.md")
    assert not policy.selected("USER.md")


@pytest.mark.asyncio
async def test_provision_copies_definition_only(tmp_path: Path) -> None:
    src = _seed_source(tmp_path)
    target = tmp_path / "agents" / ".users" / "main" / "2"
    source_ws = _workspace(src)
    target_ws = _workspace(target)

    written = await provision_viewer_workspace(
        source_ws,
        target_ws,
        policy=shared_workspace_policy({}),
        source_host_dir=src,
        target_host_dir=target,
    )

    assert "SOUL.md" in written
    assert "shared/pinyu/method.md" in written
    assert (target / "SOUL.md").read_text(encoding="utf-8") == "soul"
    assert not (target / "skills").exists()
    assert not (target / ".octop" / "skills").exists()
    assert (target / "shared" / "pinyu" / "method.md").read_text(encoding="utf-8") == (
        "shared method"
    )
    assert not (target / "shared" / "USER.md").exists()
    assert not (target / "USER.md").exists()
    assert not (target / "MEMORY.md").exists()
    assert not (target / "output").exists()
    assert not (target / "inbound").exists()
    assert not (target / "pinyu").exists()
    assert not (target / ".octop" / "memory.sqlite").exists()
    assert not (target / ".octop" / "sessions").exists()
    assert (target / SHARED_BASE_STATE_FILE).is_file()

    # Second call with unchanged source is a no-op.
    written_again = await provision_viewer_workspace(
        source_ws, target_ws, policy=shared_workspace_policy({})
    )
    assert written_again == []


@pytest.mark.asyncio
async def test_provision_preserves_viewer_edits_and_syncs_untouched(tmp_path: Path) -> None:
    src = _seed_source(tmp_path)
    target = tmp_path / "agents" / ".users" / "main" / "2"
    source_ws = _workspace(src)
    target_ws = _workspace(target)
    await provision_viewer_workspace(source_ws, target_ws, policy=shared_workspace_policy({}))

    (target / "SOUL.md").write_text("viewer customized soul", encoding="utf-8")
    (src / "SOUL.md").write_text("owner updated soul", encoding="utf-8")
    (src / "AGENTS.md").write_text("owner updated agents", encoding="utf-8")

    await provision_viewer_workspace(source_ws, target_ws, policy=shared_workspace_policy({}))

    assert (target / "SOUL.md").read_text(encoding="utf-8") == "viewer customized soul"
    assert (target / "AGENTS.md").read_text(encoding="utf-8") == "owner updated agents"


@pytest.mark.asyncio
async def test_provision_removes_stale_seeded_files(tmp_path: Path) -> None:
    src = _seed_source(tmp_path)
    target = tmp_path / "agents" / ".users" / "main" / "2"
    source_ws = _workspace(src)
    target_ws = _workspace(target)
    await provision_viewer_workspace(source_ws, target_ws, policy=shared_workspace_policy({}))
    assert (target / "shared" / "pinyu" / "method.md").read_text(encoding="utf-8") == (
        "shared method"
    )
    assert not (target / "shared" / "USER.md").exists()
    assert not (target / "skills").exists()

    (src / "shared" / "pinyu" / "method.md").unlink()
    await provision_viewer_workspace(source_ws, target_ws, policy=shared_workspace_policy({}))

    assert not (target / "shared" / "pinyu" / "method.md").exists()


@posix_only
@pytest.mark.asyncio
async def test_definition_files_are_read_only_for_viewer(tmp_path: Path) -> None:
    src = _seed_source(tmp_path)
    target = tmp_path / "agents" / ".users" / "main" / "2"
    source_ws = _workspace(src)
    target_ws = _workspace(target)
    await provision_viewer_workspace(
        source_ws,
        target_ws,
        policy=shared_workspace_policy({}),
        source_host_dir=src,
        target_host_dir=target,
    )

    soul = target / "SOUL.md"
    assert stat.S_IMODE(soul.stat().st_mode) == 0o444
    with pytest.raises(PermissionError):
        soul.write_text("viewer edit", encoding="utf-8")

    # Private files are not definition files and stay writable.
    private = target / "output" / "plan.md"
    private.parent.mkdir(parents=True, exist_ok=True)
    private.write_text("private", encoding="utf-8")
    assert private.read_text(encoding="utf-8") == "private"
