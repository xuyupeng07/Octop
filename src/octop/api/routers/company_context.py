"""Per-user company context — the memory source for that user's experts/agents."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from octop.api.common.agent import require_agent_row
from octop.api.deps import current_user, get_server, require_permission
from octop.infra.company_context.settings import (
    injection_enabled,
    set_injection_enabled,
)
from octop.infra.company_context.store import (
    CompanyContextFile,
    CompanyContextStore,
)
from octop.infra.company_context.templates import ensure_starter_templates
from octop.infra.server import OctopServer
from octop.infra.users.identity import User

router = APIRouter(
    prefix="/company-context",
    tags=["company-context"],
    dependencies=[Depends(require_permission("experts"))],
)


class CompanyContextFileModel(BaseModel):
    key: str = Field(description="File key (Markdown filename, e.g. company-profile.md).")
    filename: str = Field(
        description="Markdown filename under {OCTOP_HOME}/users/<user_id>/company-context/."
    )
    label: str = Field(description="Tab label derived from the Markdown heading or filename.")
    content: str = Field(description="Current Markdown content; empty when the file is absent.")
    updated_at: str | None = Field(
        default=None,
        description="Last write time in UTC ISO-8601, or null when the file is absent.",
    )
    is_tab: bool = Field(
        default=False,
        description="Whether the file has the level-1 heading used for context tabs.",
    )


class CompanyContextResponse(BaseModel):
    files: list[CompanyContextFileModel]
    keys: list[str] = Field(description="Available context file keys in display order.")
    enabled: bool = Field(
        description=(
            "Whether this user's context is injected into their experts and agents. "
            "The files are kept when this is false."
        )
    )


class CompanyContextPutBody(BaseModel):
    content: str = Field(description="Full Markdown content to persist for this key.")


class CompanyContextSettingsBody(BaseModel):
    enabled: bool = Field(description="New injection switch for the current user.")


class CompanyContextSettingsResponse(BaseModel):
    enabled: bool = Field(description="Current injection switch for the current user.")


class CompanyContextDeleteResponse(BaseModel):
    deleted: bool = Field(description="Whether a file was removed.")


class CompanyContextSyncBody(BaseModel):
    agent_id: str = Field(
        description="Agent whose workspace `企业上下文/` folder should be captured."
    )


class CompanyContextSyncResponse(BaseModel):
    synced: bool = Field(description="Whether the agent workspace was captured.")
    agent_id: str = Field(description="Agent that was asked to sync.")


def _store(server: OctopServer, user: User) -> CompanyContextStore:
    return CompanyContextStore(server.paths.root, user.id)


def _model(item: CompanyContextFile, language: str) -> CompanyContextFileModel:
    return CompanyContextFileModel(
        key=item.key,
        filename=item.filename,
        label=item.label(language),
        content=item.content,
        updated_at=item.updated_at,
        is_tab=item.is_tab,
    )


@router.get(
    "",
    response_model=CompanyContextResponse,
    summary="Read the current user's company context",
    description=(
        "Returns the Markdown files that this user's experts and agents receive as "
        "shared memory. Empty content means that file has not been written yet."
    ),
)
async def get_company_context(
    server: OctopServer = Depends(get_server),
    user: User = Depends(current_user),
) -> CompanyContextResponse:
    assert server.services is not None
    ensure_starter_templates(server.paths.root, user.id)
    files = _store(server, user).read_listing()
    return CompanyContextResponse(
        files=[_model(item, user.locale) for item in files],
        keys=[item.key for item in files],
        enabled=injection_enabled(server.services.settings_repo, user.id),
    )


@router.post(
    "/sync",
    response_model=CompanyContextSyncResponse,
    summary="Capture an agent's workspace edits into the company context",
    description=(
        "Pulls Markdown files that the agent added or edited in its "
        "`企业上下文/` workspace folder back into the canonical company context. "
        "The dashboard calls this after an AI writer turn so new tabs appear "
        "without waiting for the next model call."
    ),
)
async def sync_company_context_files(
    body: CompanyContextSyncBody,
    server: OctopServer = Depends(get_server),
    user: User = Depends(current_user),
) -> CompanyContextSyncResponse:
    assert server.app_runtime is not None
    require_agent_row(body.agent_id, user=user, as_user=None, server=server)
    await server.app_runtime.agent_registry.sync_company_context(body.agent_id, user.id)
    return CompanyContextSyncResponse(synced=True, agent_id=body.agent_id)


@router.put(
    "/settings",
    response_model=CompanyContextSettingsResponse,
    summary="Enable or disable company context injection",
    description=(
        "Toggles injection for the current user only. The Markdown files stay on "
        "disk either way; native experts pick the change up on the next model call "
        "and managed experts on their next turn."
    ),
)
async def put_company_context_settings(
    body: CompanyContextSettingsBody,
    server: OctopServer = Depends(get_server),
    user: User = Depends(current_user),
) -> CompanyContextSettingsResponse:
    assert server.services is not None
    set_injection_enabled(server.services.settings_repo, user.id, body.enabled)
    return CompanyContextSettingsResponse(enabled=body.enabled)


@router.put(
    "/{key}",
    response_model=CompanyContextFileModel,
    summary="Update one company context file",
    description=(
        "Replaces the full Markdown content for one context file of the current "
        "user. Every expert and agent acting for this user sees the change on the "
        "next model call (managed ACP experts on their next turn)."
    ),
)
async def put_company_context(
    key: str,
    body: CompanyContextPutBody,
    server: OctopServer = Depends(get_server),
    user: User = Depends(current_user),
) -> CompanyContextFileModel:
    store = _store(server, user)
    try:
        item = store.write(key, body.content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    return _model(item, user.locale)


@router.delete(
    "/{key}",
    response_model=CompanyContextDeleteResponse,
    summary="Delete one company context file",
    description=(
        "Deletes one Markdown file of the current user's company context. The "
        "matching tab disappears from the dashboard and from every agent's next prompt."
    ),
)
async def delete_company_context(
    key: str,
    server: OctopServer = Depends(get_server),
    user: User = Depends(current_user),
) -> CompanyContextDeleteResponse:
    store = _store(server, user)
    try:
        removed = store.delete(key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    if not removed:
        raise HTTPException(status_code=404, detail=f"unknown company context key: {key}")
    return CompanyContextDeleteResponse(deleted=True)
