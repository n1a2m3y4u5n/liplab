from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, JSONType, UTCDateTime


class ItemRating(Base):
    """Elo difficulty b per item and condition, shared across learners (05 §5.1)."""

    __tablename__ = "item_ratings"

    item_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    condition_key: Mapped[str] = mapped_column(String(48), primary_key=True)
    b: Mapped[float] = mapped_column(Float)
    n: Mapped[int] = mapped_column(Integer, default=0)


class SkillEstimate(Base):
    """Ability (Elo theta) and bias-corrected EWMA mastery per skill = task.unit.condition."""

    __tablename__ = "skill_estimates"

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"), primary_key=True)
    skill_key: Mapped[str] = mapped_column(String(80), primary_key=True)
    theta: Mapped[float] = mapped_column(Float)
    n: Mapped[int] = mapped_column(Integer, default=0)
    ewma_raw: Mapped[float] = mapped_column(Float, default=0.0)
    ewma_n: Mapped[int] = mapped_column(Integer, default=0)
    mastered_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    # Mastery side conditions (§5.4): talkers with a sound-only first-try correct; recent retests; hint ever used.
    talkers: Mapped[list[str]] = mapped_column(JSONType, default=list)
    retests: Mapped[list[int]] = mapped_column(JSONType, default=list)
    hinted: Mapped[bool] = mapped_column(default=False)


class Staircase(Base):
    __tablename__ = "staircases"

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"), primary_key=True)
    track_key: Mapped[str] = mapped_column(String(48), primary_key=True)
    level: Mapped[float] = mapped_column(Float)
    reversals: Mapped[int] = mapped_column(Integer, default=0)
    last_dir: Mapped[int] = mapped_column(Integer, default=0)
    threshold_est: Mapped[float | None] = mapped_column(Float, nullable=True)
    state: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)  # streak, recent levels, reversal levels


class Confusion(Base):
    __tablename__ = "confusions"

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"), primary_key=True)
    target_unit: Mapped[str] = mapped_column(String(8), primary_key=True)
    chosen_unit: Mapped[str] = mapped_column(String(8), primary_key=True)
    n: Mapped[int] = mapped_column(Integer, default=0)
