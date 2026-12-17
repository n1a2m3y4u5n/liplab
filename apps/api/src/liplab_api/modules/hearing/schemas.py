"""Hearing profile — fields mirror ``Profile`` in apps/web/src/state/profile.ts (camelCase on the wire)."""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import Field, StrictBool, field_validator, model_validator

from ...schemas import ApiModel

Comm = Literal["speech", "sign", "both", "text"]
Device = Literal["none", "ha-one", "ha-both", "ci-one", "ci-both", "bimodal", "other"]
Onset = Literal["birth", "prelingual", "postlingual", "recent", "unknown"]
Memory = Literal["yes", "some", "little"]
Reading = Literal["fluent", "slow", "not-yet"]
Goal = Literal["family", "phone", "meeting", "noise", "public", "speaking", "music", "just"]
AUDIOGRAM_HZ = frozenset({125, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000})

# Health information (02 §1.1): accepted only after the separate health-data consent.
# Stored only with the separate health-data consent (sensitive information, PIPA art. 23; privacy policy art. 4). The
# onboarding answers "평소 듣기" (selfRating), "이야기하는 방법" (comm) and "힘든 순간" (goals) hint at a hearing
# disability too, so they are in the list (LEGAL report 2026-12-14, weak point 3).
HEALTH_FIELDS = ("device", "ciActivated", "onset", "memory", "audiogram", "selfRating", "comm", "goals")

BAND_NAME = {0: "눈으로 먼저", 1: "소리 알아차리기", 2: "소리 구별", 3: "낱말·문장", 4: "실생활 듣기"}


class AudiogramPoint(ApiModel):
    hz: int
    left: float | None = Field(default=None, ge=-10, le=130)
    right: float | None = Field(default=None, ge=-10, le=130)

    @field_validator("hz")
    @classmethod
    def _hz(cls, v: int) -> int:
        if v not in AUDIOGRAM_HZ:
            raise ValueError("unsupported frequency")
        return v


class CheckSummary(ApiModel):
    done_at: datetime | None = None
    detected: int | None = Field(default=None, ge=0, le=6)  # Ling-6 detected (0..6)
    discrimination: float | None = Field(default=None, ge=0, le=1)
    words: float | None = Field(default=None, ge=0, le=1)
    din_srt: float | None = Field(default=None, ge=-20, le=30)  # relative dB SNR


class HearingProfileIn(ApiModel):
    onboarded: StrictBool = False
    label: str | None = Field(default=None, max_length=20)
    comm: Comm | None = None
    device: Device | None = None
    ci_activated: date | None = None
    onset: Onset | None = None
    memory: Memory | None = None
    self_rating: Literal[1, 2, 3, 4, 5] | None = None
    audiogram: list[AudiogramPoint] | None = Field(default=None, max_length=22)
    reading: Reading | None = None
    goals: list[Goal] = Field(default_factory=list, max_length=8)
    minutes: Literal[5, 10, 15] = 10
    check: CheckSummary = Field(default_factory=CheckSummary)
    # Present in the web Profile type; derived on the server, so ignored on input.
    health_consent: bool | None = None
    is_child: bool | None = None
    band: int | None = None

    @field_validator("goals")
    @classmethod
    def _unique(cls, v: list[str]) -> list[str]:
        if len(set(v)) != len(v):
            raise ValueError("duplicate goals")
        return v

    @model_validator(mode="after")
    def _audiogram_unique(self) -> HearingProfileIn:
        if self.audiogram and len({p.hz for p in self.audiogram}) != len(self.audiogram):
            raise ValueError("duplicate audiogram frequency")
        return self

    def payload(self) -> dict:
        """What gets encrypted: everything except the derived fields."""
        return self.model_dump(by_alias=True, mode="json", exclude={"health_consent", "is_child", "band"})


class HearingProfileOut(ApiModel):
    learner_id: uuid.UUID
    version: int
    onboarded: bool
    label: str | None
    comm: Comm | None
    device: Device | None
    ci_activated: date | None
    onset: Onset | None
    memory: Memory | None
    self_rating: int | None
    audiogram: list[AudiogramPoint] | None
    reading: Reading | None
    goals: list[Goal]
    minutes: int
    check: CheckSummary
    health_consent: bool
    is_child: bool
    band: int
    band_name: str
    updated_at: datetime | None


class SoundCheckIn(ApiModel):
    """Non-diagnostic sound check result (02 §2). Exactly the fields for its ``kind``."""

    kind: Literal["ling6", "ax", "words", "din"]
    detected: int | None = Field(default=None, ge=0, le=6)
    high_detected: StrictBool | None = None
    false_alarms: int | None = Field(default=None, ge=0, le=4)
    correct: int | None = Field(default=None, ge=0, le=200)
    total: int | None = Field(default=None, ge=1, le=200)
    srt_db: float | None = Field(default=None, ge=-20, le=30)

    @model_validator(mode="after")
    def _by_kind(self) -> SoundCheckIn:
        need = {"ling6": ("detected",), "ax": ("correct", "total"), "words": ("correct", "total"), "din": ("srt_db",)}[self.kind]
        if any(getattr(self, f) is None for f in need):
            raise ValueError(f"{self.kind} needs {', '.join(need)}")
        if self.correct is not None and self.total is not None and self.correct > self.total:
            raise ValueError("correct > total")
        return self


class SoundCheckOut(ApiModel):
    id: uuid.UUID
    kind: str
    result: dict
    created_at: datetime


class SoundCheckRecorded(ApiModel):
    sound_check: SoundCheckOut
    band: int
    band_name: str
