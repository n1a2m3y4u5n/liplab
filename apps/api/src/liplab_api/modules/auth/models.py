from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime
from ...ids import utcnow

USER_KINDS = ("self", "guardian", "therapist", "admin")
CLIENTS = ("web", "ios", "android")
OAUTH_PROVIDERS = ("kakao", "naver", "google", "apple")


class User(Base, IdMixin, TimestampMixin):
    __tablename__ = "users"

    email_bidx: Mapped[str] = mapped_column(String(64), unique=True)
    email_enc: Mapped[str] = mapped_column(Text)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    kind: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="active")  # active | deleting
    tz: Mapped[str] = mapped_column(String(64), default="Asia/Seoul")
    delete_after: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class AuthIdentity(Base, IdMixin, TimestampMixin):
    """Linked social OAuth identity for an account (never auto-merged by email)."""

    __tablename__ = "auth_identities"
    __table_args__ = (
        UniqueConstraint("provider", "subject_bidx", name="uq_auth_identities_provider_subject"),
        UniqueConstraint("user_id", "provider", name="uq_auth_identities_user_provider"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(16))
    subject_bidx: Mapped[str] = mapped_column(String(64))
    email_enc: Mapped[str | None] = mapped_column(Text, nullable=True)


class OAuthState(Base):
    """Single-use OAuth 2.0 + PKCE state record (expires after 10 minutes)."""

    __tablename__ = "oauth_states"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    provider: Mapped[str] = mapped_column(String(16))
    mode: Mapped[str] = mapped_column(String(16))  # login | link
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    code_verifier_enc: Mapped[str] = mapped_column(Text)
    code_challenge: Mapped[str] = mapped_column(String(128))
    nonce_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    next_path: Mapped[str] = mapped_column(String(256), default="/today")
    app_path: Mapped[str] = mapped_column(String(256), default="/design-lab/round5/web/")
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime())
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class AuthSession(Base, IdMixin, TimestampMixin):
    __tablename__ = "auth_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    client: Mapped[str] = mapped_column(String(16))
    csrf_secret: Mapped[bytes] = mapped_column(LargeBinary(32))
    last_seen_at: Mapped[datetime] = mapped_column(UTCDateTime())
    idle_expires_at: Mapped[datetime] = mapped_column(UTCDateTime())
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime())
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class LoginAttempt(Base):
    """Account lock counter (ported from the old login_guard: atomic DB update shared by all workers)."""

    __tablename__ = "login_attempts"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)  # email blind index
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime())
