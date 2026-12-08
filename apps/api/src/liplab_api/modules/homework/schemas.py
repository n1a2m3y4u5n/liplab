from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import Field, StrictBool, StrictInt, field_validator, model_validator

from ...schemas import ApiModel
from .targets import is_target

PerWeek = Annotated[StrictInt, Field(ge=1, le=7)]
# upcoming: starts later · open: between start and due · ended: past due · declined: the learner said no
State = Literal["upcoming", "open", "ended", "declined"]
MAX_SPAN_DAYS = 182  # half a year: long enough for a term, short enough to look at again


def _target(v: str) -> str:
    if not is_target(v):
        raise ValueError("unknown target")
    return v


# ---- viewer writes ---------------------------------------------------------------------------------------------------
class HomeworkIn(ApiModel):
    target: str = Field(min_length=2, max_length=40)
    focus: str | None = Field(default=None, min_length=1, max_length=20)  # e.g. 'ㅅ·ㅈ'
    per_week: PerWeek
    start_on: date | None = None  # default: today (Korean calendar)
    due_on: date
    note: str | None = Field(default=None, min_length=1, max_length=200)

    _v_target = field_validator("target")(_target)


class HomeworkPatch(ApiModel):
    """Only the fields sent change; ``focus``/``note`` set to null are cleared."""

    target: str | None = Field(default=None, min_length=2, max_length=40)
    focus: str | None = Field(default=None, min_length=1, max_length=20)
    per_week: PerWeek | None = None
    start_on: date | None = None
    due_on: date | None = None
    note: str | None = Field(default=None, min_length=1, max_length=200)

    @field_validator("target")
    @classmethod
    def _v_target(cls, v: str | None) -> str | None:
        return None if v is None else _target(v)

    @model_validator(mode="after")
    def _some(self) -> HomeworkPatch:
        if not self.model_fields_set:
            raise ValueError("nothing to change")
        for name in ("target", "per_week", "start_on", "due_on"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} can't be null")
        return self


# ---- learner writes --------------------------------------------------------------------------------------------------
class LearnerHomeworkPatch(ApiModel):
    declined: StrictBool | None = None  # tell the viewer "not this time" (and take it back)
    hidden: StrictBool | None = None  # off my own screens; the viewer isn't told

    @model_validator(mode="after")
    def _some(self) -> LearnerHomeworkPatch:
        if self.declined is None and self.hidden is None:
            raise ValueError("nothing to change")
        return self


# ---- reads -----------------------------------------------------------------------------------------------------------
class Progress(ApiModel):
    """Counted on the server from the synced practice log: sessions on the target since ``startOn`` (up to ``dueOn``),
    and this Korean week (Monday start)."""

    this_week: int
    total: int
    last_at: int | None  # epoch ms of the latest counted session


class HomeworkOut(ApiModel):
    id: uuid.UUID
    target: str
    focus: str | None
    per_week: int
    start_on: date
    due_on: date
    note: str | None
    state: State
    countable: bool  # false for speaking and situations: they don't write to the practice log
    created_at: datetime
    updated_at: datetime


class ViewerHomeworkOut(HomeworkOut):
    """``progress`` only when the learner granted 'summary' or 'sessions'; otherwise null (the item and its state only)."""

    progress: Progress | None
    progress_shared: bool


class LearnerHomeworkOut(HomeworkOut):
    link_id: uuid.UUID
    from_name: str
    from_role: Literal["therapist", "guardian"]
    hidden: bool
    progress: Progress | None  # null only when not countable
