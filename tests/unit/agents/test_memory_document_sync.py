"""Automatic projection of structured atoms into USER.md / MEMORY.md."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from octop.infra.agents.manager import AgentManager
from octop.infra.agents.memory.documents import (
    AUTO_SECTION_END,
    AUTO_SECTION_START,
    MEMORY_DOCUMENT,
    USER_DOCUMENT,
)

NOW = datetime(2026, 11, 26, 12, 0, tzinfo=UTC)


class _FakeWorkspace:
    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}

    def system_rel(self, logical: str) -> str:
        return f".octop/{logical}"

    async def adownload_bytes(self, path: str) -> bytes | None:
        return self.files.get(path)

    async def awrite_text(self, path: str, content: str, *, force: bool = True) -> None:
        del force
        self.files[path] = content.encode("utf-8")

    async def aupload_bytes(self, path: str, data: bytes) -> None:
        self.files[path] = bytes(data)


class _FakeMemory:
    def __init__(self) -> None:
        self.atoms: list[Any] = []
        self.candidates: dict[str, Any] = {}
        self.entities: dict[str, Any] = {}

    def add(
        self,
        atom_id: str,
        assertion: str,
        *,
        kind: str = "Fact",
        entity_type: str = "Fact",
        importance: str = "medium",
    ) -> None:
        candidate_id = f"cand-{atom_id}"
        entity_id = f"ent-{atom_id}"
        self.candidates[candidate_id] = SimpleNamespace(id=candidate_id, candidate_type=kind)
        self.entities[entity_id] = SimpleNamespace(id=entity_id, entity_type=entity_type)
        self.atoms.append(
            SimpleNamespace(
                id=atom_id,
                assertion=assertion,
                candidate_id=candidate_id,
                entity_id=entity_id,
                importance=importance,
                created_at=NOW,
            )
        )

    def list_atoms(self, *, include_deprecated: bool = False, limit: int = 100) -> list[Any]:
        del include_deprecated, limit
        return list(self.atoms)

    def list_candidates(self, *, limit: int = 100) -> list[Any]:
        del limit
        return list(self.candidates.values())

    def list_entities(self, *, limit: int = 100) -> list[Any]:
        del limit
        return list(self.entities.values())


def _make_scope(
    tmp_path: Path,
) -> tuple[AgentManager, _FakeWorkspace, _FakeMemory, dict[str, str]]:
    manager = object.__new__(AgentManager)
    manager._memory_document_locks = {}
    manager._memory_document_user_locks = {}
    manager._paths = SimpleNamespace(users_dir=tmp_path / "users")
    manager.get_row = lambda _agent_id: SimpleNamespace(user_id=7)  # type: ignore[method-assign]
    workspace = _FakeWorkspace()
    memory = _FakeMemory()
    account: dict[str, str] = {USER_DOCUMENT: "# USER.md\n"}
    agent = SimpleNamespace(
        _memory_runtime=SimpleNamespace(memory=memory),
        workspace=workspace,
        config=SimpleNamespace(language="zh"),
    )

    manager.get_agent = lambda *_args, **_kwargs: agent  # type: ignore[method-assign]
    manager.read_account_profile = lambda *_args, **_kwargs: account[USER_DOCUMENT]  # type: ignore[method-assign]

    async def save_account(_agent_id: str, _viewer: int | None, content: str) -> None:
        account[USER_DOCUMENT] = content
        workspace.files[USER_DOCUMENT] = content.encode("utf-8")

    async def capture(*_args: Any, **_kwargs: Any) -> None:
        return None

    manager.save_account_profile = save_account  # type: ignore[method-assign]
    manager.capture_account_profile = capture  # type: ignore[method-assign]
    return manager, workspace, memory, account


@pytest.mark.asyncio
async def test_sync_writes_auto_sections_and_preserves_manual_content(tmp_path: Path) -> None:
    manager, workspace, memory, account = _make_scope(tmp_path)
    account[USER_DOCUMENT] = "# USER.md\n\n- 手写称呼：老板\n"
    workspace.files[USER_DOCUMENT] = account[USER_DOCUMENT].encode("utf-8")
    workspace.files[MEMORY_DOCUMENT] = "# MEMORY.md\n\n手写约定\n".encode()
    memory.add("a1", "称呼我为小许", kind="Preference", entity_type="User")
    memory.add("a2", "小许在杭州工作", kind="Fact", entity_type="User")
    memory.add("a3", "采用 Augment 模式", kind="Decision", entity_type="Project")

    result = await manager.sync_memory_documents("a1", 7)

    assert result["status"] == "synced"
    user_text = workspace.files[USER_DOCUMENT].decode()
    memory_text = workspace.files[MEMORY_DOCUMENT].decode()
    assert "手写称呼：老板" in user_text
    assert "手写约定" in memory_text
    assert "称呼我为小许" in user_text
    assert "小许在杭州工作" not in user_text
    assert "小许在杭州工作" in memory_text
    assert "采用 Augment 模式" in memory_text
    assert user_text.count(AUTO_SECTION_START) == 1
    assert memory_text.count(AUTO_SECTION_START) == 1
    assert workspace.files[".octop/memory-documents.json"]


@pytest.mark.asyncio
async def test_sync_is_idempotent_and_replaces_changed_sections(tmp_path: Path) -> None:
    manager, workspace, memory, _account = _make_scope(tmp_path)
    workspace.files[MEMORY_DOCUMENT] = "# MEMORY.md\n\n手写约定\n".encode()
    memory.add("a1", "第一条事实")

    first = await manager.sync_memory_documents("a1", 7)
    second = await manager.sync_memory_documents("a1", 7)

    assert first["status"] == "synced"
    assert second["status"] == "unchanged"
    assert workspace.files[MEMORY_DOCUMENT].decode().count("第一条事实") == 1

    memory.add("a2", "第二条事实")
    third = await manager.sync_memory_documents("a1", 7)

    assert third["status"] == "synced"
    text = workspace.files[MEMORY_DOCUMENT].decode()
    assert "第一条事实" in text and "第二条事实" in text
    assert text.count(AUTO_SECTION_START) == 1
    assert text.rstrip().endswith(AUTO_SECTION_END)


@pytest.mark.asyncio
async def test_sync_removes_removed_atoms_from_auto_section(tmp_path: Path) -> None:
    manager, workspace, memory, _account = _make_scope(tmp_path)
    workspace.files[MEMORY_DOCUMENT] = b"# MEMORY.md\n"
    memory.add("a1", "会过期的事实")
    await manager.sync_memory_documents("a1", 7)
    assert "会过期的事实" in workspace.files[MEMORY_DOCUMENT].decode()

    memory.atoms.clear()
    result = await manager.sync_memory_documents("a1", 7, force=True)

    assert result["status"] == "synced"
    assert "会过期的事实" not in workspace.files[MEMORY_DOCUMENT].decode()


@pytest.mark.asyncio
async def test_account_user_document_unions_experts_and_drops_removed_contributions(
    tmp_path: Path,
) -> None:
    manager = object.__new__(AgentManager)
    manager._memory_document_locks = {}
    manager._memory_document_user_locks = {}
    manager._paths = SimpleNamespace(users_dir=tmp_path / "users")
    manager.get_row = lambda _agent_id: SimpleNamespace(user_id=7)  # type: ignore[method-assign]
    account: dict[str, str] = {USER_DOCUMENT: "# USER.md\n"}
    first_workspace = _FakeWorkspace()
    second_workspace = _FakeWorkspace()
    first_memory = _FakeMemory()
    second_memory = _FakeMemory()
    agents = {
        "expert-a": SimpleNamespace(
            _memory_runtime=SimpleNamespace(memory=first_memory),
            workspace=first_workspace,
            config=SimpleNamespace(language="zh"),
        ),
        "expert-b": SimpleNamespace(
            _memory_runtime=SimpleNamespace(memory=second_memory),
            workspace=second_workspace,
            config=SimpleNamespace(language="zh"),
        ),
    }
    manager.get_agent = lambda agent_id, _viewer=None: agents[agent_id]  # type: ignore[method-assign]
    manager.read_account_profile = lambda *_args, **_kwargs: account[USER_DOCUMENT]  # type: ignore[method-assign]

    async def save_account(_agent_id: str, _viewer: int | None, content: str) -> None:
        account[USER_DOCUMENT] = content

    async def capture(*_args: Any, **_kwargs: Any) -> None:
        return None

    manager.save_account_profile = save_account  # type: ignore[method-assign]
    manager.capture_account_profile = capture  # type: ignore[method-assign]
    first_memory.add("a1", "称呼我为小许", kind="Preference", entity_type="User")
    second_memory.add("b1", "我在杭州工作", kind="Preference", entity_type="User")

    await manager.sync_memory_documents("expert-a", 7)
    await manager.sync_memory_documents("expert-b", 7)
    assert "称呼我为小许" in account[USER_DOCUMENT]
    assert "我在杭州工作" in account[USER_DOCUMENT]

    first_memory.atoms.clear()
    await manager.sync_memory_documents("expert-a", 7, force=True)
    assert "称呼我为小许" not in account[USER_DOCUMENT]
    assert "我在杭州工作" in account[USER_DOCUMENT]
