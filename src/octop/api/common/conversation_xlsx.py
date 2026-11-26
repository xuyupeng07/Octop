"""Build localized Excel workbooks for the admin conversation audit.

Two entry points share one minimal style set:

* :func:`build_conversation_list_xlsx` — filtered conversation list + totals.
* :func:`build_conversation_detail_xlsx` — one transcript plus per-turn metrics.

Formatting mirrors the token-usage export (bold header, freeze panes,
auto-filter, thousand separators) but stays self-contained so a change here
cannot alter the existing usage workbook.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from datetime import datetime
from io import BytesIO
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from octop.i18n import tr
from octop.infra.utils.locale import normalize_locale

_HEADER_FILL = "F3F4F6"
_ZEBRA_FILL = "FAFAFB"
_INT_FORMAT = "#,##0"
_CELL_MAX_CHARS = 30_000
_PREVIEW_MAX_CHARS = 2_000


def _zoneinfo(timezone: str) -> ZoneInfo:
    try:
        return ZoneInfo(timezone)
    except ZoneInfoNotFoundError:
        return ZoneInfo("UTC")


def _label(locale: str, key: str) -> str:
    return tr(f"conversation_export.{key}", normalize_locale(locale))


def _fmt_time(ts: Any, tz: ZoneInfo) -> str:
    try:
        value = int(ts)
    except (TypeError, ValueError):
        return ""
    if value <= 0:
        return ""
    return datetime.fromtimestamp(value, tz=tz).strftime("%Y-%m-%d %H:%M:%S")


def _clip(value: Any, limit: int = _CELL_MAX_CHARS) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, default=str)
    if len(text) <= limit:
        return text
    return text[: limit - 1].rstrip() + "…"


def _font(*, bold: bool = False, size: int = 11) -> Any:
    from openpyxl.styles import Font

    return Font(bold=bold, size=size, name="Calibri")


def _fill(rgb: str) -> Any:
    from openpyxl.styles import PatternFill

    return PatternFill(fill_type="solid", fgColor=rgb)


def _border() -> Any:
    from openpyxl.styles import Border, Side

    side = Side(style="thin", color="D1D5DB")
    return Border(left=side, right=side, top=side, bottom=side)


def _write_sheet(
    ws: Any,
    *,
    headers: list[str],
    rows: list[list[Any]],
    int_cols: set[int],
    widths: list[int],
    time_cols: frozenset[int] = frozenset(),
) -> None:
    """Write one styled sheet with header, zebra rows and per-column widths."""
    from openpyxl.styles import Alignment

    body_font = _font()
    border = _border()
    zebra = _fill(_ZEBRA_FILL)
    for col, header in enumerate(headers, start=1):
        cell = ws.cell(1, col, header)
        cell.font = _font(bold=True)
        cell.fill = _fill(_HEADER_FILL)
        cell.border = border
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[1].height = 22
    for row_index, values in enumerate(rows, start=2):
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row_index, col, value)
            cell.font = body_font
            cell.border = border
            if row_index % 2 == 0:
                cell.fill = zebra
            if col in int_cols and isinstance(value, (int, float)):
                cell.number_format = _INT_FORMAT
                cell.alignment = Alignment(horizontal="right")
            elif col in time_cols:
                cell.alignment = Alignment(horizontal="left")
    for col, width in enumerate(widths, start=1):
        ws.column_dimensions[ws.cell(1, col).column_letter].width = width
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{ws.cell(max(1, len(rows) + 1), len(headers)).coordinate}"


def _append_total_row(
    ws: Any,
    *,
    label: str,
    values: list[Any],
    ncols: int,
    int_cols: set[int],
) -> None:
    from openpyxl.styles import Alignment, Border, Side

    row = ws.max_row + 2
    thin = Side(style="thin", color="D1D5DB")
    medium = Side(style="medium", color="6B7280")
    border = Border(left=thin, right=thin, top=medium, bottom=thin)
    label_cell = ws.cell(row, 1, label)
    label_cell.font = _font(bold=True)
    for col, value in enumerate(values, start=1):
        cell = ws.cell(row, col, value)
        cell.font = _font(bold=True)
        cell.border = border
        if col in int_cols and isinstance(value, (int, float)):
            cell.number_format = _INT_FORMAT
            cell.alignment = Alignment(horizontal="right")


def _append_notes(ws: Any, *, notes: Sequence[str]) -> None:
    """Write truncation notes below the data, never inside the filter range."""
    base = ws.max_row
    for offset, note in enumerate(notes, start=1):
        cell = ws.cell(base + offset, 1, note)
        cell.font = _font(size=10)


def _blocks_text(blocks: Any, kinds: set[str]) -> str:
    """Flatten serialized history blocks of the requested kinds into text."""
    if not isinstance(blocks, list):
        return ""
    parts: list[str] = []
    for block in blocks:
        if not isinstance(block, dict):
            continue
        block_type = str(block.get("type") or "")
        if block_type not in kinds:
            continue
        if block_type == "text":
            text = str(block.get("text") or "")
        elif block_type == "thinking":
            text = str(block.get("thinking") or "")
        elif block_type == "tool_use":
            name = str(block.get("name") or "")
            args = _clip(block.get("input") or {}, _PREVIEW_MAX_CHARS)
            text = f"{name}({args})"
        elif block_type == "tool_result":
            name = str(block.get("name") or "")
            output = _clip(block.get("output") or "", _PREVIEW_MAX_CHARS)
            text = f"{name}: {output}" if name else str(output)
        else:
            text = str(block.get("text") or "")
        if text.strip():
            parts.append(text)
    return _clip("\n".join(parts))


def build_conversation_list_xlsx(
    *,
    rows: Sequence[dict[str, Any]],
    timezone: str,
    locale: str,
    notes: Sequence[str] = (),
) -> bytes:
    """Conversation list workbook with a totals row."""
    from openpyxl import Workbook

    tz = _zoneinfo(timezone)
    wb = Workbook()
    ws = wb.active
    ws.title = _label(locale, "sheet_conversations")
    headers = [
        _label(locale, "col_user"),
        _label(locale, "col_expert"),
        _label(locale, "col_channel"),
        _label(locale, "col_title"),
        _label(locale, "col_thread_id"),
        f"{_label(locale, 'col_created_at')} ({timezone})",
        f"{_label(locale, 'col_last_active')} ({timezone})",
        _label(locale, "col_messages"),
        _label(locale, "col_user_messages"),
        _label(locale, "col_assistant_messages"),
        _label(locale, "col_input_tokens"),
        _label(locale, "col_output_tokens"),
        _label(locale, "col_total_tokens"),
        _label(locale, "col_model_calls"),
        _label(locale, "col_turns"),
        _label(locale, "col_status"),
    ]
    body: list[list[Any]] = []
    for row in rows:
        body.append(
            [
                _clip(row.get("user_label") or ""),
                _clip(row.get("agent_name") or ""),
                _clip(row.get("channel_type") or ""),
                _clip(row.get("title") or ""),
                _clip(row.get("thread_id") or ""),
                _fmt_time(row.get("created_at"), tz),
                _fmt_time(row.get("last_active"), tz),
                _int(row.get("message_count")),
                _int(row.get("user_message_count")),
                _int(row.get("assistant_message_count")),
                _int(row.get("input_tokens")),
                _int(row.get("output_tokens")),
                _int(row.get("total_tokens")),
                _int(row.get("model_calls")),
                _int(row.get("turns")),
                _status_label(locale, row.get("projection_status")),
            ]
        )
    _write_sheet(
        ws,
        headers=headers,
        rows=body,
        int_cols={8, 9, 10, 11, 12, 13, 14, 15},
        widths=[22, 22, 14, 40, 30, 20, 20, 10, 12, 12, 14, 14, 14, 12, 10, 12],
        time_cols=frozenset({6, 7}),
    )
    totals = [0] * 15
    for body_row in body:
        for index in range(7, 15):
            value = body_row[index]
            if isinstance(value, (int, float)):
                totals[index] = int(totals[index]) + int(value)
    _append_total_row(
        ws,
        label=_label(locale, "row_total"),
        values=[None, None, None, None, None, None, None, *totals[7:15]],
        ncols=len(headers),
        int_cols={8, 9, 10, 11, 12, 13, 14, 15},
    )
    _append_notes(ws, notes=notes)
    return _save(wb)


def build_conversation_detail_xlsx(
    *,
    thread: dict[str, Any],
    totals: dict[str, Any],
    messages: Sequence[dict[str, Any]],
    turns: Sequence[dict[str, Any]],
    timezone: str,
    locale: str,
    notes: Sequence[str] = (),
) -> bytes:
    """One conversation: transcript sheet + per-turn metrics sheet."""
    from openpyxl import Workbook

    tz = _zoneinfo(timezone)
    wb = Workbook()

    transcript = wb.active
    transcript.title = _label(locale, "sheet_messages")
    headers = [
        _label(locale, "col_seq"),
        f"{_label(locale, 'col_time')} ({timezone})",
        _label(locale, "col_turn"),
        _label(locale, "col_role"),
        _label(locale, "col_content"),
        _label(locale, "col_thinking"),
        _label(locale, "col_tool_calls"),
        _label(locale, "col_tool_results"),
        _label(locale, "col_status"),
    ]
    body: list[list[Any]] = []
    for entry in messages:
        blocks = entry.get("content")
        body.append(
            [
                _int(entry.get("seq")),
                _fmt_time((entry.get("timestamp") or 0) / 1000, tz)
                if entry.get("timestamp")
                else "",
                _int(entry.get("turn_index")),
                _role_label(locale, entry.get("role")),
                _blocks_text(blocks, {"text"}),
                _blocks_text(blocks, {"thinking"}),
                _blocks_text(blocks, {"tool_use"}),
                _blocks_text(blocks, {"tool_result"}),
                _status_label(locale, entry.get("status") or "ok"),
            ]
        )
    _write_sheet(
        transcript,
        headers=headers,
        rows=body,
        int_cols={1, 3},
        widths=[8, 20, 8, 12, 70, 50, 40, 50, 10],
        time_cols=frozenset({2}),
    )

    turns_sheet = wb.create_sheet(_label(locale, "sheet_turns"))
    turn_headers = [
        _label(locale, "col_turn"),
        f"{_label(locale, 'col_started_at')} ({timezone})",
        f"{_label(locale, 'col_ended_at')} ({timezone})",
        _label(locale, "col_duration_ms"),
        _label(locale, "col_input_tokens"),
        _label(locale, "col_output_tokens"),
        _label(locale, "col_total_tokens"),
        _label(locale, "col_model_calls"),
        _label(locale, "col_models"),
        _label(locale, "col_tool_call_count"),
        _label(locale, "col_status"),
        _label(locale, "col_error_code"),
    ]
    turn_body: list[list[Any]] = []
    for turn in turns:
        turn_body.append(
            [
                _int(turn.get("turn_index")),
                _fmt_time(turn.get("started_at"), tz),
                _fmt_time(turn.get("ended_at"), tz),
                _int(turn.get("duration_ms")) if turn.get("duration_ms") is not None else "",
                _int(turn.get("input_tokens")),
                _int(turn.get("output_tokens")),
                _int(turn.get("total_tokens")),
                _int(turn.get("model_calls")),
                _clip(", ".join(str(model) for model in turn.get("models") or [])),
                _int(turn.get("tool_call_count")),
                _status_label(locale, turn.get("status") or "ok"),
                _clip(turn.get("error_code") or ""),
            ]
        )
    _write_sheet(
        turns_sheet,
        headers=turn_headers,
        rows=turn_body,
        int_cols={1, 4, 5, 6, 7, 8, 10},
        widths=[8, 20, 20, 14, 14, 14, 14, 12, 40, 12, 10, 20],
        time_cols=frozenset({2, 3}),
    )

    summary = wb.create_sheet(_label(locale, "sheet_summary"))
    meta = [
        (_label(locale, "col_user"), thread.get("user_label") or ""),
        (_label(locale, "col_expert"), thread.get("agent_name") or ""),
        (_label(locale, "col_channel"), thread.get("channel_type") or ""),
        (_label(locale, "col_title"), thread.get("title") or ""),
        (_label(locale, "col_thread_id"), thread.get("thread_id") or ""),
        (_label(locale, "col_created_at"), _fmt_time(thread.get("created_at"), tz)),
        (_label(locale, "col_last_active"), _fmt_time(thread.get("last_active"), tz)),
        (_label(locale, "col_turns"), _int(totals.get("turns"))),
        (_label(locale, "col_model_calls"), _int(totals.get("model_calls"))),
        (_label(locale, "col_input_tokens"), _int(totals.get("input_tokens"))),
        (_label(locale, "col_output_tokens"), _int(totals.get("output_tokens"))),
        (_label(locale, "col_total_tokens"), _int(totals.get("total_tokens"))),
        (_label(locale, "col_models"), ", ".join(totals.get("models") or [])),
    ]
    _write_sheet(
        summary,
        headers=[_label(locale, "col_field"), _label(locale, "col_value")],
        rows=[list(item) for item in meta],
        int_cols=set(),
        widths=[24, 80],
    )
    _append_notes(summary, notes=notes)
    return _save(wb)


def _int(value: Any) -> int:
    if isinstance(value, bool) or value is None:
        return 0
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _role_label(locale: str, role: Any) -> str:
    key = {
        "user": "role_user",
        "human": "role_user",
        "assistant": "role_assistant",
        "ai": "role_assistant",
        "tool": "role_tool",
    }.get(str(role or ""))
    return _label(locale, key) if key else str(role or "")


def _status_label(locale: str, status: Any) -> str:
    key = f"status_{status}" if status else "status_unknown"
    known = {
        "status_ready",
        "status_pending",
        "status_queued",
        "status_running",
        "status_failed",
        "status_ok",
        "status_error",
        "status_unknown",
    }
    return _label(locale, key if key in known else "status_unknown")


def _save(workbook: Any) -> bytes:
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
