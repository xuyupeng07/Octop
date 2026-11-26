"""Admin conversation audit: list, read, and export every user's chats.

Mounted at ``/api/admin/conversations`` and gated to the admin role. The
endpoints read the dashboard history projection (``thread_messages``) and the
usage ledger (``usage_log``) directly, so audit does not depend on the agent
runtime being started.
"""

from __future__ import annotations

import bisect
import json
import re
from collections.abc import Sequence
from dataclasses import dataclass
from io import BytesIO
from typing import Any

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from langchain_core.messages import messages_from_dict
from pydantic import BaseModel, ConfigDict, Field

from octop.api.common.content_disposition import content_disposition
from octop.api.common.conversation_xlsx import (
    build_conversation_detail_xlsx,
    build_conversation_list_xlsx,
)
from octop.api.deps import get_server, require_admin
from octop.api.routers.chat.serialize import _serialize_history_message
from octop.i18n import tr
from octop.infra.agents.experts.avatar import display_agent_icon_url
from octop.infra.agents.settings.profile import parse_config_json
from octop.infra.db.repos.thread_messages import (
    ThreadMessageRow,
    ThreadMessageStats,
    ThreadTurnBoundary,
)
from octop.infra.db.repos.threads import ThreadRow
from octop.infra.db.repos.usage import (
    ThreadUsageTotals,
    UsageRow,
    resolve_usage_window,
)
from octop.infra.errors import ErrorCode, OctopError
from octop.infra.users.profile_avatar import profile_avatar_url
from octop.infra.utils.locale import Locale, normalize_locale, resolve_request_locale

router = APIRouter()

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
DETAIL_DEFAULT_LIMIT = 50
DETAIL_MAX_LIMIT = 200
EXPORT_ROW_LIMIT = 50_000
DETAIL_EXPORT_MESSAGE_LIMIT = 20_000
_XLSX_MEDIA = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")

_ROLE_ALIASES = {
    "human": "user",
    "user": "user",
    "ai": "assistant",
    "assistant": "assistant",
    "tool": "tool",
}


class ConversationUserFacet(BaseModel):
    id: int
    username: str
    display_name: str | None = None
    avatar_icon: str | None = None
    avatar_url: str | None = None


class ConversationAgentFacet(BaseModel):
    agent_id: str
    name: str
    icon_name: str | None = None
    icon_url: str | None = None
    color: str | None = None


class ConversationFacets(BaseModel):
    channel_types: list[str]
    users: list[ConversationUserFacet]
    agents: list[ConversationAgentFacet]


class ConversationItem(BaseModel):
    thread_id: str
    title: str | None = None
    user_id: int
    username: str
    display_name: str | None = None
    agent_id: str
    agent_name: str
    channel_type: str
    created_at: int
    last_active: int
    message_count: int
    user_message_count: int
    assistant_message_count: int
    input_tokens: int
    output_tokens: int
    total_tokens: int
    model_calls: int
    turns: int
    projection_status: str
    last_message_role: str | None = None
    last_message_preview: str | None = None


class ConversationSummary(BaseModel):
    """Scope-wide totals for the KPI strip above the conversation list."""

    conversations: int
    active_users: int
    experts: int
    messages: int
    user_messages: int
    assistant_messages: int
    input_tokens: int
    output_tokens: int
    total_tokens: int
    model_calls: int
    turns: int


class ConversationListPage(BaseModel):
    items: list[ConversationItem]
    total: int
    page: int
    page_size: int
    window: str
    range_start: int
    range_end: int
    summary: ConversationSummary


class ConversationTotals(BaseModel):
    input_tokens: int
    uncached_input_tokens: int
    cache_read_tokens: int
    cache_write_tokens: int
    output_tokens: int
    reasoning_tokens: int
    total_tokens: int
    model_calls: int
    turns: int
    models: list[str]


class ConversationTurn(BaseModel):
    turn_index: int
    started_at: int
    ended_at: int | None = None
    duration_ms: int | None = None
    input_tokens: int
    output_tokens: int
    total_tokens: int
    model_calls: int
    models: list[str]
    tool_call_count: int
    status: str
    error_code: str | None = None


