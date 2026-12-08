"""Therapist / guardian sharing (02-learning-design §6.7, 05-architecture §4 ``care_links``, decision 0010).

A learner's account makes a short one-time code; a therapist or guardian account redeems it, which opens a *pending*
link. Nothing is visible to the viewer until the learner (a guardian for a child profile) approves it with explicit
scopes. Cutting a link deletes the row, so access ends on the next request. Both tables hang off the learner and the
user by ``ON DELETE CASCADE``: deleting a learner or an account removes every code and link it had.
"""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, JSONType, TimestampMixin, UTCDateTime

# What a viewer may be allowed to see, in screen order (web ``screens/me/data.ts`` ``SEES`` uses the same keys).
SCOPES = ("summary", "sounds", "sessions", "effort")
ROLES = ("therapist", "guardian")
LINK_STATUSES = ("pending", "active")


class LinkCode(Base, IdMixin, TimestampMixin):
    """A one-time link code. Only an HMAC of the code is stored (key derived from the blind-index key), never the code.

    One live code per learner: making a new one deletes the old rows. ``used_at`` marks the single use.
    """

    __tablename__ = "link_codes"

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"), index=True)
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime())
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class CareLink(Base, IdMixin, TimestampMixin):
    """One viewer ↔ one learner. ``scopes`` is empty while pending; the learner sets it when approving.

    ``viewer_name_enc``: how the viewer introduced themselves (sealed with the viewer's own DEK); the learner sees it
    when deciding. ``learner_label_enc``: the name the learner chose to show this viewer (sealed with the learner's
    DEK; null = the profile's display name). ``guardian_consent``: true when a guardian approved for a child profile.
    """

    __tablename__ = "care_links"
    __table_args__ = (UniqueConstraint("learner_id", "viewer_user_id"),)

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    viewer_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    scopes: Mapped[list[str]] = mapped_column(JSONType, default=list)
    viewer_name_enc: Mapped[str] = mapped_column(Text)
    learner_label_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    guardian_consent: Mapped[bool] = mapped_column(Boolean, default=False)
