"""Per-user company context injection switch."""

from __future__ import annotations

from octop.infra.company_context.settings import (
    COMPANY_CONTEXT_ENABLED_KEY,
    injection_enabled,
    set_injection_enabled,
    settings_key,
)


class _FakeSettings:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def get(self, key: str) -> str | None:
        return self.values.get(key)

    def set(self, key: str, value: str) -> None:
        self.values[key] = value


def test_injection_is_enabled_by_default() -> None:
    assert injection_enabled(_FakeSettings(), 1) is True


def test_injection_switch_roundtrip_is_per_user() -> None:
    settings = _FakeSettings()
    set_injection_enabled(settings, 1, False)
    assert settings_key(1) == f"{COMPANY_CONTEXT_ENABLED_KEY}:1"
    assert settings.values[settings_key(1)] == "0"
    assert injection_enabled(settings, 1) is False
    assert injection_enabled(settings, 2) is True
    set_injection_enabled(settings, 1, True)
    assert injection_enabled(settings, 1) is True
