"""Threads table — conversation metadata for history listing and /resume."""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass, field

from octop.infra.db.pool import DatabasePool
from octop.infra.db.repos._base import (
    DbRow,
    bool_int,
    map_rows,
    now_ts,
    sql_in_placeholders,
)
from octop.infra.utils.thread_artifact import (
    MAX_THREAD_ARTIFACTS,
    ThreadArtifact,
    merge_thread_artifacts,
    parse_thread_artifacts,
    serialize_thread_artifacts,
)

__all__ = [
    "MAX_THREAD_ARTIFACTS",
    "ThreadArtifact",
    "ThreadRepo",
    "ThreadRow",
    "clip_thread_title",
    "merge_thread_artifacts",
    "parse_thread_artifacts",
    "serialize_thread_artifacts",
]


@dataclass(frozen=True)
class ThreadRow:
    id: int
    thread_id: str
    agent_id: str
    user_id: int
    channel_type: str
    session_key: str
    title: str | None
    last_active: int
    created_at: int
    pinned: bool = False
    model_ref: str | None = None
    reasoning_mode: str | None = None
    reasoning_effort: str | None = None
    artifacts: tuple[ThreadArtifact, ...] = field(default_factory=tuple)
    conversation_mode: str | None = None
    pending_plan_path: str | None = None
    hitl_policy: str | None = None
    contributed: bool = False

    @classmethod
    def from_row(cls, r: DbRow) -> ThreadRow:
        try:
            raw_artifacts = r["artifacts"]
        except (KeyError, IndexError):
            raw_artifacts = None
        try:
            conversation_mode = r["conversation_mode"]
        except (KeyError, IndexError):
            conversation_mode = None
        try:
            pending_plan_path = r["pending_plan_path"]
        except (KeyError, IndexError):
            pending_plan_path = None
        try:
            hitl_policy = r["hitl_policy"]
        except (KeyError, IndexError):
            hitl_policy = None
        try:
            contributed = bool(r["contributed"])
        except (KeyError, IndexError):
            contributed = False
        return cls(
            id=r["id"],
            thread_id=r["thread_id"],
            agent_id=r["agent_id"],
            user_id=r["user_id"],
            channel_type=r["channel_type"],
            session_key=r["session_key"],
            title=r["title"],
            last_active=r["last_active"],
            created_at=r["created_at"],
            pinned=bool(r["pinned"]),
            model_ref=r["model_ref"],
            reasoning_mode=r["reasoning_mode"],
            reasoning_effort=r["reasoning_effort"],
            artifacts=tuple(parse_thread_artifacts(raw_artifacts)),
            conversation_mode=str(conversation_mode) if conversation_mode else None,
            pending_plan_path=str(pending_plan_path) if pending_plan_path else None,
            hitl_policy=str(hitl_policy) if hitl_policy else None,
            contributed=contributed,
        )


@dataclass(frozen=True)
class AdminConversationSummary:
    """Scope-wide roll-up shown above the admin conversation list."""

    conversations: int = 0
    active_users: int = 0
    experts: int = 0
    messages: int = 0
    user_messages: int = 0
    assistant_messages: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    model_calls: int = 0
    turns: int = 0


def _like_contains(value: str) -> str:
    """Build a ``LIKE`` pattern that treats ``%``, ``_`` and ``\\`` literally."""
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def clip_thread_title(title: str, *, max_len: int = 40) -> str:
    """Bound stored thread titles; longer names end with an ellipsis.

    Whitespace is collapsed so auto-titles from multi-line messages stay tidy.
    Exact-length titles (no longer source) are kept without forcing ``…``.
    """
    text = " ".join((title or "").split())
    if not text:
        return ""
    if max_len <= 1:
        return "…"
    if len(text) <= max_len:
        return text
    return f"{text[: max_len - 1].rstrip()}…"


def repair_legacy_thread_title(title: str | None, *, max_len: int = 40) -> str | None:
    """Rewrite hard-cut titles that hit the cap without an ellipsis.

    Pre-clipping storage truncated at ``max_len`` with no ``…``. New writes
    from :func:`clip_thread_title` always end with ``…`` when shortened.
    Title-repair migration and optional repo helpers use this.

    Legitimate full-length titles of exactly ``max_len`` without ellipsis are
    indistinguishable and get the same rewrite once during migration — rare.
    """
    if title is None:
        return None
    text = " ".join(title.split())
    if not text:
        return None
    if text.endswith("…") or text.endswith("..."):
        fixed = clip_thread_title(text, max_len=max_len)
        return fixed or None
    if len(text) == max_len:
        return f"{text[: max_len - 1].rstrip()}…"
    fixed = clip_thread_title(text, max_len=max_len)
    return fixed or None


