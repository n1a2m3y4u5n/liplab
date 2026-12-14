from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, Integer, LargeBinary, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime
from ...ids import utcnow

SUPPORT_CATEGORIES = ("usage", "bug", "billing", "account", "suggestion", "other")
SUPPORT_STATUSES = ("open", "in_progress", "answered", "closed")
MESSAGE_ROLES = ("user", "staff")


class SupportTicket(Base, IdMixin, TimestampMixin):
    __tablename__ = "support_tickets"

    ticket_no: Mapped[str] = mapped_column(String(32), unique=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    # 메일 주소는 '메일로도 답 받기'를 켠 사람(그리고 로그인 전 /contact)만 남겨요. 없으면 둘 다 None.
    email_bidx: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    email_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    wants_email: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    mailed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)  # 운영자가 메일로 회신했다고 표시한 시각
    category: Mapped[str] = mapped_column(String(16))
    title_enc: Mapped[str] = mapped_column(Text)
    body_enc: Mapped[str] = mapped_column(Text)
    app_info_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="open")
    access_token_hash: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    access_token_expires_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    retention_until: Mapped[datetime] = mapped_column(UTCDateTime())


class SupportMessage(Base, IdMixin):
    __tablename__ = "support_messages"

    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True)
    author_role: Mapped[str] = mapped_column(String(16))  # user | staff
    body_enc: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)


class SupportAttachment(Base, IdMixin):
    __tablename__ = "support_attachments"

    ticket_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=True, index=True
    )
    uploader_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    claim_token_hash: Mapped[str] = mapped_column(String(64))
    content_type: Mapped[str] = mapped_column(String(32))
    size_bytes: Mapped[int] = mapped_column(Integer)
    filename_enc: Mapped[str] = mapped_column(Text)
    data_enc: Mapped[bytes] = mapped_column(LargeBinary())
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, nullable=False)
