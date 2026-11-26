"""Unit tests for invite code helpers and repo redeem."""

from __future__ import annotations

from pathlib import Path

import pytest

from octop.infra.db.migrate import run_migrations
from octop.infra.db.pool import SqlitePool
from octop.infra.db.repos._base import now_ts
from octop.infra.db.repos.invites import InviteRepo
from octop.infra.db.repos.users import UserRepo
from octop.infra.users.invites import (
    DEFAULT_EXPIRES_DAYS,
    generate_invite_code,
    invite_path,
)
from octop.infra.users.password import hash_password


@pytest.fixture
def db(tmp_path: Path) -> SqlitePool:
    pool = SqlitePool(tmp_path / "octop.db")
    run_migrations(pool)
    return pool


def test_generate_invite_code_shape() -> None:
    code = generate_invite_code()
    assert len(code) == 11
    assert code.isalnum()
    assert invite_path(code) == f"/invite?code={code}"


def test_invite_repo_redeem_once(db: SqlitePool) -> None:
    users = UserRepo(db)
    invites = InviteRepo(db)
    admin_id = users.create(
        username="admin",
        password_hash=hash_password("AdminPass12"),
        role="admin",
    )
    invite = invites.create(
        code="AbCdEfGhIjK",
        created_by=admin_id,
        expires_at=now_ts() + DEFAULT_EXPIRES_DAYS * 86400,
        note="n1",
    )
    assert invite.status() == "pending"

    uid, used = invites.redeem_creating_user(
        code="AbCdEfGhIjK",
        username="newbie",
        password_hash=hash_password("NewbiePass12"),
        display_name="N",
        locale="zh",
    )
    assert uid > 0
    assert used.status() == "used"
    assert users.get_by_username("newbie") is not None

    with pytest.raises(ValueError, match="used"):
        invites.redeem_creating_user(
            code="AbCdEfGhIjK",
            username="other",
            password_hash=hash_password("OtherPass12"),
            display_name=None,
            locale="en",
        )


def test_invite_repo_revoke(db: SqlitePool) -> None:
    users = UserRepo(db)
    invites = InviteRepo(db)
    admin_id = users.create(
        username="admin2",
        password_hash=hash_password("AdminPass12"),
        role="admin",
    )
    invite = invites.create(
        code="ZzYyXxWwVvU",
        created_by=admin_id,
        expires_at=now_ts() + 86400,
    )
    revoked = invites.revoke(invite.id)
    assert revoked is not None
    assert revoked.status() == "revoked"


def test_invite_repo_multi_use_quota(db: SqlitePool) -> None:
    users = UserRepo(db)
    invites = InviteRepo(db)
    admin_id = users.create(
        username="admin3",
        password_hash=hash_password("AdminPass12"),
        role="admin",
    )
    invite = invites.create(
        code="MmNnBbVvCcX",
        created_by=admin_id,
        expires_at=now_ts() + 86400,
        max_uses=3,
    )
    assert invite.max_uses == 3
    assert invite.used_count == 0
    assert invite.remaining_uses() == 3

    used = invite
    for index in range(3):
        _uid, used = invites.redeem_creating_user(
            code="MmNnBbVvCcX",
            username=f"member{index}",
            password_hash=hash_password("MemberPass12"),
            display_name=None,
            locale="en",
        )
        assert used.used_count == index + 1
        assert used.status() == ("used" if index == 2 else "pending")

    assert used.remaining_uses() == 0
    with pytest.raises(ValueError, match="used"):
        invites.redeem_creating_user(
            code="MmNnBbVvCcX",
            username="member4",
            password_hash=hash_password("MemberPass12"),
            display_name=None,
            locale="en",
        )


def test_invite_repo_unlimited_quota(db: SqlitePool) -> None:
    users = UserRepo(db)
    invites = InviteRepo(db)
    admin_id = users.create(
        username="admin4",
        password_hash=hash_password("AdminPass12"),
        role="admin",
    )
    invite = invites.create(
        code="QqWwEeRrTtY",
        created_by=admin_id,
        expires_at=now_ts() + 86400,
        max_uses=0,
    )
    assert invite.remaining_uses() is None

    for index in range(3):
        invites.redeem_creating_user(
            code="QqWwEeRrTtY",
            username=f"guest{index}",
            password_hash=hash_password("GuestPass12"),
            display_name=None,
            locale="en",
        )
    fresh = invites.get(invite.id)
    assert fresh is not None
    assert fresh.used_count == 3
    assert fresh.status() == "pending"
    assert fresh.remaining_uses() is None


def test_invite_repo_revoke_after_partial_use(db: SqlitePool) -> None:
    users = UserRepo(db)
    invites = InviteRepo(db)
    admin_id = users.create(
        username="admin5",
        password_hash=hash_password("AdminPass12"),
        role="admin",
    )
    invite = invites.create(
        code="HhJjKkLlMmN",
        created_by=admin_id,
        expires_at=now_ts() + 86400,
        max_uses=2,
    )
    _uid, used = invites.redeem_creating_user(
        code="HhJjKkLlMmN",
        username="partial",
        password_hash=hash_password("PartialPass12"),
        display_name=None,
        locale="en",
    )
    assert used.status() == "pending"

    revoked = invites.revoke(invite.id)
    assert revoked is not None
    assert revoked.status() == "revoked"
    with pytest.raises(ValueError, match="revoked"):
        invites.redeem_creating_user(
            code="HhJjKkLlMmN",
            username="late",
            password_hash=hash_password("LatePass12"),
            display_name=None,
            locale="en",
        )
