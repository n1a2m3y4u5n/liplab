from __future__ import annotations

import uuid

from sqlalchemy import ForeignKey, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, TimestampMixin


class ReviewState(Base, TimestampMixin):
    """One learner's review list (wrong items, how often, when, and whether the learner solved / hid / deleted them).

    A single sealed blob per learner: the content is only item ids, counts and times, but it is still the learner's
    study history, so it is sealed with the learner's DEK like the practice log and shredded with it. ``rev`` counts
    saves (a client can see that another device changed it).
    """

    __tablename__ = "review_states"

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"), primary_key=True)
    rev: Mapped[int] = mapped_column(Integer, default=0)
    payload_enc: Mapped[str] = mapped_column(Text)
