from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, StrictBool, field_validator

from ...schemas import ApiModel
from .models import SCOPES

Scope = Literal["summary", "sounds", "sessions", "effort"]
assert set(Scope.__args__) == set(SCOPES)  # type: ignore[attr-defined]


def _ordered(v: list[str]) -> list[str]:
    if len(set(v)) != len(v):
        raise ValueError("scopes must be distinct")
    return [s for s in SCOPES if s in v]


# ---- learner side ----------------------------------------------------------------------------------------------------
class LinkCodeOut(ApiModel):
    """The code is shown once, here; the server keeps only its HMAC."""

    id: uuid.UUID
    code: str
    expires_at: datetime


class LinkCodeStatus(ApiModel):
    id: uuid.UUID
    expires_at: datetime


class LearnerLinkOut(ApiModel):
    id: uuid.UUID
    role: Literal["therapist", "guardian"]
    status: Literal["pending", "active"]
    scopes: list[Scope]
    viewer_name: str
    viewer_email_hint: str  # e.g. "p•••@clinic.kr", so the learner can tell who asked
    shown_name: str | None  # what this viewer sees as the learner's name (null = the profile's name)
    created_at: datetime
    approved_at: datetime | None


class SharingOut(ApiModel):
    learner_kind: Literal["self", "child"]  # child: approving and widening need the guardian's consent
    code: LinkCodeStatus | None  # the live unused code, if any (never the code itself)
    links: list[LearnerLinkOut]


class ApproveIn(ApiModel):
    scopes: list[Scope] = Field(min_length=1, max_length=len(SCOPES))
    guardian_consent: StrictBool = False  # required for a child profile (05 §6.8)
    shown_name: str | None = Field(default=None, min_length=1, max_length=40)  # the name this viewer will see

    _v_scopes = field_validator("scopes")(_ordered)


class ScopesIn(ApproveIn):
    pass


# ---- viewer side -----------------------------------------------------------------------------------------------------
class RedeemIn(ApiModel):
    code: str = Field(min_length=1, max_length=16)
    name: str = Field(min_length=1, max_length=40)  # how the viewer introduces themselves to the learner


class ViewerLinkOut(ApiModel):
    """While pending the viewer learns nothing about the learner (no id, no name)."""

    id: uuid.UUID
    role: Literal["therapist", "guardian"]
    status: Literal["pending", "active"]
    scopes: list[Scope]
    learner_id: uuid.UUID | None
    learner_name: str | None
    created_at: datetime
    approved_at: datetime | None


class WeekOut(ApiModel):
    start: str  # KST Monday, yyyy-mm-dd
    minutes: int
    days: int
    day_minutes: list[int]  # Monday … Sunday


class SummaryOut(ApiModel):
    sessions: int
    days: int
    minutes: int
    first_at: int | None  # epoch ms
    last_at: int | None
    today: str  # KST yyyy-mm-dd the weeks are counted to
    weeks: list[WeekOut]


class PhonemeOut(ApiModel):
    state: Literal["familiar", "practicing"]
    acc: float
    trials: int
    shaky: bool


class ConfusionOut(ApiModel):
    pos: str
    a: str
    b: str
    ab: int  # heard a as b
    ba: int
    n: int


class SoundsOut(ApiModel):
    phonemes: dict[str, PhonemeOut]
    confusions: list[ConfusionOut]
    listening_sessions: int


class SessionRowOut(ApiModel):
    id: str
    track: Literal["listen", "lips", "unit"]  # practice.derive.track_of: the listening units L4-L7 are "unit"
    title: str
    focus: str
    started_at: int
    ended_at: int
    minutes: int
    items: int
    first_correct: int
    retests: int
    retest_ok: int


class EffortOut(ApiModel):
    at: int
    effort: int


class SharedLearner(ApiModel):
    id: uuid.UUID
    display_name: str


class SharedView(ApiModel):
    """Only granted scopes are filled; a section that wasn't granted is null. ``locked``: granted by the learner but
    not part of the viewer's plan (after the beta)."""

    learner: SharedLearner
    role: Literal["therapist", "guardian"]
    scopes: list[Scope]
    locked: list[Scope]
    since: datetime
    generated_at: datetime
    summary: SummaryOut | None = None
    sounds: SoundsOut | None = None
    sessions: list[SessionRowOut] | None = None
    effort: list[EffortOut] | None = None
