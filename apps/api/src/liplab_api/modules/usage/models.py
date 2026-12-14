from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, JSONType, UTCDateTime
from ...ids import utcnow


class UsageEvent(Base, IdMixin):
    """One app-usage event (docs/ops/usage-log.md). Plaintext on purpose: the operator aggregates it with SQL.

    What is allowed in ``props`` is decided by ``catalog.py`` (a closed list of event names and keys, short values, no
    free text); nothing here is a recording, a video, a name, an e-mail or what a learner typed. ``learner_id`` is the
    signed-in account's own learner, or NULL for a trial user (then only the random ``device_id`` links events).
    The row dies with the learner (FK cascade, and ``purge_learner`` / ``purge_account`` do it explicitly)."""

    __tablename__ = "usage_events"
    __table_args__ = (
        Index(None, "t"),
        Index(None, "name", "t"),
        Index(None, "learner_id"),
        Index(None, "device_id"),
    )

    t: Mapped[datetime] = mapped_column(UTCDateTime())  # when it happened on the device (clamped to a sane window)
    received_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    name: Mapped[str] = mapped_column(String(24))
    screen: Mapped[str | None] = mapped_column(String(64), nullable=True)
    props: Mapped[dict] = mapped_column(JSONType, default=dict)
    session_id: Mapped[str] = mapped_column(String(40))
    device_id: Mapped[str] = mapped_column(String(40))
    level: Mapped[str] = mapped_column(String(8))  # what the user allowed when this was sent: full | errors
    learner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"), nullable=True)


class UsageDaily(Base):
    """What is left of a day after its raw events pass the retention window (13 months): counts only, no device or
    learner ids. ``metric`` names the table in ``tools/usage.py``; ``k1``/``k2`` are its keys."""

    __tablename__ = "usage_daily"

    day: Mapped[str] = mapped_column(String(10), primary_key=True)  # YYYY-MM-DD, Asia/Seoul
    metric: Mapped[str] = mapped_column(String(16), primary_key=True)
    k1: Mapped[str] = mapped_column(String(96), primary_key=True, default="")
    k2: Mapped[str] = mapped_column(String(96), primary_key=True, default="")
    n: Mapped[int] = mapped_column(BigInteger, default=0)
    total: Mapped[int] = mapped_column(BigInteger, default=0)
