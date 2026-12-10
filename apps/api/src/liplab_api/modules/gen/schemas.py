from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Difficulty = Literal["auto", "easy", "normal", "hard"]
HearingLevel = Literal["mild", "moderate", "severe", "profound", "unknown"]


class SituationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    situation: str = Field(min_length=2, max_length=200)
    my_role: str | None = Field(default=None, max_length=30)
    other_role: str | None = Field(default=None, max_length=30)
    difficulty: Difficulty = "auto"
    turns: int = Field(default=6, ge=2, le=12)
    hearing_level: HearingLevel | None = None


class TurnOut(BaseModel):
    speaker: Literal["other", "me"]
    text: str
    hint: str | None = None
    hardWords: list[str] = Field(default_factory=list)  # noqa: N815 (앱이 쓰는 이름 그대로)


class SituationOut(BaseModel):
    title: str
    place: str
    my_role: str
    other_role: str
    turns: list[TurnOut]
    model: str
    cached: bool = False
    fallback: bool = False
