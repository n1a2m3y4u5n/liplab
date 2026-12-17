from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class CoachTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["me", "coach"]
    text: str = Field(min_length=1, max_length=400)


class CoachCellStat(BaseModel):
    """칸 하나의 최근 기록 요약(앱 coach-plan.js summaryFor). 문제 칸은 푼 수·정답률, 판 칸은 판 수만."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(max_length=24)
    n: int = Field(ge=0, le=999)
    acc: int | None = Field(default=None, ge=0, le=100)
    passed: bool = False


class CoachConfused(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    heard: str = Field(min_length=1, max_length=8)
    as_: str = Field(alias="as", min_length=1, max_length=8)
    n: int = Field(ge=1, le=999)


class CoachSummary(BaseModel):
    """서버로 보내는 기록은 이것뿐이다: 칸별 정답률, 헷갈린 짝, 최근 7일 연습한 날 수, 지금 칸. 이름·이메일·녹음 없음."""

    model_config = ConfigDict(extra="forbid")

    cells: list[CoachCellStat] = Field(default_factory=list, max_length=24)
    confused: list[CoachConfused] = Field(default_factory=list, max_length=5)
    days7: int = Field(default=0, ge=0, le=7)
    cur: str | None = Field(default=None, max_length=24)


class CoachPlanItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cellId: str = Field(max_length=24)  # noqa: N815 (앱이 쓰는 이름 그대로)
    count: int = Field(ge=0, le=99)


class ChatIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=300)
    history: list[CoachTurn] = Field(default_factory=list, max_length=12)
    summary: CoachSummary = Field(default_factory=CoachSummary)
    plan: list[CoachPlanItemIn] = Field(default_factory=list, max_length=5)  # 지금 오늘 계획(바뀐 수치 표시의 기준)


class CoachPlanItemOut(BaseModel):
    cellId: str  # noqa: N815
    title: str
    kind: Literal["answers", "rounds"]
    count: int
    prev: int  # 지금 계획의 수(새 칸이면 0)
    reason: str


class CoachPlanOut(BaseModel):
    items: list[CoachPlanItemOut]
    minutes: int
    changed: int  # 바뀐 줄 수(카드의 '바뀜 N')


class ChatOut(BaseModel):
    reply: str
    plan: CoachPlanOut | None = None
    # ai: 코치가 답함 · rule: 키 없음·호출 실패·잘못된 계획 → 앱이 규칙 추천(todayPlan)을 보여 준다
    # limit: 오늘 대화 수를 다 씀 · busy: 동시에 묻는 사람이 많음
    source: Literal["ai", "rule", "limit", "busy"]
    model: str | None = None