class ConversationMessage(BaseModel):
    """One serialized history message (extra dashboard fields are preserved)."""

    model_config = ConfigDict(extra="allow")

    seq: int
    turn_index: int = Field(description="1-based user turn this message belongs to.")
    role: str = Field(description="``user``, ``assistant`` or ``tool``.")
    content: list[dict[str, Any]] = Field(
        description="Text/thinking/tool_use/tool_result blocks in display order."
    )
    id: str | None = None
    timestamp: int | None = Field(default=None, description="Epoch milliseconds.")
    status: str | None = Field(default=None, description="``error`` when the turn failed.")
    error_code: str | None = None
    duration_ms: int | None = Field(default=None, description="Assistant turn duration.")
    usage: dict[str, Any] | None = None
    inbound_attachments: list[dict[str, Any]] | None = None


class ConversationDetail(BaseModel):
    thread: ConversationItem
    totals: ConversationTotals
    messages: list[ConversationMessage] = Field(
        description="Serialized history messages, oldest first for the requested page."
    )
    turns: list[ConversationTurn]
    message_total: int
    has_more: bool
    next_before_seq: int | None = None


# --- facet data -------------------------------------------------------------


@dataclass(frozen=True)
class _UserFacet:
    username: str
    display_name: str
    avatar_icon: str | None = None
    avatar_url: str | None = None


@dataclass(frozen=True)
class _AgentFacet:
    name: str
    icon_name: str | None = None
    icon_url: str | None = None
    color: str | None = None


# --- helpers ---------------------------------------------------------------


def _server_timezone(server: Any) -> str:
    config = getattr(server, "config", None)
    timezone = getattr(config, "default_timezone", None) if config is not None else None
    return str(timezone or "UTC")


def _resolve_window(server: Any, window: str) -> tuple[int, int]:
    try:
        return resolve_usage_window(window, timezone=_server_timezone(server))
    except ValueError as exc:
        raise OctopError(ErrorCode.INTERNAL_ERROR, str(exc), status=400) from exc


def _user_facets(server: Any) -> dict[int, _UserFacet]:
    avatars = server.services.avatars("user")
    out: dict[int, _UserFacet] = {}
    for user in server.user_manager.list_all(include_disabled=True):
        uid = getattr(user, "id", None)
        if uid is None:
            continue
        user_id = int(uid)
        username = str(getattr(user, "username", "") or user_id)
        raw_display = getattr(user, "display_name", None)
        display = raw_display.strip() if isinstance(raw_display, str) else ""
        raw_icon = getattr(user, "avatar_icon", None)
        out[user_id] = _UserFacet(
            username=username,
            display_name=display,
            avatar_icon=raw_icon.strip() if isinstance(raw_icon, str) else None,
            avatar_url=profile_avatar_url(avatars, str(user_id), f"/api/users/{user_id}/avatar"),
        )
    return out


def _agent_facets(server: Any) -> dict[str, _AgentFacet]:
    out: dict[str, _AgentFacet] = {}
    for row in server.services.agent_repo.list_all(include_disabled=True):
        cfg = parse_config_json(row.config_json)
        stored = row.icon_url or cfg.get("icon_url")
        if getattr(row, "kind", None) == "team":
            from octop.infra.agents.teams import team_icon_url  # noqa: PLC0415

            stored = team_icon_url(stored)
        raw_name = getattr(row, "icon_name", None) or cfg.get("icon_name")
        raw_color = getattr(row, "color", None) or cfg.get("color")
        out[str(row.agent_id)] = _AgentFacet(
            name=str(row.name or row.agent_id),
            icon_name=raw_name.strip() if isinstance(raw_name, str) else None,
            icon_url=display_agent_icon_url(
                agent_id=str(row.agent_id),
                stored=stored,
                updated_at=getattr(row, "updated_at", None),
            ),
            color=raw_color.strip() if isinstance(raw_color, str) else None,
        )
    return out


