"""tests/unit/text_assist/test_service.py"""

from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock, MagicMock

import pytest

from octop.infra.errors import ErrorCode, OctopError
from octop.infra.text_assist import ASSIST_KINDS, run_text_assist


def _models(result: str = "polished") -> Any:
    access = MagicMock()
    access.model_ref = "openai/gpt-4o-mini"
    access.ainvoke_text = AsyncMock(return_value=result)
    models = MagicMock()
    models.get.return_value = access
    return models


@pytest.mark.asyncio
async def test_chat_prompt_requires_text() -> None:
    models = _models()
    with pytest.raises(OctopError) as exc:
        await run_text_assist(models=models, kind="chat.prompt", text="  ")
    assert exc.value.code == ErrorCode.SLASH_BAD_ARGS
    models.get.assert_not_called()


@pytest.mark.asyncio
async def test_form_kind_requires_name() -> None:
    models = _models()
    with pytest.raises(OctopError) as exc:
        await run_text_assist(
            models=models,
            kind="expert.description",
            text="",
            context={},
        )
    assert exc.value.code == ErrorCode.SLASH_BAD_ARGS
    models.get.assert_not_called()


@pytest.mark.asyncio
async def test_unknown_kind_rejected() -> None:
    models = _models()
    with pytest.raises(OctopError) as exc:
        await run_text_assist(models=models, kind="nope.kind", text="x")  # type: ignore[arg-type]
    assert exc.value.code == ErrorCode.SLASH_BAD_ARGS
    models.get.assert_not_called()


@pytest.mark.asyncio
async def test_generate_from_name_uses_auto_model() -> None:
    models = _models("A concise expert description.")

    out = await run_text_assist(
        models=models,
        kind="expert.description",
        text="",
        context={"name": "产品顾问"},
        locale="zh",
    )
    assert out == "A concise expert description."
    models.get.assert_called_once_with(None)
    prompt = models.get.return_value.ainvoke_text.await_args.args[0]
    assert "产品顾问" in prompt


@pytest.mark.asyncio
async def test_explicit_model_forwarded() -> None:
    models = _models()

    out = await run_text_assist(
        models=models,
        kind="chat.prompt",
        text="help me write a plan",
        default_model="openai/gpt-4o",
    )
    assert out == "polished"
    models.get.assert_called_once_with("openai/gpt-4o")


def test_assist_kinds_cover_p0() -> None:
    assert "chat.prompt" in ASSIST_KINDS
    assert "chat.thread_title" in ASSIST_KINDS
    assert "expert.description" in ASSIST_KINDS
    assert "knowledge_base.description" in ASSIST_KINDS
    assert "connector.description" in ASSIST_KINDS
    assert "bridge.notes" in ASSIST_KINDS
    assert "user_group.description" in ASSIST_KINDS
    assert "user_role.description" in ASSIST_KINDS
    assert "skill.description" in ASSIST_KINDS
    assert "skill.label_zh" in ASSIST_KINDS
    assert "skill.body" in ASSIST_KINDS


def test_assist_prompts_defined_for_every_kind() -> None:
    """Every assist kind resolves its prompt keys in both locales."""
    from octop.i18n import tr  # noqa: PLC0415

    for kind in sorted(ASSIST_KINDS):
        names = (
            ("system", "user")
            if kind in {"chat.prompt", "chat.thread_title"}
            else ("system", "user_polish", "user_generate")
        )
        for locale in ("zh", "en"):
            for name in names:
                assert tr(f"text_assist.kinds.{kind}.{name}", locale)


def test_frontend_assist_kinds_match_backend() -> None:
    """The dashboard offers exactly the kinds this API accepts."""
    import re  # noqa: PLC0415
    from pathlib import Path  # noqa: PLC0415

    repo = Path(__file__).resolve().parents[3]
    source = (repo / "dashboard/src/api/modules/textAssist.ts").read_text(encoding="utf-8")
    union = source.split("export type TextAssistKind", 1)[1].split(";", 1)[0]
    frontend = set(re.findall(r'"([^"]+)"', union))
    assert frontend == set(ASSIST_KINDS)


@pytest.mark.asyncio
async def test_expert_greeting_uses_dedicated_prompt() -> None:
    """The opening-line kind resolves its own prompt and both fields."""
    models = _models("嗨！我是你的专属绩效教练～")

    out = await run_text_assist(
        models=models,
        kind="expert.greeting",
        text="嗨，我是绩效教练",
        context={"name": "杨振天"},
        locale="zh",
    )

    assert out == "嗨！我是你的专属绩效教练～"
    call = models.get.return_value.ainvoke_text.await_args
    assert "开场白" in call.kwargs["system"]
    assert "杨振天" in call.args[0]
    assert "嗨，我是绩效教练" in call.args[0]
