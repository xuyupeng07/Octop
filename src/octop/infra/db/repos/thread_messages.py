"""Projection rows used by the dashboard history API."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from octop.infra.db.pool import DatabasePool
from octop.infra.db.repos._base import DbRow, now_ts, sql_in_placeholders


@dataclass(frozen=True)
class ThreadMessageInput:
    message_id: str | None
    role: str
    message_json: str
    created_at: int


@dataclass(frozen=True)
class ThreadMessageRow:
    seq: int
    message_id: str | None
    role: str
    message_json: str
    created_at: int

    @classmethod
    def from_row(cls, row: DbRow) -> ThreadMessageRow:
        return cls(
            seq=int(row["seq"]),
            message_id=str(row["message_id"]) if row["message_id"] else None,
            role=str(row["role"]),
            message_json=str(row["message_json"]),
            created_at=int(row["created_at"]),
        )


@dataclass(frozen=True)
class ThreadProjectionCandidate:
    thread_id: str
    status: str


@dataclass(frozen=True)
class ThreadMessageStats:
    """Aggregate used by the admin conversation list (no message bodies)."""

    message_count: int = 0
    user_message_count: int = 0
    assistant_message_count: int = 0
    last_seq: int = 0
    last_role: str = ""
    last_message_json: str = ""


@dataclass(frozen=True)
class ThreadTurnBoundary:
    """First message of one user turn, for admin per-turn analytics."""

    seq: int
    created_at: int


@dataclass(frozen=True)
class ThreadProjectionSummary:
    pending: int = 0
    queued: int = 0
    running: int = 0
    failed: int = 0

    @property
    def remaining(self) -> int:
        return self.pending + self.queued + self.running + self.failed


class ThreadMessageRepo:
    """Keep checkpoint-sized data out of normal dashboard history reads."""

    def __init__(self, db: DatabasePool) -> None:
        self._db = db

    def head(self, thread_id: str) -> int:
        with self._db.connect() as conn:
            row = conn.execute(
                "SELECT COALESCE(MAX(seq),0) FROM thread_messages WHERE thread_id=?", (thread_id,)
            ).fetchone()
        return int(row[0])

    def threads_with_messages(self, thread_ids: Sequence[str]) -> set[str]:
        """Which of *thread_ids* actually have projected messages.

        The dashboard used to infer this from ``title`` / ``last_active``,
        which marks threads that were created and named but never received a
        turn as "has messages" — clicking them opened an empty conversation.
        """
        ids = [tid for tid in thread_ids if tid]
        if not ids:
            return set()
        placeholders = ",".join("?" for _ in ids)
        with self._db.connect() as conn:
            rows = conn.execute(
                f"SELECT DISTINCT thread_id FROM thread_messages "  # noqa: S608 - placeholders only
                f"WHERE thread_id IN ({placeholders})",
                tuple(ids),
            ).fetchall()
        return {str(row[0]) for row in rows}

    def range_rows(self, thread_id: str, start: int, end: int) -> list[ThreadMessageRow]:
        """Read an immutable legacy interval without triggering projection backfill."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT seq,message_id,role,message_json,created_at FROM thread_messages "
                "WHERE thread_id=? AND seq>? AND seq<=? ORDER BY seq",
                (thread_id, start, end),
            ).fetchall()
        return [ThreadMessageRow.from_row(row) for row in rows]

    def projection_status(self, thread_id: str) -> str:
        with self._db.connect() as conn:
            row = conn.execute(
                "SELECT status FROM thread_history_projection WHERE thread_id = ?",
                (thread_id,),
            ).fetchone()
        return str(row["status"]) if row else "pending"

    def mark_projection(
        self,
        thread_id: str,
        status: str,
        *,
        error: str | None = None,
    ) -> None:
        with self._db.transaction() as conn:
            conn.execute(
                "INSERT INTO thread_history_projection(thread_id, status, updated_at, error) "
                "VALUES (?, ?, ?, ?) "
                "ON CONFLICT(thread_id) DO UPDATE SET "
                "status = excluded.status, updated_at = excluded.updated_at, error = excluded.error",
                (thread_id, status, now_ts(), error),
            )

    def migration_summary(self, *, agent_id: str, user_id: int) -> ThreadProjectionSummary:
        """Count legacy threads that still need a history projection."""
        counts = {"pending": 0, "queued": 0, "running": 0, "failed": 0}
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT COALESCE(p.status, 'pending') AS status, COUNT(*) AS total "
                "FROM threads t LEFT JOIN thread_history_projection p "
                "ON p.thread_id = t.thread_id "
                "WHERE t.agent_id = ? AND t.user_id = ? "
                "AND COALESCE(p.status, 'pending') != 'ready' "
                "GROUP BY COALESCE(p.status, 'pending')",
                (agent_id, user_id),
            ).fetchall()
        for row in rows:
            status = str(row["status"])
            if status in counts:
                counts[status] = int(row["total"])
            else:
                counts["pending"] += int(row["total"])
        return ThreadProjectionSummary(**counts)

    def migration_candidates(
        self,
        *,
        agent_id: str,
        user_id: int,
        limit: int,
    ) -> list[ThreadProjectionCandidate]:
        """Return recent legacy threads first without reading checkpoint blobs."""
        if limit <= 0:
            return []
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT t.thread_id, COALESCE(p.status, 'pending') AS status "
                "FROM threads t LEFT JOIN thread_history_projection p "
                "ON p.thread_id = t.thread_id "
                "WHERE t.agent_id = ? AND t.user_id = ? "
                "AND COALESCE(p.status, 'pending') != 'ready' "
                "ORDER BY t.last_active DESC, t.thread_id DESC LIMIT ?",
                (agent_id, user_id, limit),
            ).fetchall()
        return [
            ThreadProjectionCandidate(thread_id=str(row["thread_id"]), status=str(row["status"]))
            for row in rows
        ]

    def migration_active_thread_ids(self, *, agent_id: str, user_id: int) -> list[str]:
        """Persisted queued/running IDs, used to distinguish live work from restart residue."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT t.thread_id FROM threads t "
                "JOIN thread_history_projection p ON p.thread_id = t.thread_id "
                "WHERE t.agent_id = ? AND t.user_id = ? "
                "AND p.status IN ('queued', 'running')",
                (agent_id, user_id),
            ).fetchall()
        return [str(row["thread_id"]) for row in rows]

    def page(
        self,
        thread_id: str,
        *,
        limit: int,
        offset: int = 0,
    ) -> tuple[list[ThreadMessageRow], bool]:
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT seq, message_id, role, message_json, created_at "
                "FROM thread_messages WHERE thread_id = ? "
                "ORDER BY seq DESC LIMIT ? OFFSET ?",
                (thread_id, limit + 1, max(0, offset)),
            ).fetchall()
        has_more = len(rows) > limit
        page = [ThreadMessageRow.from_row(row) for row in rows[:limit]]
        page.reverse()
        return page, has_more

    def page_before(
        self,
        thread_id: str,
        *,
        before_seq: int | None,
        limit: int,
    ) -> tuple[list[ThreadMessageRow], bool]:
        """Stable cursor page for the admin transcript (older messages first).

        Returns the newest ``limit`` messages strictly older than ``before_seq``
        in chronological order, plus whether still older rows remain.
        """
        where = "thread_id = ?"
        params: list[object] = [thread_id]
        if before_seq is not None:
            where += " AND seq < ?"
            params.append(int(before_seq))
        with self._db.connect() as conn:
            rows = conn.execute(
                f"SELECT seq, message_id, role, message_json, created_at "  # noqa: S608 - fixed column list
                f"FROM thread_messages WHERE {where} "
                "ORDER BY seq DESC LIMIT ?",
                [*params, limit + 1],
            ).fetchall()
        has_more = len(rows) > limit
        page = [ThreadMessageRow.from_row(row) for row in rows[:limit]]
        page.reverse()
        return page, has_more

    def all_rows(self, thread_id: str) -> list[ThreadMessageRow]:
        """Every projected message for one thread, oldest first (Excel export)."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT seq, message_id, role, message_json, created_at "
                "FROM thread_messages WHERE thread_id = ? ORDER BY seq ASC",
                (thread_id,),
            ).fetchall()
        return [ThreadMessageRow.from_row(row) for row in rows]

    def stats_for_threads(
        self,
        thread_ids: Sequence[str],
    ) -> dict[str, ThreadMessageStats]:
        """Batch message counts and last-message preview data for the list view."""
        ids = [thread_id for thread_id in thread_ids if thread_id]
        if not ids:
            return {}
        placeholders = sql_in_placeholders(len(ids))
        with self._db.connect() as conn:
            aggregates = conn.execute(
                f"""
                SELECT
                    thread_id,
                    COUNT(*) AS message_count,
                    SUM(CASE WHEN role IN ('human', 'user') THEN 1 ELSE 0 END)
                        AS user_message_count,
                    SUM(CASE WHEN role IN ('ai', 'assistant') THEN 1 ELSE 0 END)
                        AS assistant_message_count,
                    COALESCE(MAX(seq), 0) AS last_seq
                FROM thread_messages
                WHERE thread_id IN ({placeholders})
                GROUP BY thread_id
                """,  # noqa: S608 - placeholders only
                tuple(ids),
            ).fetchall()
            latest = conn.execute(
                f"""
                SELECT m.thread_id, m.role, m.message_json
                FROM thread_messages m
                JOIN (
                    SELECT thread_id, MAX(seq) AS max_seq
                    FROM thread_messages
                    WHERE thread_id IN ({placeholders})
                    GROUP BY thread_id
                ) newest
                ON newest.thread_id = m.thread_id AND newest.max_seq = m.seq
                """,  # noqa: S608 - placeholders only
                tuple(ids),
            ).fetchall()
        by_id = {str(row["thread_id"]): row for row in aggregates}
        last_by_id = {str(row["thread_id"]): row for row in latest}
        out: dict[str, ThreadMessageStats] = {}
        for thread_id in ids:
            agg = by_id.get(thread_id)
            if agg is None:
                continue
            last = last_by_id.get(thread_id)
            out[thread_id] = ThreadMessageStats(
                message_count=int(agg["message_count"]),
                user_message_count=int(agg["user_message_count"]),
                assistant_message_count=int(agg["assistant_message_count"]),
                last_seq=int(agg["last_seq"]),
                last_role=str(last["role"]) if last is not None else "",
                last_message_json=str(last["message_json"]) if last is not None else "",
            )
        return out

    def statuses_for_threads(self, thread_ids: Sequence[str]) -> dict[str, str]:
        """Projection status per thread; missing rows mean legacy ``pending``."""
        ids = [thread_id for thread_id in thread_ids if thread_id]
        if not ids:
            return {}
        placeholders = sql_in_placeholders(len(ids))
        with self._db.connect() as conn:
            rows = conn.execute(
                f"SELECT thread_id, status FROM thread_history_projection "  # noqa: S608 - placeholders only
                f"WHERE thread_id IN ({placeholders})",
                tuple(ids),
            ).fetchall()
        return {str(row["thread_id"]): str(row["status"]) for row in rows}

    def user_turns(self, thread_id: str) -> list[ThreadTurnBoundary]:
        """User-message boundaries for per-turn admin analytics (no JSON reads)."""
        with self._db.connect() as conn:
            rows = conn.execute(
                "SELECT seq, created_at FROM thread_messages "
                "WHERE thread_id = ? AND role IN ('human', 'user') ORDER BY seq ASC",
                (thread_id,),
            ).fetchall()
        return [
            ThreadTurnBoundary(seq=int(row["seq"]), created_at=int(row["created_at"]))
            for row in rows
        ]

    def append_if_ready(
        self,
        thread_id: str,
        messages: Sequence[ThreadMessageInput],
    ) -> int:
        """Append one completed turn. Pending legacy threads wait for backfill."""
        if not messages:
            return 0
        inserted = 0
        with self._db.transaction() as conn:
            state = conn.execute(
                "SELECT status FROM thread_history_projection WHERE thread_id = ?",
                (thread_id,),
            ).fetchone()
            if state is None or str(state["status"]) != "ready":
                return 0
            if self._db.dialect == "postgresql":
                conn.execute(
                    "SELECT thread_id FROM threads WHERE thread_id = ? FOR UPDATE",
                    (thread_id,),
                ).fetchone()
            row = conn.execute(
                "SELECT COALESCE(MAX(seq), 0) AS max_seq FROM thread_messages WHERE thread_id = ?",
                (thread_id,),
            ).fetchone()
            seq = int(row["max_seq"]) if row else 0
            for message in messages:
                if message.message_id:
                    duplicate = conn.execute(
                        "SELECT 1 FROM thread_messages WHERE thread_id = ? AND message_id = ?",
                        (thread_id, message.message_id),
                    ).fetchone()
                    if duplicate is not None:
                        continue
                seq += 1
                conn.execute(
                    "INSERT INTO thread_messages("
                    "thread_id, seq, message_id, role, message_json, created_at"
                    ") VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        thread_id,
                        seq,
                        message.message_id,
                        message.role,
                        message.message_json,
                        message.created_at,
                    ),
                )
                inserted += 1
        return inserted

    def replace_all(
        self,
        thread_id: str,
        messages: Sequence[ThreadMessageInput],
    ) -> int:
        """Publish a decoded legacy checkpoint using short write batches.

        Readers are gated by ``status != ready``, so the batches stay invisible
        without holding SQLite's writer lock for the entire transcript.
        """
        with self._db.transaction() as conn:
            if self._db.dialect == "postgresql":
                conn.execute(
                    "SELECT thread_id FROM threads WHERE thread_id = ? FOR UPDATE",
                    (thread_id,),
                ).fetchone()
            conn.execute("DELETE FROM thread_messages WHERE thread_id = ?", (thread_id,))
        batch_size = 200
        for start in range(0, len(messages), batch_size):
            with self._db.transaction() as conn:
                for index, message in enumerate(messages[start : start + batch_size], start=start):
                    conn.execute(
                        "INSERT INTO thread_messages("
                        "thread_id, seq, message_id, role, message_json, created_at"
                        ") VALUES (?, ?, ?, ?, ?, ?)",
                        (
                            thread_id,
                            index + 1,
                            message.message_id,
                            message.role,
                            message.message_json,
                            message.created_at,
                        ),
                    )
        self.mark_projection(thread_id, "ready")
        return len(messages)
