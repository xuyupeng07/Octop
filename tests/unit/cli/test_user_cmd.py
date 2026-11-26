"""Tests for ``octop user passwd`` (offline reset + deploy-time ``--if-changed``)."""

from __future__ import annotations

from pathlib import Path

import pytest
from click.testing import CliRunner

from octop.cli.main import cli
from octop.cli.support.db import open_cli_services
from octop.infra.users.password import verify_password


@pytest.fixture
def octop_home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("OCTOP_HOME", str(tmp_path))
    return tmp_path


def _bootstrap() -> None:
    result = CliRunner().invoke(
        cli,
        ["init", "--admin-username", "alice", "--admin-password", "TestPass12", "--yes"],
    )
    assert result.exit_code == 0, result.output


def _password_state() -> tuple[str, int]:
    with open_cli_services() as services:
        row = services.user_repo.get_by_username("alice")
        assert row is not None
        return str(row.password_hash), int(row.password_version)


def test_passwd_if_changed_rotates_once(octop_home: Path) -> None:
    _bootstrap()

    first = CliRunner().invoke(
        cli, ["user", "passwd", "alice", "--password", "Rotated12", "--if-changed"]
    )
    assert first.exit_code == 0, first.output
    assert first.output.strip().endswith("ok")
    hashed, version = _password_state()
    assert verify_password("Rotated12", hashed)

    second = CliRunner().invoke(
        cli, ["user", "passwd", "alice", "--password", "Rotated12", "--if-changed"]
    )
    assert second.exit_code == 0, second.output
    assert second.output.strip().endswith("unchanged")
    hashed_again, version_again = _password_state()
    assert hashed_again == hashed
    assert version_again == version


def test_passwd_without_flag_always_writes(octop_home: Path) -> None:
    _bootstrap()
    _, version = _password_state()

    result = CliRunner().invoke(cli, ["user", "passwd", "alice", "--password", "Rotated12"])
    assert result.exit_code == 0, result.output
    assert result.output.strip().endswith("ok")
    hashed, version_after = _password_state()
    assert verify_password("Rotated12", hashed)
    assert version_after == version + 1
