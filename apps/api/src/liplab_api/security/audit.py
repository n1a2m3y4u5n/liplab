"""Hash-chained audit log (05-architecture §6.5).

Each row stores ``prev_hash`` and ``hash = sha256(prev_hash | canonical(row))``; editing or deleting a row breaks the
chain, which ``verify_chain`` detects. Rows hold ids and an HMAC of the IP only, never emails or health values.
Writes go through one asyncio lock per process; a multi-instance Postgres deployment should take an advisory lock.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Index, String, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base, IdMixin, JSONType, UTCDateTime
from ..ids import utcnow, uuid7
from .crypto import keyed_hash

GENESIS = "0" * 64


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
    prev_hash: Mapped[str] = mapped_column(String(64))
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
        async with self._lock, self._sessionmaker() as db:
            last = (
                await db.execute(select(AuditLog.hash).order_by(AuditLog.ts.desc(), AuditLog.id.desc()).limit(1))
            ).scalar_one_or_none()
            entry = AuditLog(
                id=uuid7(),
                ts=utcnow(),
                actor_id=actor_id,
                action=action,
                target=target,
                learner_id=learner_id,
                ip_hmac=ip_hmac,
                outcome=outcome,
                detail=detail,
                prev_hash=last or GENESIS,
            )
            entry.hash = _digest(entry.prev_hash, _row_fields(entry))
            db.add(entry)
            await db.commit()


async def verify_chain(db: AsyncSession) -> tuple[bool, int]:
    """Walk the chain in order. Returns (intact, rows_checked)."""
    rows = (await db.execute(select(AuditLog).order_by(AuditLog.ts, AuditLog.id))).scalars().all()
    prev = GENESIS
    for n, row in enumerate(rows):
        if row.prev_hash != prev or row.hash != _digest(prev, _row_fields(row)):
            return False, n
        prev = row.hash
    return True, len(rows)