def _last_preview(raw_json: str) -> str:
    """Short plain-text preview of one wire message."""
    try:
        wire = json.loads(raw_json)
    except (json.JSONDecodeError, TypeError):
        return ""
    data = wire.get("data") if isinstance(wire, dict) else None
    if not isinstance(data, dict):
        return ""
    content = data.get("content")
    parts: list[str] = []
    if isinstance(content, str):
        parts.append(content)
    elif isinstance(content, list):
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and str(block.get("type") or "text") == "text":
                parts.append(str(block.get("text") or ""))
    return " ".join(" ".join(parts).split())[:200]


def _build_item(
    row: ThreadRow,
    *,
    stats: ThreadMessageStats | None,
    usage: ThreadUsageTotals | None,
    projection_status: str,
    users: dict[int, _UserFacet],
    agents: dict[str, _AgentFacet],
) -> ConversationItem:
    user = users.get(int(row.user_id)) or _UserFacet(username=str(row.user_id), display_name="")
    agent = agents.get(row.agent_id) or _AgentFacet(name=row.agent_id)
    resolved_stats = stats or ThreadMessageStats()
    resolved_usage = usage or ThreadUsageTotals()
    preview = _last_preview(resolved_stats.last_message_json)
    return ConversationItem(
        thread_id=row.thread_id,
        title=row.title,
        user_id=int(row.user_id),
        username=user.username,
        display_name=user.display_name or None,
        agent_id=row.agent_id,
        agent_name=agent.name,
        channel_type=row.channel_type,
        created_at=int(row.created_at),
        last_active=int(row.last_active),
        message_count=resolved_stats.message_count,
        user_message_count=resolved_stats.user_message_count,
        assistant_message_count=resolved_stats.assistant_message_count,
        input_tokens=resolved_usage.input_tokens,
        output_tokens=resolved_usage.output_tokens,
        total_tokens=resolved_usage.total_tokens,
        model_calls=resolved_usage.model_calls,
        turns=resolved_usage.turns,
        projection_status=projection_status,
        last_message_role=_ROLE_ALIASES.get(resolved_stats.last_role)
        if resolved_stats.last_role
        else None,
        last_message_preview=preview or None,
    )


def _load_items(
    server: Any,
    rows: Sequence[ThreadRow],
) -> list[ConversationItem]:
    thread_ids = [row.thread_id for row in rows]
    message_repo = server.services.thread_message_repo
    stats = message_repo.stats_for_threads(thread_ids)
    statuses = message_repo.statuses_for_threads(thread_ids)
    usage = server.services.usage_repo.totals_for_threads(thread_ids)
    users = _user_facets(server)
    agents = _agent_facets(server)
    return [
        _build_item(
            row,
            stats=stats.get(row.thread_id),
            usage=usage.get(row.thread_id),
            projection_status=statuses.get(row.thread_id, "pending"),
            users=users,
            agents=agents,
        )
        for row in rows
    ]


def _serialize_page(
    *,
    rows: Sequence[ThreadMessageRow],
    boundaries: Sequence[ThreadTurnBoundary],
    user: Any,
) -> list[dict[str, Any]]:
    """Project raw projection rows into admin transcript entries."""
    boundary_seqs = [boundary.seq for boundary in boundaries]
    entries: list[dict[str, Any]] = []
    for row in rows:
        try:
            wire = json.loads(row.message_json)
            message = messages_from_dict([wire])[0]
        except Exception:
            continue
        entry = _serialize_history_message(message, user=user, fallback_created_at=row.created_at)
        if entry is None:
            continue
        entry["seq"] = int(row.seq)
        entry["turn_index"] = max(1, bisect.bisect_right(boundary_seqs, row.seq))
        entries.append(entry)
    return entries


