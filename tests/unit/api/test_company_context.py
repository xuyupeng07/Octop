"""Unit tests for the company-context HTTP adapter."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

from octop.api.routers.company_context import (
    CompanyContextPutBody,
    CompanyContextSettingsBody,
    delete_company_context,
    get_company_context,
    put_company_context,
    put_company_context_settings,
    router,
)
from octop.infra.company_context.store import CompanyContextStore


class _Settings:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def get(self, key: str) -> str | None:
        return self.values.get(key)

    def set(self, key: str, value: str) -> None:
        self.values[key] = value


def _server(tmp_path: Path, settings: _Settings) -> Any:
    return SimpleNamespace(
        paths=SimpleNamespace(root=tmp_path),
        services=SimpleNamespace(settings_repo=settings),
    )


def _user(user_id: int = 7) -> Any:
    return SimpleNamespace(id=user_id, locale="zh")


async def test_context_reads_and_writes_the_injection_switch(tmp_path: Path) -> None:
    settings = _Settings()
    server = _server(tmp_path, settings)
    user = _user()

    before = await get_company_context(server, user)
    assert before.enabled is True
    assert {item.filename for item in before.files} == {
        "company-profile.md",
        "company-strategy.md",
        "company-culture.md",
        "business-goals.md",
        "context-rules.md",
    }
    assert (
        next(item for item in before.files if item.key == "company-profile.md").label == "企业画像"
    )

    saved = await put_company_context_settings(
        CompanyContextSettingsBody(enabled=False), server, user
    )
    assert saved.enabled is False
    assert (await get_company_context(server, user)).enabled is False


async def test_context_is_scoped_to_the_current_user(tmp_path: Path) -> None:
    settings = _Settings()
    server = _server(tmp_path, settings)
    first = _user(1)
    second = _user(2)

    saved = await put_company_context(
        "profile",
        CompanyContextPutBody(content="用户一的企业"),
        server,
        first,
    )
    assert saved.key == "company-profile.md"
    assert saved.label == "企业画像"
    assert "用户一的企业" in CompanyContextStore(tmp_path, 1).read("profile").content
    other = await get_company_context(server, second)
    other_profile = next(item for item in other.files if item.key == "company-profile.md")
    assert "用户一的企业" not in other_profile.content
    assert other_profile.content.startswith("# 企业画像")


async def test_new_file_and_delete(tmp_path: Path) -> None:
    settings = _Settings()
    server = _server(tmp_path, settings)
    user = _user()

    saved = await put_company_context(
        "企业绩效",
        CompanyContextPutBody(content="# 企业绩效\n\n利润率 18%"),
        server,
        user,
    )
    assert saved.key == "企业绩效.md"
    assert saved.label == "企业绩效"
    body = await get_company_context(server, user)
    assert "企业绩效.md" in {item.filename for item in body.files}

    deleted = await delete_company_context("企业绩效", server, user)
    assert deleted.deleted is True
    remaining = {item.filename for item in (await get_company_context(server, user)).files}
    assert "企业绩效.md" not in remaining
    assert "company-profile.md" in remaining


def test_settings_route_is_declared_before_the_key_route() -> None:
    puts = [route.path for route in router.routes if "PUT" in getattr(route, "methods", set())]
    assert puts.index("/company-context/settings") < puts.index("/company-context/{key}")
