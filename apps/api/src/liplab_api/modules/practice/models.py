from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime


class PracticeLogSession(Base, IdMixin, TimestampMixin):
    """One finished on-device practice session (web ``SessionLog``), append-only (decision 0006).

    Plaintext: only what dedupe, paging and retention need (client id, times, trial count).
    ``payload_enc``: everything else (labels, effort, trials) sealed with the learner's DEK, so deleting the learner
    shreds it, backups included. ``payload_mac``: HMAC of the canonical upload under a key derived from the same DEK;
    it decides duplicate vs conflict without decrypting and is meaningless once the key is destroyed.
    ``id`` (UUIDv7, assigned on receipt) is the restore cursor: rows are never updated, so it is stable.
    """

    __tablename__ = "practice_log_sessions"
    __table_args__ = (
        UniqueConstraint("learner_id", "client_id"),
        Index(None, "learner_id", "id"),
    )

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    client_id: Mapped[str] = mapped_column(String(64))
    started_at: Mapped[datetime] = mapped_column(UTCDateTime())
    ended_at: Mapped[datetime] = mapped_column(UTCDateTime())
    trial_count: Mapped[int] = mapped_column(Integer)
    payload_mac: Mapped[str] = mapped_column(String(64))
    payload_enc: Mapped[str] = mapped_column(Text)
