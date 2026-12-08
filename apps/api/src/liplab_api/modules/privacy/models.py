from __future__ import annotations

import uuid

from sqlalchemy import Boolean, ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin

ACCOUNT_CONSENTS = ("terms", "privacy")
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
