"""Host-side block for per-agent memory documents."""

from __future__ import annotations

from pathlib import Path

from octop.infra.agents.memory_runtime_policy import install_memory_read_block


def _workspace(path: Path):
    from deepagents.backends.local_shell import LocalShellBackend
    from octop_harness.backends.workspace import BackendWorkspace

    path.mkdir(parents=True, exist_ok=True)
    backend = LocalShellBackend(root_dir=str(path), virtual_mode=False)
    return BackendWorkspace(backend, path)


def test_memory_paths_drop_user_and_memory_documents(tmp_path: Path) -> None:
    install_memory_read_block()
    workspace = _workspace(tmp_path)
    paths = workspace.memory_paths(
        ("AGENTS.md", "MEMORY.md", "USER.md", "SOUL.md"),
        include_missing=True,
    )
    names = [Path(str(path)).name for path in paths]
    assert "AGENTS.md" in names
    assert "SOUL.md" in names
    assert "USER.md" not in names
    assert "MEMORY.md" not in names


def test_memory_policy_prompt_points_at_company_context() -> None:
    install_memory_read_block()
    import octop_harness.agent as harness_agent

    zh = harness_agent.render_memory_policy_prompt(language="zh", memory_enabled=False)
    en = harness_agent.render_memory_policy_prompt(language="en", memory_enabled=False)
    assert "企业上下文是唯一的记忆来源" in zh
    assert "company_context_write" in zh
    assert "memory_save" in zh
    assert "company context is the only memory source" in en
    assert "company_context_write" in en
    assert "memory_save" in en