def _turn_payloads(
    *,
    boundaries: Sequence[ThreadTurnBoundary],
    usage_rows: Sequence[UsageRow],
    entries: Sequence[dict[str, Any]],
    fallback_end: int | None,
) -> list[ConversationTurn]:
    """Per-turn token/status roll-up for the visible page."""
    boundary_ts = [int(boundary.created_at) for boundary in boundaries]
    buckets: dict[int, list[UsageRow]] = {}
    if boundary_ts:
        for usage in usage_rows:
            index = max(1, bisect.bisect_right(boundary_ts, int(usage.ts)))
            buckets.setdefault(index, []).append(usage)
    elif usage_rows:
        buckets[1] = list(usage_rows)

    page_indexes = sorted(
        {
            int(entry.get("turn_index") or 0)
            for entry in entries
            if int(entry.get("turn_index") or 0) > 0
        }
    )
    if not page_indexes and buckets:
        page_indexes = sorted(buckets)

    by_turn: dict[int, list[dict[str, Any]]] = {}
    for entry in entries:
        by_turn.setdefault(int(entry.get("turn_index") or 0), []).append(entry)

    out: list[ConversationTurn] = []
    for index in page_indexes:
        start: int | None
        end: int | None
        if boundary_ts:
            start = boundary_ts[index - 1]
            end = boundary_ts[index] if index < len(boundary_ts) else fallback_end
        else:
            start = min(int(usage.ts) for usage in usage_rows) if usage_rows else fallback_end
            end = fallback_end
        turn_entries = by_turn.get(index, [])
        duration: int | None = None
        tool_call_count = 0
        error_code: str | None = None
        for entry in turn_entries:
            blocks = entry.get("content")
            if isinstance(blocks, list):
                tool_call_count += sum(
                    1
                    for block in blocks
                    if isinstance(block, dict) and block.get("type") == "tool_use"
                )
            raw_duration = entry.get("duration_ms")
            if isinstance(raw_duration, (int, float)) and not isinstance(raw_duration, bool):
                duration = max(duration or 0, int(raw_duration))
            if entry.get("status") == "error" and error_code is None:
                raw_code = entry.get("error_code")
                error_code = str(raw_code) if raw_code else "ERROR"
        turn_usage = buckets.get(index, [])
        totals = _sum_usage(turn_usage)
        out.append(
            ConversationTurn(
                turn_index=index,
                started_at=int(start) if start is not None else 0,
                ended_at=int(end) if end else None,
                duration_ms=duration,
                input_tokens=totals["input_tokens"],
                output_tokens=totals["output_tokens"],
                total_tokens=totals["total_tokens"],
                model_calls=totals["model_calls"],
                models=_models(turn_usage),
                tool_call_count=tool_call_count,
                status="error" if error_code else "ok",
                error_code=error_code,
            )
        )
    return out


def _sum_usage(rows: Sequence[UsageRow]) -> dict[str, int]:
    return {
        "input_tokens": sum(int(row.input_tokens) for row in rows),
        "output_tokens": sum(int(row.output_tokens) for row in rows),
        "total_tokens": sum(int(row.total_tokens) for row in rows),
        "model_calls": sum(int(row.model_calls) for row in rows),
    }


def _models(rows: Sequence[UsageRow]) -> list[str]:
    seen: list[str] = []
    for row in rows:
        model = str(row.model or "").strip()
        if model and model not in seen:
            seen.append(model)
    return seen


def _thread_usage_totals(usage_rows: Sequence[UsageRow]) -> ThreadUsageTotals:
    return ThreadUsageTotals(
        input_tokens=sum(int(row.input_tokens) for row in usage_rows),
        uncached_input_tokens=sum(int(row.uncached_input_tokens) for row in usage_rows),
        cache_read_tokens=sum(int(row.cache_read_tokens) for row in usage_rows),
        cache_write_tokens=sum(int(row.cache_write_tokens) for row in usage_rows),
        output_tokens=sum(int(row.output_tokens) for row in usage_rows),
        reasoning_tokens=sum(int(row.reasoning_tokens) for row in usage_rows),
        total_tokens=sum(int(row.total_tokens) for row in usage_rows),
        model_calls=sum(int(row.model_calls) for row in usage_rows),
        turns=len(usage_rows),
    )


