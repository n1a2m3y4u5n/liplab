from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Integer, LargeBinary, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime
from ...ids import utcnow

SUPPORT_CATEGORIES = ("usage", "bug", "billing", "account", "suggestion", "other")
SUPPORT_STATUSES = ("open", "in_progress", "answered")
MESSAGE_ROLES = ("user", "staff")


class SupportTicket(Base, IdMixin, TimestampMixin):
    __tablename__ = "support_tickets"

    ticket_no: Mapped[str] = mapped_column(String(32), unique=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    email_bidx: Mapped[str] = mapped_column(String(64), index=True)
    email_enc: Mapped[str] = mapped_column(Text)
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
