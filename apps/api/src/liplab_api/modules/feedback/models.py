"""Feedback: opinions that need no answer (a mood tap after practice, a free note, a "something is wrong" report).

Separate from support tickets on purpose: no email, no reply, no lookup token. Free text and the device note are sealed
under a per-row key (OWNER_FEEDBACK) that is created only when there is something to seal, so a bare mood tap makes no
key_ring row.
"""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, SmallInteger, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime

FEEDBACK_KINDS = ("practice", "general", "problem")
FEEDBACK_REASONS = ("sound", "wrong_answer", "picture", "other")
PRACTICE_KINDS = ("listen", "lips", "speak", "talk", "review")
FEEDBACK_ENTRIES = ("done", "today", "menu", "sidebar", "problem")
MOOD_LABELS = {1: "어려웠어요", 2: "적당해요", 3: "쉬웠어요"}
MAX_BODY = 1000


class Feedback(Base, IdMixin, TimestampMixin):
    __tablename__ = "feedback"
    __table_args__ = (Index("ix_feedback_created_at", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    mood: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)  # 1 어려웠어요 · 2 적당해요 · 3 쉬웠어요
    reason: Mapped[str | None] = mapped_column(String(16), nullable=True)  # problem only
    screen: Mapped[str | None] = mapped_column(String(120), nullable=True)
    item_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    practice_kind: Mapped[str | None] = mapped_column(String(16), nullable=True)
    entry: Mapped[str | None] = mapped_column(String(16), nullable=True)
    app_build: Mapped[str | None] = mapped_column(String(32), nullable=True)
    body_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    device_enc: Mapped[str | None] = mapped_column(Text, nullable=True)  # only when the person agreed
    retention_until: Mapped[datetime] = mapped_column(UTCDateTime())
