from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Difficulty = Literal["auto", "easy", "normal", "hard"]
HearingLevel = Literal["mild", "moderate", "severe", "profound", "unknown"]
# '선택해서 더하기' 칩 값(내 상황 만들기). 값은 앱이 보여 주는 한국어 그대로다.
Tone = Literal["친절", "바쁨", "빠름", "사투리 섞임"]
Env = Literal["시끄러움", "마스크", "전화", "멀리서", "여럿이 말함"]
HearingStyle = Literal["보청기", "인공와우", "독화 위주"]
Goal = Literal["예약 잡기", "설명 듣기", "부탁하기", "거절하기", "항의하기"]


class SituationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    situation: str = Field(min_length=2, max_length=300)
    place: str | None = Field(default=None, max_length=20)
    my_role: str | None = Field(default=None, max_length=30)
    other_role: str | None = Field(default=None, max_length=30)
    wants: list[str] = Field(default_factory=list, max_length=5)  # 내가 하고 싶은 말(여러 개)
    tone: Tone | None = None  # 상대 말투
    env: list[Env] = Field(default_factory=list, max_length=5)  # 듣기 환경
    hearing_style: HearingStyle | None = None  # 내 청취 방식
    goal: Goal | None = None  # 대화 목표
    must_words: list[str] = Field(default_factory=list, max_length=5)  # 꼭 들어갈 낱말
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
