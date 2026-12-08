from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, JSONType, TimestampMixin, UTCDateTime


class EntitlementGrant(Base, IdMixin, TimestampMixin):
    """Ledger of plan grants (06-monetization §6.2). Effective entitlements = union of active grants."""

    __tablename__ = "entitlement_grants"
    __table_args__ = (Index(None, "user_id", "status"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    plan: Mapped[str] = mapped_column(String(16))
    source: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="active")  # active | ended | revoked
    starts_at: Mapped[datetime] = mapped_column(UTCDateTime())
    ends_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class FeatureFlag(Base):
    __tablename__ = "feature_flags"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[Any] = mapped_column(JSONType)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime())


class EntitlementWouldBlock(Base):
    """While beta_all_free is on, count what the free plan would have blocked (§3.1: '막혔을' 횟수만 기록)."""

    __tablename__ = "entitlement_would_block"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    feature: Mapped[str] = mapped_column(String(64), primary_key=True)
    day: Mapped[str] = mapped_column(String(10), primary_key=True)  # KST yyyy-mm-dd
    n: Mapped[int] = mapped_column(Integer, default=0)


class UsageCount(Base):
    """Per-day use of a quota key that has no row of its own to count (e.g. speaking reference scores: the recording
    is never stored, so the count is the only trace). KST day, like EntitlementWouldBlock."""

    __tablename__ = "usage_counts"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    feature: Mapped[str] = mapped_column(String(64), primary_key=True)
    day: Mapped[str] = mapped_column(String(10), primary_key=True)  # KST yyyy-mm-dd
    n: Mapped[int] = mapped_column(Integer, default=0)
