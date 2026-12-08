from __future__ import annotations

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, TimestampMixin


class Item(Base, TimestampMixin):
    """Mirror of the loaded content pack (synced at startup). The pack JSON stays the source of truth."""

    __tablename__ = "items"

    id: Mapped[str] = mapped_column(String(80), primary_key=True)  # e.g. identify.cons.s-j-ch.001
    kind: Mapped[str] = mapped_column(String(16))
    unit_id: Mapped[str] = mapped_column(String(48), index=True)  # contrast set
    pack_version: Mapped[str] = mapped_column(String(32))
    review_status: Mapped[str] = mapped_column(String(16))  # draft | internal | slp


class Phoneme(Base):
    __tablename__ = "phonemes"

    jamo: Mapped[str] = mapped_column(String(4), primary_key=True)
    viseme_group: Mapped[str] = mapped_column(String(16))
    freq_band: Mapped[str] = mapped_column(String(8))
    manner: Mapped[str] = mapped_column(String(16))


class ItemPhoneme(Base):
    __tablename__ = "item_phonemes"

    item_id: Mapped[str] = mapped_column(ForeignKey("items.id", ondelete="CASCADE"), primary_key=True)
    jamo: Mapped[str] = mapped_column(ForeignKey("phonemes.jamo"), primary_key=True)
    position: Mapped[str] = mapped_column(String(8), primary_key=True)  # onset | nucleus | coda