def _detail_totals(usage_rows: Sequence[UsageRow]) -> ConversationTotals:
    return ConversationTotals(
        input_tokens=sum(int(row.input_tokens) for row in usage_rows),
        uncached_input_tokens=sum(int(row.uncached_input_tokens) for row in usage_rows),
        cache_read_tokens=sum(int(row.cache_read_tokens) for row in usage_rows),
        cache_write_tokens=sum(int(row.cache_write_tokens) for row in usage_rows),
        output_tokens=sum(int(row.output_tokens) for row in usage_rows),
        reasoning_tokens=sum(int(row.reasoning_tokens) for row in usage_rows),
        total_tokens=sum(int(row.total_tokens) for row in usage_rows),
        model_calls=sum(int(row.model_calls) for row in usage_rows),
        turns=len(usage_rows),
        models=_models(usage_rows),
    )


def _list_export_payload(items: Sequence[ConversationItem]) -> list[dict[str, Any]]:
    return [
        {
            "user_label": item.display_name or item.username,
            "agent_name": item.agent_name,
            "channel_type": item.channel_type,
            "title": item.title,
            "thread_id": item.thread_id,
            "created_at": item.created_at,
            "last_active": item.last_active,
            "message_count": item.message_count,
            "user_message_count": item.user_message_count,
            "assistant_message_count": item.assistant_message_count,
            "input_tokens": item.input_tokens,
            "output_tokens": item.output_tokens,
            "total_tokens": item.total_tokens,
            "model_calls": item.model_calls,
            "turns": item.turns,
            "projection_status": item.projection_status,
        }
        for item in items
    ]


def _item_with_usage(
    server: Any,
    thread: ThreadRow,
    *,
    stats: ThreadMessageStats | None,
    usage_rows: Sequence[UsageRow],
) -> ConversationItem:
    return _build_item(
        thread,
        stats=stats,
        usage=_thread_usage_totals(usage_rows),
        projection_status=server.services.thread_message_repo.statuses_for_threads(
            [thread.thread_id]
        ).get(thread.thread_id, "pending"),
        users=_user_facets(server),
        agents=_agent_facets(server),
    )


def _detail_export_payload(item: ConversationItem) -> dict[str, Any]:
    return {
        "user_label": item.display_name or item.username,
        "agent_name": item.agent_name,
        "channel_type": item.channel_type,
        "title": item.title,
        "thread_id": item.thread_id,
        "created_at": item.created_at,
        "last_active": item.last_active,
    }


def _filename_period(window: str) -> str:
    if ":" in window:
        return _SAFE_FILENAME_RE.sub("_", window).strip("._") or "window"
    return window or "window"


def _detail_filename(title: str | None, thread_id: str, locale: Locale) -> str:
    safe_title = _SAFE_FILENAME_RE.sub("_", (title or "").strip()).strip("._")[:40]
    base = safe_title or thread_id
    prefix = tr("conversation_export.filename_detail_prefix", locale)
    return f"{prefix}_{base}.xlsx"


# --- endpoints -------------------------------------------------------------


@router.get(
    "/conversations/facets",
    summary="Filter facets for the conversation audit",
    response_model=ConversationFacets,
)
async def conversation_facets(
    _: Any = Depends(require_admin()),
    server: Any = Depends(get_server),
) -> ConversationFacets:
    """Distinct channel kinds plus every user/expert a filter can name."""
    users = _user_facets(server)
    agents = _agent_facets(server)
    return ConversationFacets(
        channel_types=server.services.thread_repo.distinct_channel_types(),
        users=[
            ConversationUserFacet(
                id=uid,
                username=facet.username,
                display_name=facet.display_name or None,
                avatar_icon=facet.avatar_icon,
                avatar_url=facet.avatar_url,
            )
            for uid, facet in sorted(users.items())
        ],
        agents=[
            ConversationAgentFacet(
                agent_id=agent_id,
                name=facet.name,
                icon_name=facet.icon_name,
                icon_url=facet.icon_url,
                color=facet.color,
            )
            for agent_id, facet in sorted(agents.items(), key=lambda item: item[1].name.lower())
        ],
    )


