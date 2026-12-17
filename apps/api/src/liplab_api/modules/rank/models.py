"""랭킹전 표: 한 판 기록, 주마다 정해지는 리그 단계, 순위표에 보일 별명.

모두 계정(users)에 매이고 계정을 지우면 같이 지워진다(FK CASCADE + privacy.purge_account 에서 명시 삭제).
이름·이메일은 여기 두지 않는다. 다른 사람 화면에는 별명을 켠 사람만 별명, 나머지는 '익명 ○○'.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import JSON, Date, ForeignKey, Index, Integer, SmallInteger, String, UniqueConstraint
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from ...db import Base, IdMixin, UTCDateTime

JSONType = JSON().with_variant(postgresql.JSONB(), "postgresql")


class RankRound(Base, IdMixin):
    """랭킹전 한 판. 주(week_start, KST 월요일)는 서버가 끝낸 시각으로 정한다."""

    __tablename__ = "rank_rounds"
    __table_args__ = (
        UniqueConstraint("user_id", "round_key", name="uq_rank_rounds_user_round"),
        Index("ix_rank_rounds_game_week", "game", "week_start"),
        Index("ix_rank_rounds_user_game_day", "user_id", "game", "kst_day"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    game: Mapped[str] = mapped_column(String(12))
    round_key: Mapped[str] = mapped_column(String(40))  # 앱이 만든 판 번호(같은 판 두 번 올리기 막기)
    week_start: Mapped[date] = mapped_column(Date())
    kst_day: Mapped[str] = mapped_column(String(10))
    score: Mapped[int] = mapped_column(SmallInteger)
    time_ms: Mapped[int] = mapped_column(Integer)
    items: Mapped[list] = mapped_column(JSONType)  # 문제 id 목록
    played_at: Mapped[datetime] = mapped_column(UTCDateTime())
    created_at: Mapped[datetime] = mapped_column(UTCDateTime())


class RankTier(Base):
    """그 주에 그 경기에서 이 사람이 있는 리그(1 새싹 ~ 5 별빛). 그 주 첫 판을 올릴 때 정해지고 바뀌지 않는다."""

    __tablename__ = "rank_tiers"
    __table_args__ = (Index("ix_rank_tiers_game_week_tier", "game", "week_start", "tier"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    game: Mapped[str] = mapped_column(String(12), primary_key=True)
    week_start: Mapped[date] = mapped_column(Date(), primary_key=True)
    tier: Mapped[int] = mapped_column(SmallInteger)


class RankProfile(Base):
    """순위표 별명과 경기마다 '순위표에 내 별명 보이기'."""

    __tablename__ = "rank_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    nick: Mapped[str | None] = mapped_column(String(14), nullable=True)
    show: Mapped[dict] = mapped_column(JSONType, default=dict)  # {"lipread": true, ...}
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime())
