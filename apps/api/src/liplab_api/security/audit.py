"""Hash-chained audit log (05-architecture §6.5).

Each row stores ``prev_hash`` and ``hash = sha256(prev_hash | canonical(row))``; editing or deleting a row breaks the
chain, which ``verify_chain`` detects. Rows hold ids and an HMAC of the IP only, never emails or health values.

Several processes may write (security review M3): ``prev_hash`` is UNIQUE, so two writers that read the same head
cannot both append to it; the loser re-reads the head and tries again. Postgres also takes a transaction-scoped
advisory lock first, so writers queue instead of retrying. Within one process an asyncio lock keeps it cheap. A row's
``ts`` is never earlier than its predecessor's, so ordering by ``(ts, id)`` is chain order.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import uuid
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Index, String, select, text
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base, IdMixin, JSONType, UTCDateTime
from ..ids import utcnow, uuid7
from .crypto import keyed_hash

GENESIS = "0" * 64
ADVISORY_LOCK_KEY = 0x4C49504C4142  # 'LIPLAB': one chain, one lock (Postgres only)
MAX_TRIES = 50


class AuditLog(Base, IdMixin):
    __tablename__ = "audit_log"
    __table_args__ = (Index(None, "actor_id", "ts"),)

    ts: Mapped[datetime] = mapped_column(UTCDateTime(), index=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    action: Mapped[str] = mapped_column(String(48))
    target: Mapped[str | None] = mapped_column(String(80), nullable=True)
    learner_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    ip_hmac: Mapped[str | None] = mapped_column(String(64), nullable=True)
    outcome: Mapped[str] = mapped_column(String(16))
    detail: Mapped[dict[str, Any] | None] = mapped_column(JSONType, nullable=True)
    prev_hash: Mapped[str] = mapped_column(String(64), unique=True)  # one successor per row: the chain can't fork
    hash: Mapped[str] = mapped_column(String(64), unique=True)


def _digest(prev_hash: str, row: dict[str, Any]) -> str:
    canonical = json.dumps(row, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)
    return hashlib.sha256((prev_hash + "|" + canonical).encode()).hexdigest()


def _row_fields(entry: AuditLog) -> dict[str, Any]:
    return {
        "id": str(entry.id),
        "ts": entry.ts.isoformat(timespec="microseconds"),
        "actor_id": str(entry.actor_id) if entry.actor_id else None,
        "action": entry.action,
        "target": entry.target,
        "learner_id": str(entry.learner_id) if entry.learner_id else None,
        "ip_hmac": entry.ip_hmac,
        "outcome": entry.outcome,
        "detail": entry.detail,
    }


class AuditWriter:
    def __init__(self, sessionmaker: async_sessionmaker[AsyncSession], ip_key: bytes) -> None:
        self._sessionmaker = sessionmaker
        self._ip_key = ip_key
        self._lock = asyncio.Lock()

    async def write(
        self,
        action: str,
        *,
        outcome: str = "ok",
        actor_id: uuid.UUID | None = None,
        target: str | None = None,
        learner_id: uuid.UUID | None = None,
        ip: str | None = None,
        detail: dict[str, Any] | None = None,
    ) -> None:
        ip_hmac = keyed_hash(self._ip_key, ip) if ip else None
        async with self._lock:
            for attempt in range(MAX_TRIES):
                async with self._sessionmaker() as db:
                    if db.get_bind().dialect.name == "postgresql":
                        await db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": ADVISORY_LOCK_KEY})
                    head = (
                        await db.execute(
                            select(AuditLog.hash, AuditLog.ts).order_by(AuditLog.ts.desc(), AuditLog.id.desc()).limit(1)
                        )
                    ).first()
                    now = utcnow()
                    entry = AuditLog(
                        id=uuid7(),
                        ts=max(now, head.ts + timedelta(microseconds=1)) if head else now,
                        actor_id=actor_id,
                        action=action,
                        target=target,
                        learner_id=learner_id,
                        ip_hmac=ip_hmac,
                        outcome=outcome,
                        detail=detail,
                        prev_hash=head.hash if head else GENESIS,
                    )
                    entry.hash = _digest(entry.prev_hash, _row_fields(entry))
                    db.add(entry)
                    try:
                        await db.commit()
                        return
                    except IntegrityError:  # another process appended to the same head first
                        await db.rollback()
                    except OperationalError as e:
                        # SQLite (WAL): two writers that both read the head cannot both upgrade to a write lock; the
                        # loser gets SQLITE_BUSY at once, whatever busy_timeout says. Same remedy as a lost race.
                        if db.get_bind().dialect.name != "sqlite" or "locked" not in str(e):
                            raise
                        await db.rollback()
                await asyncio.sleep(0.002 * (attempt + 1))
            raise RuntimeError("audit log: could not append after several tries")


async def verify_chain(db: AsyncSession) -> tuple[bool, int]:
    """Walk the chain in order. Returns (intact, rows_checked).

    After retention deleted the oldest rows (jobs/retention.py), the first row left points at a deleted one. That start
    is accepted only when a later ``audit.prune`` row (itself part of the chain) names exactly that hash as its anchor."""
    rows = (await db.execute(select(AuditLog).order_by(AuditLog.ts, AuditLog.id))).scalars().all()
    prev = GENESIS
    if rows and rows[0].prev_hash != GENESIS:
        anchors = {(r.detail or {}).get("anchor") for r in rows if r.action == "audit.prune"}
        if rows[0].prev_hash in anchors:
            prev = rows[0].prev_hash
    for n, row in enumerate(rows):
        if row.prev_hash != prev or row.hash != _digest(prev, _row_fields(row)):
            return False, n
        prev = row.hash
    return True, len(rows)
