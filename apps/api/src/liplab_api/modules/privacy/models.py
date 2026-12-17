from __future__ import annotations

import uuid

from sqlalchemy import Boolean, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin

# coach_transfer: AI 코치 대화·연습 요약을 Anthropic(미국)으로 보내는 국외 이전 동의(처리방침 4판 제12조). 코치를 처음 쓸 때 받는다.
ACCOUNT_CONSENTS = ("terms", "privacy", "coach_transfer")
# health_data is the separate sensitive-information consent (05 §6.8); recording/research are optional.
LEARNER_CONSENTS = ("health_data", "guardian_child", "recording_storage", "research")
CONSENT_KINDS = ACCOUNT_CONSENTS + LEARNER_CONSENTS


class Consent(Base, IdMixin, TimestampMixin):
    """Append-only: a change is a new row; the latest row per (user, learner, kind) is the current state."""

    __tablename__ = "consents"
    __table_args__ = (Index(None, "user_id", "learner_id", "kind", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    learner_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("learner_profiles.id", ondelete="CASCADE"), nullable=True
    )
    kind: Mapped[str] = mapped_column(String(32))
    version: Mapped[str] = mapped_column(String(32))
    granted: Mapped[bool] = mapped_column(Boolean)


class DeletionRequest(Base, IdMixin, TimestampMixin):
    """"Delete my account" request filed from the public web page by someone who cannot sign in (Google Play needs this).

    Holds only the email's blind index (an HMAC), never the address, so a request proves nothing to a reader of the
    table. Nothing is deleted from a request alone: the owner is confirmed first (by mail once the mail service exists,
    until then by the operator through support)."""

    __tablename__ = "deletion_requests"

    email_bidx: Mapped[str] = mapped_column(String(64), index=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="received")  # received | confirmed | done | rejected
    ip_hmac: Mapped[str | None] = mapped_column(String(64), nullable=True)
