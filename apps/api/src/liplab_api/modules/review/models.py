from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Float, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime


class SrsCard(Base, IdMixin, TimestampMixin):
    """FSRS card (py-fsrs state is persisted field by field)."""

    __tablename__ = "srs_cards"
    __table_args__ = (UniqueConstraint("learner_id", "card_key"), Index(None, "learner_id", "due_at"))

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    card_key: Mapped[str] = mapped_column(String(96))  # item:<item_id>
    item_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    state: Mapped[int] = mapped_column(Integer)  # 1 learning, 2 review, 3 relearning
    step: Mapped[int | None] = mapped_column(Integer, nullable=True)
    stability: Mapped[float | None] = mapped_column(Float, nullable=True)
    difficulty: Mapped[float | None] = mapped_column(Float, nullable=True)
    due_at: Mapped[datetime] = mapped_column(UTCDateTime())
    last_review_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    reps: Mapped[int] = mapped_column(Integer, default=0)
    lapses: Mapped[int] = mapped_column(Integer, default=0)
