from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, JSONType, TimestampMixin

LEARNER_KINDS = ("self", "child")


class LearnerProfile(Base, IdMixin, TimestampMixin):
    """One account (self or guardian) owns several learners; children exist only under an account."""

    __tablename__ = "learner_profiles"

    owner_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    display_name_enc: Mapped[str] = mapped_column(Text)
    comm_mode: Mapped[str | None] = mapped_column(String(16), nullable=True)
    settings: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
