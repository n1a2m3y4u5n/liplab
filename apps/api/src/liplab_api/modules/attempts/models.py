from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, TimestampMixin, UTCDateTime


class AttemptRecord(Base, IdMixin, TimestampMixin):
    """One finished question on a device (docs/app/attempt-record.md v1), append-only like the practice log.

    Plaintext: the device's record id (idempotency key) and the time (restore by date range). Everything else
    (what was shown, the answer, what the learner picked, what was heard, conversation lines) is sealed in
    ``payload_enc`` with the learner's DEK, so deleting the learner shreds it. ``payload_mac`` decides duplicate vs
    conflict without decrypting. ``id`` (UUIDv7, assigned on receipt) is the restore cursor.
    """

    __tablename__ = "attempt_records"
    __table_args__ = (UniqueConstraint("learner_id", "client_id"), Index(None, "learner_id", "t"), Index(None, "learner_id", "id"))

    learner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("learner_profiles.id", ondelete="CASCADE"))
    client_id: Mapped[str] = mapped_column(String(64))
    t: Mapped[datetime] = mapped_column(UTCDateTime())
    payload_mac: Mapped[str] = mapped_column(String(64))
    payload_enc: Mapped[str] = mapped_column(Text)
