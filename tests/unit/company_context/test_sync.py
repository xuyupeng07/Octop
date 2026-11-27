"""Workspace mirror sync for the per-user company context."""

from __future__ import annotations

from pathlib import Path

import pytest

from octop.infra.company_context.store import (
    WORKSPACE_DIRNAME,
    CompanyContextStore,
    company_context_dir,
)
from octop.infra.company_context.sync import (
    migrate_legacy_company_context,
    sync_company_context_workspace,
)


def _workspace(path: Path):
    from deepagents.backends.local_shell import LocalShellBackend
    from octop_harness.backends.workspace import BackendWorkspace

    path.mkdir(parents=True, exist_ok=True)
    backend = LocalShellBackend(root_dir=str(path), virtual_mode=False)
    return BackendWorkspace(backend, path)


@pytest.mark.asyncio
async def test_sync_mirrors_canonical_and_captures_workspace_edits(tmp_path: Path) -> None:
    workspace_root = tmp_path / "workspace"
    workspace = _workspace(workspace_root)
    store = CompanyContextStore(tmp_path, 1)
    store.write("profile", "# 企业画像\n\n旧事实")

    await sync_company_context_workspace(workspace, root=tmp_path, user_id=1)
    mirrored = workspace_root / WORKSPACE_DIRNAME / "company-profile.md"
    assert mirrored.read_text(encoding="utf-8").startswith("# 企业画像")
    assert "旧事实" in mirrored.read_text(encoding="utf-8")

    # The agent edits the folder and adds a new context type.
    await workspace.aupload_bytes(
        f"{WORKSPACE_DIRNAME}/company-profile.md",
        "# 企业画像\n\n新事实".encode(),
    )
    await workspace.aupload_bytes(
        f"{WORKSPACE_DIRNAME}/企业绩效.md",
        "# 企业绩效\n\n利润率 18%".encode(),
    )
    await sync_company_context_workspace(workspace, root=tmp_path, user_id=1)

    files = {item.filename: item.content for item in store.read_all()}
    assert "新事实" in files["company-profile.md"]
    assert files["企业绩效.md"] == "# 企业绩效\n\n利润率 18%"

    # Deleting in the workspace deletes the canonical tab too.
    await workspace.adelete(f"{WORKSPACE_DIRNAME}/企业绩效.md")
    await sync_company_context_workspace(workspace, root=tmp_path, user_id=1)
    assert store.read("企业绩效").content == ""


@pytest.mark.asyncio
async def test_legacy_root_manifest_does_not_hide_new_workspace_files(tmp_path: Path) -> None:
    """An agent-edited root manifest must not suppress the capture.

    Earlier builds kept ``company-context-sync.json`` at the workspace root,
    where an agent could add hashes for files that were never copied to the
    canonical directory.  The new manifest path ignores that state, captures
    the files, and removes the misleading legacy file.
    """
    import hashlib
    import json

    workspace_root = tmp_path / "workspace"
    workspace = _workspace(workspace_root)
    await workspace.aupload_bytes(
        f"{WORKSPACE_DIRNAME}/企业绩效.md",
        "# 企业绩效\n\n利润率 18%".encode(),
    )
    data = (workspace_root / WORKSPACE_DIRNAME / "企业绩效.md").read_bytes()
    legacy = {
        "version": 1,
        "root_imported": True,
        "files": {"企业绩效.md": hashlib.sha256(data).hexdigest()},
    }
    (workspace_root / "company-context-sync.json").write_text(
        json.dumps(legacy, ensure_ascii=False),
        encoding="utf-8",
    )

    await sync_company_context_workspace(workspace, root=tmp_path, user_id=1)

    store = CompanyContextStore(tmp_path, 1)
    assert "利润率 18%" in store.read("企业绩效").content
    assert (workspace_root / ".octop" / "company-context-sync.json").is_file()
    assert not (workspace_root / "company-context-sync.json").exists()


@pytest.mark.asyncio
async def test_sync_creates_the_empty_shared_folder(tmp_path: Path) -> None:
    workspace_root = tmp_path / "workspace"
    workspace = _workspace(workspace_root)
    await sync_company_context_workspace(workspace, root=tmp_path, user_id=1)
    assert (workspace_root / WORKSPACE_DIRNAME).is_dir()


@pytest.mark.asyncio
async def test_legacy_root_file_is_adopted_once(tmp_path: Path) -> None:
    workspace_root = tmp_path / "workspace"
    workspace = _workspace(workspace_root)
    await workspace.aupload_bytes("company-profile.md", "# 企业画像\n\n历史内容".encode())

    await sync_company_context_workspace(workspace, root=tmp_path, user_id=1)
    store = CompanyContextStore(tmp_path, 1)
    assert "历史内容" in store.read("profile").content

    # An unrelated later root file is not adopted again.
    await workspace.aupload_bytes("company-profile.md", "# 企业画像\n\n根目录改动".encode())
    await sync_company_context_workspace(workspace, root=tmp_path, user_id=1)
    assert "根目录改动" not in store.read("profile").content


@pytest.mark.asyncio
async def test_rich_root_file_wins_over_a_legacy_template(tmp_path: Path) -> None:
    legacy = tmp_path / "company-context"
    legacy.mkdir()
    (legacy / "company-profile.md").write_text("# 企业画像\n\n- 企业名称：\n", encoding="utf-8")
    workspace_root = tmp_path / "workspace"
    workspace = _workspace(workspace_root)
    await workspace.aupload_bytes(
        "company-profile.md",
        "# 企业画像\n\n- 企业名称：杭州环际云计算有限公司\n".encode(),
    )

    await sync_company_context_workspace(workspace, root=tmp_path, user_id=4)

    store = CompanyContextStore(tmp_path, 4)
    assert "杭州环际云计算有限公司" in store.read("profile").content
    assert (workspace_root / WORKSPACE_DIRNAME / "company-profile.md").is_file()
    assert not (workspace_root / "company-profile.md").exists()


def test_legacy_global_directory_moves_to_the_first_user(tmp_path: Path) -> None:
    legacy = tmp_path / "company-context"
    legacy.mkdir()
    (legacy / "company-profile.md").write_text("# 企业画像\n\n历史", encoding="utf-8")

    migrate_legacy_company_context(tmp_path, 1)
    assert CompanyContextStore(tmp_path, 1).read("profile").content.startswith("# 企业画像")
    assert not legacy.exists()
    assert (tmp_path / "company-context.migrated").is_dir()
    assert company_context_dir(tmp_path, 1).is_dir()
