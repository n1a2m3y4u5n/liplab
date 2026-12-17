"""key_ring table and the per-request KeyRing that wraps, caches and destroys DEKs."""
from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import LargeBinary, String, UniqueConstraint, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base, IdMixin, TimestampMixin, UTCDateTime
from ..ids import utcnow
from .crypto import (
    CryptoError,
    KeyDestroyed,
    KeyProvider,
    decrypt_field,
    encrypt_field,
    field_aad,
    new_dek,
    unwrap_dek,
    wrap_dek,
)

OWNER_USER = "user"
OWNER_LEARNER = "learner"
OWNER_TICKET = "ticket"
OWNER_ATTACHMENT = "attachment"
OWNER_FEEDBACK = "feedback"


class KeyRingEntry(Base, IdMixin, TimestampMixin):
    __tablename__ = "key_ring"
    __table_args__ = (UniqueConstraint("owner_type", "owner_id"),)

    owner_type: Mapped[str] = mapped_column(String(16))
    owner_id: Mapped[uuid.UUID] = mapped_column()
    dek_wrapped: Mapped[bytes | None] = mapped_column(LargeBinary(128), nullable=True)
    kek_version: Mapped[str | None] = mapped_column(String(16), nullable=True)
    destroyed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class KeyRing:
    """Bound to one DB session. Unwrapped DEKs are cached only for the lifetime of this object (one request)."""

    def __init__(self, db: AsyncSession, provider: KeyProvider) -> None:
        self.db = db
        self.provider = provider
        self._cache: dict[tuple[str, uuid.UUID], bytes] = {}

    async def create(self, owner_type: str, owner_id: uuid.UUID) -> bytes:
        dek = new_dek()
        wrapped, version = wrap_dek(self.provider, dek, owner_type, str(owner_id))
        self.db.add(KeyRingEntry(owner_type=owner_type, owner_id=owner_id, dek_wrapped=wrapped, kek_version=version))
        self._cache[(owner_type, owner_id)] = dek
        return dek

    async def get(self, owner_type: str, owner_id: uuid.UUID) -> bytes:
        cached = self._cache.get((owner_type, owner_id))
        if cached is not None:
            return cached
        row = await self._row(owner_type, owner_id)
        if row is None:
            raise CryptoError("no key for owner")
        if row.destroyed_at is not None or row.dek_wrapped is None or row.kek_version is None:
            raise KeyDestroyed("key destroyed")
        dek = unwrap_dek(self.provider, row.dek_wrapped, row.kek_version, owner_type, str(owner_id))
        self._cache[(owner_type, owner_id)] = dek
        return dek

    async def get_or_create(self, owner_type: str, owner_id: uuid.UUID) -> bytes:
        row = await self._row(owner_type, owner_id)
        if row is None and (owner_type, owner_id) not in self._cache:
            return await self.create(owner_type, owner_id)
        return await self.get(owner_type, owner_id)

    async def destroy(self, owner_type: str, owner_id: uuid.UUID) -> bool:
        """Crypto-shred: drop the wrapped DEK. Every ciphertext under it (including backups) becomes unreadable."""
        self._cache.pop((owner_type, owner_id), None)
        row = await self._row(owner_type, owner_id)
        if row is None or row.destroyed_at is not None:
            return False
        row.dek_wrapped = None
        row.kek_version = None
        row.destroyed_at = utcnow()
        return True

    async def _row(self, owner_type: str, owner_id: uuid.UUID) -> KeyRingEntry | None:
        return (
            await self.db.execute(
                select(KeyRingEntry).where(KeyRingEntry.owner_type == owner_type, KeyRingEntry.owner_id == owner_id)
            )
        ).scalar_one_or_none()

    # ---- field helpers ---------------------------------------------------------------------------------------
    async def seal(self, owner_type: str, owner_id: uuid.UUID, table: str, column: str, row_id: uuid.UUID, value: str) -> str:
        dek = await self.get(owner_type, owner_id)
        return encrypt_field(dek, value.encode("utf-8"), field_aad(table, column, str(row_id)))

    async def open(self, owner_type: str, owner_id: uuid.UUID, table: str, column: str, row_id: uuid.UUID, token: str) -> str:
        dek = await self.get(owner_type, owner_id)
        return decrypt_field(dek, token, field_aad(table, column, str(row_id))).decode("utf-8")

    async def seal_json(self, owner_type: str, owner_id: uuid.UUID, table: str, column: str, row_id: uuid.UUID, value: Any) -> str:
        text = json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        return await self.seal(owner_type, owner_id, table, column, row_id, text)

    async def open_json(self, owner_type: str, owner_id: uuid.UUID, table: str, column: str, row_id: uuid.UUID, token: str) -> Any:
        return json.loads(await self.open(owner_type, owner_id, table, column, row_id, token))


async def rotate_kek(db: AsyncSession, provider: KeyProvider) -> int:
    """Re-wrap every live DEK under the active KEK (§6.4: KEK rotation re-wraps DEKs only). Returns the count."""
    rows = (
        await db.execute(
            select(KeyRingEntry).where(
                KeyRingEntry.destroyed_at.is_(None), KeyRingEntry.kek_version != provider.active_version
            )
        )
    ).scalars().all()
    for row in rows:
        assert row.dek_wrapped is not None and row.kek_version is not None
        dek = unwrap_dek(provider, row.dek_wrapped, row.kek_version, row.owner_type, str(row.owner_id))
        row.dek_wrapped, row.kek_version = wrap_dek(provider, dek, row.owner_type, str(row.owner_id))
    await db.flush()
    return len(rows)
