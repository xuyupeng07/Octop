"""Viewer workspace visibility policy for shared experts."""

from __future__ import annotations

from octop.infra.agents.workspace.visibility import (
    is_shared_definition_path,
    workspace_relative_path,
)


def test_shared_definition_paths_are_hidden() -> None:
    for path in (
        "SOUL.md",
        "AGENTS.md",
        "BOOTSTRAP.md",
        "PROACTIVE.md",
        "README.md",
        "manifest.json",
        "shared/README.md",
        "shared/pinyu/杨老师方法论总纲.md",
        "teachers/左宾.md",
        "skills/demo/SKILL.md",
        "subagents/demo.md",
        ".octop/shared-base.json",
        "pinyu/README.md",
        "pinyu/指标口径词典.md",
        "pinyu/企业档案模板.md",
    ):
        assert is_shared_definition_path(path), path


def test_private_viewer_paths_are_visible() -> None:
    for path in (
        "USER.md",
        "MEMORY.md",
        "output/plan.md",
        "inbound/file.txt",
        "outbound/file.png",
        "generated/自我介绍.md",
        "temp/work.md",
        "pinyu/企业档案.md",
        "notes.md",
    ):
        assert not is_shared_definition_path(path), path


def test_pinyu_directory_is_listable() -> None:
    assert not is_shared_definition_path("pinyu")
    assert is_shared_definition_path("pinyu/分身主控提示词.md")


def test_relative_path_normalization(tmp_path) -> None:
    workspace = tmp_path / "agent"
    workspace.mkdir()
    assert workspace_relative_path("SOUL.md", workspace_dir=workspace) == "SOUL.md"
    assert (
        workspace_relative_path(str(workspace / "output" / "plan.md"), workspace_dir=workspace)
        == "output/plan.md"
    )
    assert workspace_relative_path("/generated/x.md", workspace_dir=workspace) == "generated/x.md"
