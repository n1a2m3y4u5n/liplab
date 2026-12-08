from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import ForeignKey, Index, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, JSONType, TimestampMixin

LEARNER_KINDS = ("self", "child")


class LearnerProfile(Base, IdMixin, TimestampMixin):
    """One account (self or guardian) owns several learners; children exist only under an account.

    ``comm_mode_enc``: how the learner communicates (speech, sign, both, text), sealed with the learner's DEK like the
    hearing profile it comes from (security review L4: it used to be a plaintext copy). At most one 'self' profile per
    account, enforced by a partial unique index."""

    __tablename__ = "learner_profiles"
    __table_args__ = (
        Index(
            "uq_learner_profiles_one_self", "owner_user_id", unique=True,
            sqlite_where=text("kind = 'self'"), postgresql_where=text("kind = 'self'"),
        ),
    )

    owner_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(16))
    display_name_enc: Mapped[str] = mapped_column(Text)
    comm_mode_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    settings: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
