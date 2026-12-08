from __future__ import annotations

from typing import Any, Literal

from pydantic import Field, model_validator

from ...schemas import ApiModel


class SessionStartIn(ApiModel):
    kind: Literal["daily", "free"] = "daily"
    minutes: Literal[5, 10, 15] | None = None
    # Free practice only (practice.free_choice): the learner picks sounds, task and condition.
    sets: list[str] | None = Field(default=None, max_length=10)
    task: Literal["identify", "ax"] | None = None
    condition: Literal["quiet", "noise"] | None = None
    knob: Literal["choices", "snr", "ax", "rate"] | None = None

    @model_validator(mode="after")
    def _free_only(self) -> SessionStartIn:
        if self.kind == "daily" and any(v is not None for v in (self.sets, self.task, self.condition, self.knob)):
            raise ValueError("sets/task/condition/knob are for free practice; the engine chooses for daily sessions")
        return self


class AttemptIn(ApiModel):
    client_attempt_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_\-:.]+$")
    item_key: str = Field(min_length=1, max_length=160)
    kind: Literal["answer", "ask_hint", "confirm"] = "answer"
    response: str | None = Field(default=None, max_length=32)
    rt_ms: int | None = Field(default=None, ge=0, le=600_000)
    replays: int = Field(default=0, ge=0, le=50)

    @model_validator(mode="after")
    def _response(self) -> AttemptIn:
        if self.kind == "answer" and not self.response:
            raise ValueError("answer needs a response")
        return self


class FinishIn(ApiModel):
    effort: Literal[1, 2, 3, 4, 5] | None = None  # "얼마나 힘들었나요?" (skippable)


class SessionOut(ApiModel):
    id: str
    kind: str
    status: str
    plan: dict[str, Any]
    started_at: str
    ended_at: str | None
    effort: int | None
    fatigue_flag: bool
    summary: dict[str, Any] | None = None


class SessionPage(ApiModel):
    items: list[SessionOut]
    next_cursor: str | None
