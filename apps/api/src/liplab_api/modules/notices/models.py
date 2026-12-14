from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime


class Notice(Base, IdMixin, TimestampMixin):
    """A public notice (공지사항). Not personal data, so plaintext. Written by the operator tool
    (``python -m liplab_api.tools.notice``); the app reads the live ones with ``GET /api/v1/notices``."""

    __tablename__ = "notices"
    __table_args__ = (Index(None, "published", "starts_at"),)

    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    important: Mapped[bool] = mapped_column(Boolean, default=False)
    published: Mapped[bool] = mapped_column(Boolean, default=False)
    starts_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    ends_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
