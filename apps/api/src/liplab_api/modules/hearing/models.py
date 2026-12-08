from __future__ import annotations

import uuid

from sqlalchemy import ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin


class HearingProfile(Base, IdMixin, TimestampMixin):
    """Versioned; every field (devices, onset, sound memory, audiogram, check summary) and the band are encrypted."""

    __tablename__ = "hearing_profiles"
    __table_args__ = (UniqueConstraint("learner_id", "version"),)

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    version: Mapped[int] = mapped_column(Integer)
    payload_enc: Mapped[str] = mapped_column(Text)
    band_enc: Mapped[str] = mapped_column(Text)


class SoundCheck(Base, IdMixin, TimestampMixin):
    __tablename__ = "sound_checks"
    __table_args__ = (Index(None, "learner_id", "created_at"),)

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(16))  # ling6 | ax | words | din
    result_enc: Mapped[str] = mapped_column(Text)
