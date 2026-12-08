from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime


class BillingEvent(Base, IdMixin, TimestampMixin):
    """Append-only ledger of provider events (06-monetization §6.3). Each event is applied once per (provider,
    event_key) and its result is written to entitlement_grants. No card data, receipts or raw payloads are kept.

    user_id becomes NULL when the account is deleted: the payment record may have to outlive the account (retention
    under e-commerce law, open legal question 06 §미결 ③) but it no longer points at a person."""

    __tablename__ = "billing_events"
    __table_args__ = (UniqueConstraint("provider", "event_key"), Index(None, "provider", "ref"))

    provider: Mapped[str] = mapped_column(String(16))
    event_key: Mapped[str] = mapped_column(String(128))
    kind: Mapped[str] = mapped_column(String(24))
    ref: Mapped[str] = mapped_column(String(128))  # the provider's subscription / order id
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    plan: Mapped[str | None] = mapped_column(String(16), nullable=True)
    period_end: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    grant_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("entitlement_grants.id", ondelete="SET NULL"), nullable=True)
    outcome: Mapped[str] = mapped_column(String(16))  # applied | orphan (nothing to act on yet; sync() repairs it)
