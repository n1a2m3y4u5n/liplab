from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import Field

from ...schemas import ApiModel

GameId = Literal["lipread", "twenty", "riddle", "route"]
Period = Literal["this", "last"]


class RoundIn(ApiModel):
    game: GameId
    round_id: str = Field(min_length=8, max_length=40, pattern=r"^[A-Za-z0-9_\-]+$")
    score: int = Field(ge=0, le=1000)
    time_sec: float = Field(ge=0, le=36000)
    items: list[str] = Field(min_length=1, max_length=200)
    played_at: int = Field(ge=0, le=10**14, description="끝낸 시각(epoch ms)")


class RoundOut(ApiModel):
    counted: bool = True
    week_start: date
    best_score: int
    best_time_sec: float
    new_best: bool
    rank: int | None
    league: str


class RankRow(ApiModel):
    rank: int
    name: str
    score: int
    time_sec: float
    me: bool = False


class WeekInfo(ApiModel):
    start: date
    label: str
    days_left: int | None


class MyWeek(ApiModel):
    label: str
    score: int
    league: str


class BoardOut(ApiModel):
    game: GameId
    period: Period
    week: WeekInfo
    league: str
    tier: int
    size: int
    promote: int
    top: list[RankRow]
    me: RankRow | None
    played: bool
    my_weeks: list[MyWeek]


class HofRow(ApiModel):
    week: str
    league: str
    name: str
    score: int
    time_sec: float
    me: bool = False


class HofOut(ApiModel):
    game: GameId
    rows: list[HofRow]


class ProfileIn(ApiModel):
    nick: str | None = Field(default=None, max_length=40)
    show: dict[GameId, bool] | None = None


class ProfileOut(ApiModel):
    nick: str | None
    show: dict[str, bool]
