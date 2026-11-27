"""Tests for phone normalize / validate helpers."""

from __future__ import annotations

import pytest

from octop.infra.errors import ErrorCode, OctopError
from octop.infra.users.phone import (
    normalize_phone,
    parse_optional_phone,
    parse_required_phone,
    validate_phone_format,
)


def test_normalize_phone() -> None:
    assert normalize_phone(None) is None
    assert normalize_phone("") is None
    assert normalize_phone("  ") is None
    assert normalize_phone(" 138 0013 8000 ") == "13800138000"
    assert normalize_phone("138-0013-8000") == "13800138000"
    assert normalize_phone("+86 13800138000") == "13800138000"
    assert normalize_phone("8613800138000") == "13800138000"


def test_validate_phone_format() -> None:
    validate_phone_format("13800138000")
    for bad in ("12800138000", "1380013800", "138001380000", "abcdefghijk"):
        with pytest.raises(OctopError) as exc:
            validate_phone_format(bad)
        assert exc.value.code is ErrorCode.PHONE_INVALID


def test_parse_required_phone_rejects_empty() -> None:
    with pytest.raises(OctopError) as exc:
        parse_required_phone("   ")
    assert exc.value.code is ErrorCode.PHONE_INVALID
    assert parse_required_phone("+86 138-0013-8000") == "13800138000"


def test_parse_optional_phone() -> None:
    assert parse_optional_phone(None) is None
    assert parse_optional_phone("") is None
    assert parse_optional_phone("13900139000") == "13900139000"
    with pytest.raises(OctopError) as exc:
        parse_optional_phone("123")
    assert exc.value.code is ErrorCode.PHONE_INVALID
