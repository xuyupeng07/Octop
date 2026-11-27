"""Per-turn company context injection middleware."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from langchain.agents.middleware import ModelRequest
from langchain_core.messages import SystemMessage
from langchain_core.runnables.config import var_child_runnable_config

from octop.infra.agents.middleware.company_context import CompanyContextMiddleware
from octop.infra.company_context.settings import set_injection_enabled
from octop.infra.company_context.store import PROMPT_MARKER, CompanyContextStore


class _Settings:
    def __init__(self) -> None:
        self.values: dict[str, str] = {}

    def get(self, key: str) -> str | None:
        return self.values.get(key)

    def set(self, key: str, value: str) -> None:
        self.values[key] = value


def _request(prompt: str = "persona") -> ModelRequest[Any]:
    return ModelRequest(
        model=object(),  # type: ignore[arg-type]
        messages=[],
        system_message=SystemMessage(content=prompt),
    )


def _run(middleware: CompanyContextMiddleware, request: ModelRequest[Any]) -> str:
    captured: dict[str, ModelRequest[Any]] = {}

    def handler(req: ModelRequest[Any]) -> str:
        captured["request"] = req
        return "ok"

    assert middleware.wrap_model_call(request, handler) == "ok"
    system = captured["request"].system_message
    return system.text if system is not None else ""


def test_injects_the_default_users_context(tmp_path: Path) -> None:
    CompanyContextStore(tmp_path, 1).write("culture", "客户第一")
    middleware = CompanyContextMiddleware(
        root=tmp_path,
        settings=_Settings(),
        default_user_id=1,
        language="zh",
    )
    prompt = _run(middleware, _request())
    assert PROMPT_MARKER in prompt
    assert "客户第一" in prompt
    assert prompt.startswith("persona")


def test_refreshes_edited_content_without_duplicating_the_block(tmp_path: Path) -> None:
    store = CompanyContextStore(tmp_path, 1)
    store.write("culture", "旧文化")
    middleware = CompanyContextMiddleware(
        root=tmp_path,
        settings=_Settings(),
        default_user_id=1,
        language="zh",
    )
    first = _run(middleware, _request())
    assert "旧文化" in first

    store.write("culture", "新文化")
    second = _run(middleware, _request(first))
    assert "新文化" in second
    assert "旧文化" not in second
    assert second.count(PROMPT_MARKER) == 1


def test_writer_turn_gets_the_dedicated_writer_prompt(tmp_path: Path) -> None:
    CompanyContextStore(tmp_path, 1).write("culture", "客户第一")
    middleware = CompanyContextMiddleware(
        root=tmp_path,
        settings=_Settings(),
        default_user_id=1,
        language="zh",
    )
    token = var_child_runnable_config.set(
        {"configurable": {"user": "1", "company_context_writer": True}}
    )
    try:
        prompt = _run(middleware, _request())
    finally:
        var_child_runnable_config.reset(token)
    assert "写作模式" in prompt
    assert "客户第一" in prompt


def test_writer_turn_keeps_working_when_injection_is_off(tmp_path: Path) -> None:
    CompanyContextStore(tmp_path, 1).write("culture", "客户第一")
    settings = _Settings()
    set_injection_enabled(settings, 1, False)
    middleware = CompanyContextMiddleware(
        root=tmp_path,
        settings=settings,
        default_user_id=1,
        language="zh",
    )
    token = var_child_runnable_config.set(
        {"configurable": {"user": "1", "company_context_writer": True}}
    )
    try:
        prompt = _run(middleware, _request())
    finally:
        var_child_runnable_config.reset(token)
    assert "写作模式" in prompt
    assert "客户第一" not in prompt


def test_disabled_user_gets_no_block(tmp_path: Path) -> None:
    CompanyContextStore(tmp_path, 1).write("culture", "客户第一")
    settings = _Settings()
    set_injection_enabled(settings, 1, False)
    middleware = CompanyContextMiddleware(
        root=tmp_path,
        settings=settings,
        default_user_id=1,
        language="zh",
    )
    assert PROMPT_MARKER not in _run(middleware, _request())


def test_acting_user_overrides_the_owner(tmp_path: Path) -> None:
    CompanyContextStore(tmp_path, 1).write("culture", "所有者的文化")
    CompanyContextStore(tmp_path, 2).write("culture", "查看者的文化")
    middleware = CompanyContextMiddleware(
        root=tmp_path,
        settings=_Settings(),
        default_user_id=1,
        language="zh",
    )
    token = var_child_runnable_config.set({"configurable": {"user": "2"}})
    try:
        prompt = _run(middleware, _request())
    finally:
        var_child_runnable_config.reset(token)
    assert "查看者的文化" in prompt
    assert "所有者的文化" not in prompt


def test_manager_flags_only_company_context_threads() -> None:
    from types import SimpleNamespace

    from octop.infra.agents.manager import AgentManager

    class _ThreadRepo:
        def __init__(self, channel_type: str) -> None:
            self.channel_type = channel_type

        def get(self, thread_id: str) -> SimpleNamespace:
            return SimpleNamespace(channel_type=self.channel_type)

    class _Manager:
        def __init__(self, channel_type: str) -> None:
            self._repos = SimpleNamespace(thread_repo=_ThreadRepo(channel_type))

    writer_request: dict[str, Any] = {"configurable": {"user": "1"}}
    AgentManager._mark_company_context_writer(_Manager("company_context"), writer_request, "thr")
    assert writer_request["configurable"]["company_context_writer"] is True

    chat_request: dict[str, Any] = {"configurable": {"user": "1"}}
    AgentManager._mark_company_context_writer(_Manager("dashboard"), chat_request, "thr")
    assert "company_context_writer" not in chat_request["configurable"]
