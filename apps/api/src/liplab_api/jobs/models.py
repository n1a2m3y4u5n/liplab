from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ..db import Base, IdMixin, JSONType, TimestampMixin, UTCDateTime


class Job(Base, IdMixin, TimestampMixin):
    """Background work (05 §3.3). Postgres workers claim rows with SKIP LOCKED; SQLite runs one worker."""

    __tablename__ = "jobs"
    __table_args__ = (Index(None, "status", "run_after"),)

    kind: Mapped[str] = mapped_column(String(48))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
    run_after: Mapped[datetime] = mapped_column(UTCDateTime())
    status: Mapped[str] = mapped_column(String(16), default="queued")  # queued|running|done|failed|cancelled
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
