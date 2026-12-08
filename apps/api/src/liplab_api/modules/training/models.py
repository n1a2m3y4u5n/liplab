from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, JSONType, TimestampMixin, UTCDateTime


class TrainingSession(Base, IdMixin, TimestampMixin):
    __tablename__ = "training_sessions"
    __table_args__ = (
        Index("ix_training_sessions_learner_started", "learner_id", text("started_at DESC")),
        # One active session per learner (05 §6.3), enforced by a partial unique index on both backends.
        Index(
            "uq_training_sessions_active_learner",
            "learner_id",
            unique=True,
            sqlite_where=text("status = 'active'"),
            postgresql_where=text("status = 'active'"),
        ),
    )

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))  # daily | free
    plan: Mapped[dict[str, Any]] = mapped_column(JSONType)
    state: Mapped[dict[str, Any]] = mapped_column(JSONType)  # current item, pending retests, recent items
    status: Mapped[str] = mapped_column(String(16), default="active")  # active | done | abandoned
    effort: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fatigue_flag: Mapped[bool] = mapped_column(Boolean, default=False)
    engine_version: Mapped[str] = mapped_column(String(16))
    started_at: Mapped[datetime] = mapped_column(UTCDateTime())
    last_activity_at: Mapped[datetime] = mapped_column(UTCDateTime())
    ended_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class Attempt(Base, IdMixin, TimestampMixin):
    __tablename__ = "attempts"
    __table_args__ = (
        UniqueConstraint("learner_id", "client_attempt_id"),
        Index(None, "learner_id", "item_id", "created_at"),
        Index(None, "session_id"),
    )

    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("training_sessions.id", ondelete="CASCADE"), nullable=True
    )  # NULL for review answers
    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    item_id: Mapped[str] = mapped_column(String(80))
    client_attempt_id: Mapped[str] = mapped_column(String(64))
    task: Mapped[str] = mapped_column(String(16))
    skill_key: Mapped[str] = mapped_column(String(80))
    ladder_step: Mapped[str] = mapped_column(String(16))
    condition: Mapped[dict[str, Any]] = mapped_column(JSONType)  # snr_db, speaker, rate, noise
    response: Mapped[str | None] = mapped_column(String(32), nullable=True)
    correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    score: Mapped[float | None] = mapped_column(Float, nullable=True)  # item credit when the item finished
    p_expected: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight: Mapped[float] = mapped_column(Float, default=0.0)
    rt_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    replays: Mapped[int] = mapped_column(Integer, default=0)
    result: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)  # response body, replayed on retry
