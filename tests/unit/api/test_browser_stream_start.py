"""Start-message URL resolution and new-tab navigation."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from octop.api.routers.browser import stream as stream_mod


def _fake_session() -> SimpleNamespace:
    return SimpleNamespace()


@pytest.mark.asyncio
async def test_explicit_start_url_wins_without_probing() -> None:
    probe = AsyncMock(return_value="about:blank")
    with patch.object(stream_mod, "harness_page_url", new=probe):
        url = await stream_mod._resolve_start_url(
            _fake_session(),
            {"type": "start", "url": "example.com", "home_url": "https://home.test"},
        )
    assert url == "https://example.com"
    probe.assert_not_awaited()


@pytest.mark.asyncio
async def test_blank_tab_rescued_to_home_url() -> None:
    with patch.object(stream_mod, "harness_page_url", new=AsyncMock(return_value="about:blank")):
        url = await stream_mod._resolve_start_url(
            _fake_session(), {"type": "start", "home_url": "https://home.test"}
        )
    assert url == "https://home.test"


@pytest.mark.asyncio
async def test_blank_tab_falls_back_to_default_home() -> None:
    with patch.object(stream_mod, "harness_page_url", new=AsyncMock(return_value="")):
        url = await stream_mod._resolve_start_url(_fake_session(), {"type": "start"})
    assert url == stream_mod._DEFAULT_HOME_URL


@pytest.mark.asyncio
async def test_live_page_is_not_hijacked_on_reattach() -> None:
    with patch.object(
        stream_mod,
        "harness_page_url",
        new=AsyncMock(return_value="https://cloud.tencent.com"),
    ):
        url = await stream_mod._resolve_start_url(
            _fake_session(), {"type": "start", "home_url": "https://home.test"}
        )
    assert url == ""


@pytest.mark.asyncio
async def test_tab_new_opens_the_requested_url() -> None:
    sess = SimpleNamespace(new_tab=AsyncMock())
    await stream_mod._handle_client_event(sess, {"type": "tab_new", "url": "www.pinyu88.com"})
    sess.new_tab.assert_awaited_once_with("https://www.pinyu88.com")


@pytest.mark.asyncio
async def test_tab_new_without_url_stays_blank() -> None:
    sess = SimpleNamespace(new_tab=AsyncMock())
    await stream_mod._handle_client_event(sess, {"type": "tab_new"})
    sess.new_tab.assert_awaited_once_with(None)