@router.get(
    "/conversations",
    summary="List conversations across all users",
    response_model=ConversationListPage,
)
async def list_conversations(
    window: str = Query(
        default="last_30d",
        description="today | yesterday | last_7d | last_30d | all | "
        "day:YYYY-MM-DD | month:YYYY-MM | range:YYYY-MM-DD:YYYY-MM-DD",
    ),
    user_id: int | None = Query(default=None, description="Only this user's conversations."),
    agent_id: str | None = Query(default=None, description="Only this expert's conversations."),
    channel_type: str | None = Query(default=None, description="Only this channel kind."),
    keyword: str | None = Query(
        default=None,
        max_length=200,
        description="Case-insensitive match on the title or any message body.",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    _: Any = Depends(require_admin()),
    server: Any = Depends(get_server),
) -> ConversationListPage:
    """Newest-first conversation list scoped by the last-activity window."""
    start, end = _resolve_window(server, window)
    rows, total = server.services.thread_repo.list_admin(
        user_id=user_id,
        agent_id=agent_id,
        channel_type=channel_type,
        start_ts=start,
        end_ts=end,
        keyword=keyword,
        limit=page_size,
        offset=(page - 1) * page_size,
    )
    rollup = server.services.thread_repo.summarize_admin(
        user_id=user_id,
        agent_id=agent_id,
        channel_type=channel_type,
        start_ts=start,
        end_ts=end,
        keyword=keyword,
    )
    return ConversationListPage(
        items=_load_items(server, rows),
        total=total,
        page=page,
        page_size=page_size,
        window=window,
        range_start=start,
        range_end=end,
        summary=ConversationSummary(
            conversations=rollup.conversations,
            active_users=rollup.active_users,
            experts=rollup.experts,
            messages=rollup.messages,
            user_messages=rollup.user_messages,
            assistant_messages=rollup.assistant_messages,
            input_tokens=rollup.input_tokens,
            output_tokens=rollup.output_tokens,
            total_tokens=rollup.total_tokens,
            model_calls=rollup.model_calls,
            turns=rollup.turns,
        ),
    )


@router.get(
    "/conversations/export.xlsx",
    summary="Export the filtered conversation list as Excel",
    response_class=StreamingResponse,
)
async def export_conversations(
    request: Request,
    window: str = "last_30d",
    user_id: int | None = None,
    agent_id: str | None = None,
    channel_type: str | None = None,
    keyword: str | None = None,
    user: Any = Depends(require_admin()),
    server: Any = Depends(get_server),
) -> StreamingResponse:
    """Worksheet of the same rows the list shows, with a totals row."""
    server.services.audit_repo.write(
        actor=getattr(user, "username", None),
        action="admin.conversations_export",
    )
    start, end = _resolve_window(server, window)
    rows, total = server.services.thread_repo.list_admin(
        user_id=user_id,
        agent_id=agent_id,
        channel_type=channel_type,
        start_ts=start,
        end_ts=end,
        keyword=keyword,
        limit=EXPORT_ROW_LIMIT,
        offset=0,
    )
    items = _load_items(server, rows)
    locale = resolve_request_locale(request)
    payload = build_conversation_list_xlsx(
        rows=_list_export_payload(items),
        timezone=_server_timezone(server),
        locale=locale,
        notes=(
            [
                tr(
                    "conversation_export.note_truncated",
                    normalize_locale(locale),
                    limit=EXPORT_ROW_LIMIT,
                )
            ]
            if total > EXPORT_ROW_LIMIT
            else []
        ),
    )
    filename = (
        f"{tr('conversation_export.filename_list_prefix', normalize_locale(locale))}"
        f"_{_filename_period(window)}.xlsx"
    )
    return StreamingResponse(
        BytesIO(payload),
        media_type=_XLSX_MEDIA,
        headers={"Content-Disposition": content_disposition(filename)},
    )


@router.get(
    "/conversations/{thread_id}",
    summary="Read one conversation with per-turn metrics",
    response_model=ConversationDetail,
)
async def get_conversation(
    thread_id: str,
    before_seq: int | None = Query(
        default=None,
        description="Return messages older than this sequence number (pagination).",
    ),
    limit: int = Query(default=DETAIL_DEFAULT_LIMIT, ge=1, le=DETAIL_MAX_LIMIT),
    user: Any = Depends(require_admin()),
    server: Any = Depends(get_server),
) -> ConversationDetail:
    """Transcript page plus every turn's tokens, duration, tools and errors."""
    thread = server.services.thread_repo.get(thread_id)
    if thread is None:
        raise OctopError(ErrorCode.NOT_FOUND, f"thread {thread_id!r} not found")
    server.services.audit_repo.write(
        actor=getattr(user, "username", None),
        action="admin.conversation_view",
        target=thread_id,
    )
    message_repo = server.services.thread_message_repo
    rows, has_more = message_repo.page_before(thread_id, before_seq=before_seq, limit=limit)
    boundaries = message_repo.user_turns(thread_id)
    entries = _serialize_page(rows=rows, boundaries=boundaries, user=user)
    stats = message_repo.stats_for_threads([thread_id]).get(thread_id)
    usage_rows = server.services.usage_repo.rows_for_thread(thread_id)
    return ConversationDetail(
        thread=_item_with_usage(server, thread, stats=stats, usage_rows=usage_rows),
        totals=_detail_totals(usage_rows),
        messages=[ConversationMessage.model_validate(entry) for entry in entries],
        turns=_turn_payloads(
            boundaries=boundaries,
            usage_rows=usage_rows,
            entries=entries,
            fallback_end=int(thread.last_active) or None,
        ),
        message_total=stats.message_count if stats is not None else 0,
        has_more=has_more,
        next_before_seq=min((row.seq for row in rows), default=None) if has_more else None,
    )


@router.get(
    "/conversations/{thread_id}/export.xlsx",
    summary="Export one conversation transcript as Excel",
    response_class=StreamingResponse,
)
async def export_conversation(
    thread_id: str,
    request: Request,
    user: Any = Depends(require_admin()),
    server: Any = Depends(get_server),
) -> StreamingResponse:
    """Transcript + per-turn sheets for one conversation (all messages)."""
    thread = server.services.thread_repo.get(thread_id)
    if thread is None:
        raise OctopError(ErrorCode.NOT_FOUND, f"thread {thread_id!r} not found")
    server.services.audit_repo.write(
        actor=getattr(user, "username", None),
        action="admin.conversation_export",
        target=thread_id,
    )
    message_repo = server.services.thread_message_repo
    boundaries = message_repo.user_turns(thread_id)
    rows = message_repo.all_rows(thread_id)
    truncated = len(rows) > DETAIL_EXPORT_MESSAGE_LIMIT
    entries = _serialize_page(
        rows=rows[:DETAIL_EXPORT_MESSAGE_LIMIT],
        boundaries=boundaries,
        user=user,
    )
    stats = message_repo.stats_for_threads([thread_id]).get(thread_id)
    usage_rows = server.services.usage_repo.rows_for_thread(thread_id)
    item = _item_with_usage(server, thread, stats=stats, usage_rows=usage_rows)
    totals = _detail_totals(usage_rows)
    turns = _turn_payloads(
        boundaries=boundaries,
        usage_rows=usage_rows,
        entries=entries,
        fallback_end=int(thread.last_active) or None,
    )
    locale = resolve_request_locale(request)
    payload = build_conversation_detail_xlsx(
        thread=_detail_export_payload(item),
        totals=totals.model_dump(),
        messages=entries,
        turns=[turn.model_dump() for turn in turns],
        timezone=_server_timezone(server),
        locale=locale,
        notes=(
            [
                tr(
                    "conversation_export.note_truncated",
                    normalize_locale(locale),
                    limit=DETAIL_EXPORT_MESSAGE_LIMIT,
                )
            ]
            if truncated
            else []
        ),
    )
    return StreamingResponse(
        BytesIO(payload),
        media_type=_XLSX_MEDIA,
        headers={
            "Content-Disposition": content_disposition(
                _detail_filename(thread.title, thread.thread_id, normalize_locale(locale))
            )
        },
    )
