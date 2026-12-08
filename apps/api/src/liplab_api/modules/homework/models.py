"""Homework (02-learning-design §6.7, 04-ia §2.5, decision 0010 addendum).

A linked teacher or guardian (an *active* care link) gives the learner a target from the curriculum, how many times a
week, and from when to when. Progress is never stored: the server counts matching sessions in the synced practice log
each time it is asked. The learner stays in control: they can decline an item (the viewer sees that) or hide it from
their own screens (the viewer doesn't).

Rows hang off the link (``ON DELETE CASCADE``): cutting a link, deleting the learner or deleting either account removes
the homework with it.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime


class Homework(Base, IdMixin, TimestampMixin):
    """``focus_enc``/``note_enc``: the sound pair and the note, sealed with the learner's DEK (they describe the learner's
    hearing). ``target`` is a curriculum id (``targets.TARGETS``), not personal. Dates are Korean calendar days."""

    __tablename__ = "homework"

    link_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("care_links.id", ondelete="CASCADE"), index=True)
    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"), index=True)
    target: Mapped[str] = mapped_column(String(40))
    focus_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    per_week: Mapped[int] = mapped_column(Integer)
    start_on: Mapped[date] = mapped_column(Date)
    due_on: Mapped[date] = mapped_column(Date)
    note_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    declined_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
