from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, JSONType, TimestampMixin, UTCDateTime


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
    # 공지 #3 처럼 보이는 공개 번호(1부터 차례). DB id 는 내보이지 않는다.
    seq: Mapped[int] = mapped_column(Integer, unique=True)
    # 사진 [{src:"/notice-img/<32hex>.webp", alt, w, h}]. 파일은 운영자 도구가 공지 사진 폴더에 넣는다.
    images: Mapped[list | None] = mapped_column(JSONType, nullable=True)
