"""Collect structured atoms for the agent-maintained memory documents.

The sync is intentionally one-way (atoms → documents): SQLite remains the
source of truth for machine-recorded facts, while the documents are a bounded,
always-loaded projection plus any hand-written notes outside the auto section.
"""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import Any

from octop.infra.agents.memory.documents import MemoryDocumentItem

STATE_FILE = "memory-documents.json"
MAX_ATOMS = 5000
MAX_CANDIDATES = 10000
MAX_ENTITIES = 10000


def collect_atom_items(memory: Any) -> list[MemoryDocumentItem]:
    """Read non-deprecated atoms with their candidate kind and entity type.

    Two bulk lookups (candidates and entities) avoid one query per atom.
    """
    atoms = memory.list_atoms(include_deprecated=False, limit=MAX_ATOMS)
    candidates = {
        candidate.id: candidate for candidate in memory.list_candidates(limit=MAX_CANDIDATES)
    }
    entities = {entity.id: entity for entity in memory.list_entities(limit=MAX_ENTITIES)}
    items: list[MemoryDocumentItem] = []
    for atom in atoms:
        candidate = candidates.get(atom.candidate_id)
        entity = entities.get(atom.entity_id)
        items.append(
            MemoryDocumentItem(
                atom_id=atom.id,
                assertion=atom.assertion,
                kind=getattr(candidate, "candidate_type", None),
                entity_type=str(getattr(entity, "entity_type", "Fact") or "Fact"),
                importance=str(getattr(atom, "importance", "medium") or "medium"),
                created_at=atom.created_at,
                manual=str(getattr(candidate, "extractor_version", "") or "").startswith("manual/"),
            )
        )
    return items


def items_signature(items: list[MemoryDocumentItem]) -> str:
    """Stable fingerprint of the projected atom set."""
    payload = [
        [
            item.atom_id,
            item.assertion,
            item.kind,
            item.entity_type,
            item.importance,
            item.manual,
            _iso(item.created_at),
        ]
        for item in sorted(items, key=lambda entry: entry.atom_id)
    ]
    return _hash(json.dumps(payload, ensure_ascii=False, sort_keys=True))


def text_hash(text: str) -> str:
    return _hash(text)


def parse_state(raw: bytes | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def build_state(
    *,
    signature: str,
    user_section: str,
    memory_section: str,
    atom_count: int,
    synced_at: datetime,
) -> dict[str, Any]:
    return {
        "version": 1,
        "signature": signature,
        "user_section": text_hash(user_section),
        "memory_section": text_hash(memory_section),
        "atoms": atom_count,
        "synced_at": synced_at.isoformat(),
    }


def serialize_items(items: list[MemoryDocumentItem]) -> list[dict[str, Any]]:
    """JSON-safe representation for the per-user contribution state."""
    return [
        {
            "atom_id": item.atom_id,
            "assertion": item.assertion,
            "kind": item.kind,
            "entity_type": item.entity_type,
            "importance": item.importance,
            "created_at": _iso(item.created_at),
            "manual": item.manual,
        }
        for item in items
    ]


def deserialize_items(rows: Any) -> list[MemoryDocumentItem]:
    """Restore items from the per-user contribution state; skip malformed rows."""
    if not isinstance(rows, list):
        return []
    items: list[MemoryDocumentItem] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        atom_id = row.get("atom_id")
        assertion = row.get("assertion")
        created_at = row.get("created_at")
        if not isinstance(atom_id, str) or not isinstance(assertion, str):
            continue
        moment = _parse_datetime(created_at)
        if moment is None:
            continue
        items.append(
            MemoryDocumentItem(
                atom_id=atom_id,
                assertion=assertion,
                kind=str(row["kind"]) if isinstance(row.get("kind"), str) else None,
                entity_type=str(row.get("entity_type") or "Fact"),
                importance=str(row.get("importance") or "medium"),
                created_at=moment,
                manual=bool(row.get("manual")),
            )
        )
    return items


def _iso(value: datetime) -> str:
    return value.isoformat() if isinstance(value, datetime) else str(value)


def _parse_datetime(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=UTC)


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


__all__ = [
    "MAX_ATOMS",
    "MAX_CANDIDATES",
    "MAX_ENTITIES",
    "STATE_FILE",
    "build_state",
    "collect_atom_items",
    "deserialize_items",
    "items_signature",
    "parse_state",
    "serialize_items",
    "text_hash",
]