def repair_all_legacy_thread_titles(db: DatabasePool) -> int:
    """Persist :func:`repair_legacy_thread_title` for every row. Returns update count."""
    updated = 0
    with db.transaction() as conn:
        rows = conn.execute(
            "SELECT thread_id, title FROM threads WHERE title IS NOT NULL"
        ).fetchall()
        for r in rows:
            thread_id = str(r["thread_id"])
            title = r["title"]
            fixed = repair_legacy_thread_title(title if isinstance(title, str) else str(title))
            if fixed is not None and fixed != title:
                conn.execute(
                    "UPDATE threads SET title = ? WHERE thread_id = ?",
                    (fixed, thread_id),
                )
                updated += 1
    return updated


class ThreadRepo:
    def __init__(self, db: DatabasePool) -> None:
        self._db = db

    def insert(
        self,
        *,
        thread_id: str,
        agent_id: str,
        user_id: int,
        channel_type: str,
        session_key: str,
        title: str | None = None,
        last_active: int | None = None,
    ) -> None:
        ts = now_ts()
        with self._db.transaction() as conn:
            conn.execute(
                "INSERT INTO threads(thread_id, agent_id, user_id, channel_type, "
                "session_key, title, last_active, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    thread_id,
                    agent_id,
                    user_id,
                    channel_type,
                    session_key,
                    clip_thread_title(title) if title else None,
                    ts if last_active is None else last_active,
                    ts,
                ),
            )
            conn.execute(
                "INSERT INTO thread_history_projection(thread_id, status, updated_at, error) "
                "VALUES (?, 'ready', ?, NULL) ON CONFLICT(thread_id) DO NOTHING",
                (thread_id, ts),
            )

    def get(self, thread_id: str) -> ThreadRow | None:
        with self._db.connect() as conn:
            r = conn.execute("SELECT * FROM threads WHERE thread_id = ?", (thread_id,)).fetchone()
        return ThreadRow.from_row(r) if r else None

    def list_ids_for_agent(self, agent_id: str) -> set[str]:
        """Every thread id stored for ``agent_id``, with no row cap."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT thread_id FROM threads WHERE agent_id = ?",
                (agent_id,),
            ).fetchall()
        return {str(row["thread_id"]) for row in rows}

    def list_for_user(self, user_id: int) -> list[tuple[str, str]]:
        """``(agent_id, thread_id)`` pairs owned by ``user_id``."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT agent_id, thread_id FROM threads WHERE user_id = ?",
                (user_id,),
            ).fetchall()
        return [(str(row["agent_id"]), str(row["thread_id"])) for row in rows]

    def latest_user_activity(self, agent_id: str, *, user_id: int | None = None) -> int | None:
        """Latest thread touch for ``agent_id``, ignoring empty threads.

        ``last_active`` of 0 means the thread has no turns yet. Proactive care
        uses this as the idle clock; the scheduler separately ignores a touch
        that is only our own care push.
        """
        sql = "SELECT MAX(last_active) FROM threads WHERE agent_id = ? AND last_active > 0"
        params: list[object] = [agent_id]
        if user_id is not None:
            sql += " AND user_id = ?"
            params.append(user_id)
        with self._db.connect() as conn:
            row = conn.execute(sql, params).fetchone()
        if row is None or row[0] is None:
            return None
        return int(row[0])

    def latest_activity_by_agent(self, user_id: int, agent_ids: list[str]) -> dict[str, int]:
        """Latest own-thread touch per agent.

        ``last_active`` of 0 means the thread has no turns yet, so those rows
        are ignored. Another user's threads on a shared expert do not count.
        """
        if not agent_ids:
            return {}
        placeholders = sql_in_placeholders(len(agent_ids))
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT agent_id, MAX(last_active) AS last_active FROM threads "
                f"WHERE user_id = ? AND last_active > 0 AND agent_id IN ({placeholders}) "
                "GROUP BY agent_id",
                (user_id, *agent_ids),
            ).fetchall()
        return {str(row["agent_id"]): int(row["last_active"]) for row in rows}

    def list_by_agent(self, *, agent_id: str, limit: int = 50) -> list[ThreadRow]:
        # last_active=0 is "no turns yet" (has_messages sentinel). Fall back to
        # created_at so brand-new empty threads sort to the top of the sidebar
        # instead of sinking below every previously active chat.
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM threads WHERE agent_id = ? "
                "ORDER BY pinned DESC, "
                "CASE WHEN last_active > 0 THEN last_active ELSE created_at END DESC, "
                "thread_id DESC LIMIT ?",
                (agent_id, limit),
            ).fetchall()
        return map_rows(rows, ThreadRow)

    def list_by_agent_user(
        self, *, agent_id: str, user_id: int, limit: int = 50
    ) -> list[ThreadRow]:
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM threads WHERE agent_id = ? AND user_id = ? "
                "ORDER BY pinned DESC, "
                "CASE WHEN last_active > 0 THEN last_active ELSE created_at END DESC, "
                "thread_id DESC LIMIT ?",
                (agent_id, user_id, limit),
            ).fetchall()
        return map_rows(rows, ThreadRow)

    def list_visible(
        self,
        *,
        agent_id: str,
        user_id: int,
        limit: int = 50,
        channel_type: str | None = None,
        exclude_channel_type: str | None = None,
    ) -> list[ThreadRow]:
        """Own threads plus conversations contributed to this shared expert.

        ``channel_type`` isolates a dedicated surface (e.g. the company-context
        AI writer) from the normal chat history; ``exclude_channel_type`` keeps
        that surface out of the regular list.
        """
        clauses = ["agent_id = ?", "(user_id = ? OR contributed = 1)"]
        params: list[object] = [agent_id, user_id]
        if channel_type:
            clauses.append("channel_type = ?")
            params.append(channel_type)
        if exclude_channel_type:
            clauses.append("channel_type != ?")
            params.append(exclude_channel_type)
        params.append(limit)
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM threads WHERE " + " AND ".join(clauses) + " ORDER BY pinned DESC, "
                "CASE WHEN last_active > 0 THEN last_active ELSE created_at END DESC, "
                "thread_id DESC LIMIT ?",
                tuple(params),
            ).fetchall()
        return map_rows(rows, ThreadRow)

    def _admin_where(
        self,
        *,
        user_id: int | None,
        agent_id: str | None,
        channel_type: str | None,
        start_ts: int | None,
        end_ts: int | None,
        keyword: str | None,
    ) -> tuple[str, list[object]]:
        """Filters shared by the admin list, its roll-up and the Excel export."""
        clauses = ["t.last_active > 0"]
        params: list[object] = []
        if user_id is not None:
            clauses.append("t.user_id = ?")
            params.append(int(user_id))
        if agent_id:
            clauses.append("t.agent_id = ?")
            params.append(agent_id)
        if channel_type:
            clauses.append("t.channel_type = ?")
            params.append(channel_type)
        if start_ts is not None:
            clauses.append("t.last_active >= ?")
            params.append(int(start_ts))
        if end_ts is not None:
            clauses.append("t.last_active < ?")
            params.append(int(end_ts))
        if keyword and keyword.strip():
            pattern = _like_contains(keyword.strip())
            clauses.append(
                "(LOWER(COALESCE(t.title, '')) LIKE LOWER(?) ESCAPE '\\' "
                "OR EXISTS ("
                "SELECT 1 FROM thread_messages m "
                "WHERE m.thread_id = t.thread_id "
                "AND LOWER(m.message_json) LIKE LOWER(?) ESCAPE '\\'"
                "))"
            )
            params.extend([pattern, pattern])
        return " AND ".join(clauses), params

    def list_admin(
        self,
        *,
        user_id: int | None = None,
        agent_id: str | None = None,
        channel_type: str | None = None,
        start_ts: int | None = None,
        end_ts: int | None = None,
        keyword: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[ThreadRow], int]:
        """One page of conversations across every user (admin console).

        Empty threads (``last_active = 0``) are excluded: a usage audit is about
        conversations that actually had a turn. ``keyword`` matches the title or
        any projected message body — an intentional full scan for admin search.
        """
        where_sql, params = self._admin_where(
            user_id=user_id,
            agent_id=agent_id,
            channel_type=channel_type,
            start_ts=start_ts,
            end_ts=end_ts,
            keyword=keyword,
        )
        with self._db.connect() as conn:
            total_row = conn.execute(
                f"SELECT COUNT(*) AS total FROM threads t WHERE {where_sql}",  # noqa: S608 - clauses are fixed
                tuple(params),
            ).fetchone()
            rows = conn.execute(
                f"SELECT t.* FROM threads t WHERE {where_sql} "  # noqa: S608 - clauses are fixed
                "ORDER BY t.last_active DESC, t.thread_id DESC LIMIT ? OFFSET ?",
                (*params, max(1, int(limit)), max(0, int(offset))),
            ).fetchall()
        total = int(total_row["total"]) if total_row is not None else 0
        return map_rows(rows, ThreadRow), total

    def summarize_admin(
        self,
        *,
        user_id: int | None = None,
        agent_id: str | None = None,
        channel_type: str | None = None,
        start_ts: int | None = None,
        end_ts: int | None = None,
        keyword: str | None = None,
    ) -> AdminConversationSummary:
        """Roll-up over the same filter scope as :meth:`list_admin`."""
        where_sql, params = self._admin_where(
            user_id=user_id,
            agent_id=agent_id,
            channel_type=channel_type,
            start_ts=start_ts,
            end_ts=end_ts,
            keyword=keyword,
        )
        with self._db.connect() as conn:
            counts = conn.execute(
                f"SELECT COUNT(*) AS conversations, "
                f"COUNT(DISTINCT t.user_id) AS active_users, "
                f"COUNT(DISTINCT t.agent_id) AS experts "
                f"FROM threads t WHERE {where_sql}",  # noqa: S608 - clauses are fixed
                tuple(params),
            ).fetchone()
            messages = conn.execute(
                f"SELECT COUNT(*) AS messages, "
                f"COALESCE(SUM(CASE WHEN m.role IN ('human', 'user') THEN 1 ELSE 0 END), 0) "
                f"AS user_messages, "
                f"COALESCE(SUM(CASE WHEN m.role IN ('ai', 'assistant') THEN 1 ELSE 0 END), 0) "
                f"AS assistant_messages "
                f"FROM thread_messages m WHERE EXISTS ("
                f"SELECT 1 FROM threads t WHERE t.thread_id = m.thread_id AND {where_sql}"
                f")",  # noqa: S608 - clauses are fixed
                tuple(params),
            ).fetchone()
            usage = conn.execute(
                f"SELECT COALESCE(SUM(u.input_tokens), 0) AS input_tokens, "
                f"COALESCE(SUM(u.output_tokens), 0) AS output_tokens, "
                f"COALESCE(SUM(u.total_tokens), 0) AS total_tokens, "
                f"COALESCE(SUM(u.model_calls), 0) AS model_calls, "
                f"COUNT(*) AS turns "
                f"FROM usage_log u WHERE EXISTS ("
                f"SELECT 1 FROM threads t WHERE t.thread_id = u.thread_id AND {where_sql}"
                f")",  # noqa: S608 - clauses are fixed
                tuple(params),
            ).fetchone()
        return AdminConversationSummary(
            conversations=int(counts["conversations"]) if counts else 0,
            active_users=int(counts["active_users"]) if counts else 0,
            experts=int(counts["experts"]) if counts else 0,
            messages=int(messages["messages"]) if messages else 0,
            user_messages=int(messages["user_messages"]) if messages else 0,
            assistant_messages=int(messages["assistant_messages"]) if messages else 0,
            input_tokens=int(usage["input_tokens"]) if usage else 0,
            output_tokens=int(usage["output_tokens"]) if usage else 0,
            total_tokens=int(usage["total_tokens"]) if usage else 0,
            model_calls=int(usage["model_calls"]) if usage else 0,
            turns=int(usage["turns"]) if usage else 0,
        )

    def distinct_channel_types(self) -> list[str]:
        """Channel kinds that have at least one used conversation."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT DISTINCT channel_type FROM threads "
                "WHERE last_active > 0 ORDER BY channel_type"
            ).fetchall()
        return [str(row["channel_type"]) for row in rows if row["channel_type"]]

    def set_contributed(self, thread_id: str, contributed: bool) -> None:
        with self._db.transaction() as conn:
            conn.execute(
                "UPDATE threads SET contributed = ? WHERE thread_id = ?",
                (bool_int(contributed), thread_id),
            )

    def list_by_session(self, *, session_key: str, limit: int = 50) -> list[ThreadRow]:
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM threads WHERE session_key = ? "
                "ORDER BY "
                "CASE WHEN last_active > 0 THEN last_active ELSE created_at END DESC, "
                "thread_id DESC LIMIT ?",
                (session_key, limit),
            ).fetchall()
        return map_rows(rows, ThreadRow)

    def latest_active_for_session(self, *, session_key: str) -> ThreadRow | None:
        """Newest conversation on this channel session that already has a turn.

        ``last_active`` of 0 is an empty thread. A blank chat created later must
        not hide the conversation the user last spoke in.
        """
        with self._db.connect() as conn:
            row = conn.execute(
                "SELECT * FROM threads WHERE session_key = ? AND last_active > 0 "
                "ORDER BY last_active DESC, thread_id DESC LIMIT 1",
                (session_key,),
            ).fetchone()
        return ThreadRow.from_row(row) if row else None

    def set_title_if_null(self, thread_id: str, title: str) -> None:
        with self._db.transaction() as conn:
            conn.execute(
                "UPDATE threads SET title = ? WHERE thread_id = ? AND title IS NULL",
                (clip_thread_title(title), thread_id),
            )

    def update_title(self, thread_id: str, title: str) -> None:
        with self._db.transaction() as conn:
            conn.execute(
                "UPDATE threads SET title = ? WHERE thread_id = ?",
                (clip_thread_title(title), thread_id),
            )

    def set_pinned(self, thread_id: str, pinned: bool) -> None:
        with self._db.transaction() as conn:
            conn.execute(
                "UPDATE threads SET pinned = ? WHERE thread_id = ?",
                (bool_int(pinned), thread_id),
            )

    def update_composer(
        self,
        thread_id: str,
        *,
        model_ref: str | None | object = ...,
        reasoning_mode: str | None | object = ...,
        reasoning_effort: str | None | object = ...,
        conversation_mode: str | None | object = ...,
        pending_plan_path: str | None | object = ...,
        hitl_policy: str | None | object = ...,
    ) -> None:
        fields: list[str] = []
        params: list[object] = []
        for column, value in (
            ("model_ref", model_ref),
            ("reasoning_mode", reasoning_mode),
            ("reasoning_effort", reasoning_effort),
            ("conversation_mode", conversation_mode),
            ("pending_plan_path", pending_plan_path),
            ("hitl_policy", hitl_policy),
        ):
            if value is ...:
                continue
            fields.append(f"{column} = ?")
            params.append(value)
        if not fields:
            return
        params.append(thread_id)
        with self._db.transaction() as conn:
            conn.execute(
                f"UPDATE threads SET {', '.join(fields)} WHERE thread_id = ?",
                params,
            )

    def touch_last_active(self, thread_id: str) -> None:
        with self._db.transaction() as conn:
            conn.execute(
                "UPDATE threads SET last_active = ? WHERE thread_id = ?",
                (now_ts(), thread_id),
            )

    def append_artifacts(
        self,
        thread_id: str,
        paths: Sequence[str],
        *,
        agent_id: str = "",
    ) -> None:
        aid = (agent_id or "").strip()
        incoming = [
            ThreadArtifact(path=p.strip(), agent_id=aid)
            for p in paths
            if isinstance(p, str) and p.strip()
        ]
        if not incoming:
            return
        with self._db.transaction() as conn:
            row = conn.execute(
                "SELECT artifacts FROM threads WHERE thread_id = ?",
                (thread_id,),
            ).fetchone()
            if row is None:
                return
            current = parse_thread_artifacts(row["artifacts"])
            merged = merge_thread_artifacts(current, incoming)
            if merged == current:
                return
            conn.execute(
                "UPDATE threads SET artifacts = ? WHERE thread_id = ?",
                (
                    json.dumps(serialize_thread_artifacts(merged), ensure_ascii=False),
                    thread_id,
                ),
            )

    def delete(self, thread_id: str) -> None:
        with self._db.transaction() as conn:
            conn.execute("DELETE FROM threads WHERE thread_id = ?", (thread_id,))
