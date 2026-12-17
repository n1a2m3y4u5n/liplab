from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# CURR7: 옛 듣기 두 칸(sN.distinguish = 지시서의 listen-pair · sN.listen-only)을 '듣기' sN.listen 하나로 합쳤다.
# 옛 앱이 보내는 id 도 받아 새 id 로 옮긴다(앱 curriculum.js normCellId 와 같은 규칙).
_OLD_LISTEN = re.compile(r"^s([1-6])\.(?:distinguish|listen-pair|listen-only)$")


def norm_cell_id(v: str | None) -> str | None:
    return _OLD_LISTEN.sub(r"s\1.listen", v) if isinstance(v, str) else v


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

    _norm_id = field_validator("id")(classmethod(lambda cls, v: norm_cell_id(v)))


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

    _norm_cur = field_validator("cur")(classmethod(lambda cls, v: norm_cell_id(v)))

    @model_validator(mode="after")
    def _merge_old_listen(self) -> CoachSummary:
        """옛 앱이 옛 두 듣기 칸을 함께 보내면 새 듣기 칸 하나로: 푼 수가 많은 줄을 남기고, 통과는 어느 쪽이든."""
        by: dict[str, CoachCellStat] = {}
        for c in self.cells:
            k = by.get(c.id)
            if k is None:
                by[c.id] = c
            else:
                keep = c if c.n > k.n else k
                by[c.id] = keep.model_copy(update={"passed": k.passed or c.passed})
        self.cells = list(by.values())
        return self


class CoachPlanItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cellId: str = Field(max_length=24)  # noqa: N815 (앱이 쓰는 이름 그대로)
    count: int = Field(ge=0, le=99)

    _norm_id = field_validator("cellId")(classmethod(lambda cls, v: norm_cell_id(v)))


class ChatIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=300)
    history: list[CoachTurn] = Field(default_factory=list, max_length=12)
    summary: CoachSummary = Field(default_factory=CoachSummary)
    plan: list[CoachPlanItemIn] = Field(default_factory=list, max_length=5)  # 지금 오늘 계획(바뀐 수치 표시의 기준)

    @model_validator(mode="after")
    def _dedupe_plan(self) -> ChatIn:
        """옛 두 듣기 칸이 같은 새 칸으로 모이면 앞의 줄만 남긴다."""
        seen: set[str] = set()
        self.plan = [p for p in self.plan if not (p.cellId in seen or seen.add(p.cellId))]
        return self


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
