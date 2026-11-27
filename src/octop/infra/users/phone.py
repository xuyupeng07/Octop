"""Phone-number normalization and validation for local users."""

from __future__ import annotations

import re

from octop.infra.errors import ErrorCode, OctopError

# Mainland China mobile number: 11 digits, first digit 1, second 3-9.
_PHONE_RE = re.compile(r"^1[3-9]\d{9}$")
_SEPARATORS_RE = re.compile(r"[\s\-]")


def normalize_phone(raw: str | None) -> str | None:
    """Strip separators and a ``+86`` / ``86`` prefix; empty becomes ``None``."""
    if raw is None:
        return None
    cleaned = _SEPARATORS_RE.sub("", raw.strip())
    if cleaned.startswith("+86"):
        cleaned = cleaned[3:]
    elif cleaned.startswith("86") and len(cleaned) == 13:
        cleaned = cleaned[2:]
    return cleaned or None


def validate_phone_format(phone: str) -> None:
    """Raise ``OctopError(PHONE_INVALID)`` when *phone* is not a CN mobile number."""
    if not _PHONE_RE.match(phone):
        raise OctopError(ErrorCode.PHONE_INVALID, "invalid phone number", status=400)


def parse_required_phone(raw: str | None) -> str:
    """Normalize a required phone input; empty is rejected as invalid."""
    phone = normalize_phone(raw)
    if phone is None:
        raise OctopError(ErrorCode.PHONE_INVALID, "phone number required", status=400)
    validate_phone_format(phone)
    return phone


def parse_optional_phone(raw: str | None) -> str | None:
    """Normalize optional phone input; validate non-empty values."""
    phone = normalize_phone(raw)
    if phone is None:
        return None
    validate_phone_format(phone)
    return phone
