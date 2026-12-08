"""Wire shapes for the on-device practice log (web ``apps/web/src/state/practice.ts`` ``SessionLog``/``TrialLog``).

Pydantic checks types, lengths and ranges; ``service.check_batch`` checks the cross-field rules (answer among the
options, correct = picked == answer, time window) so every 422 carries an exact field path.
Times are epoch milliseconds (UTC), exactly as the web app stores them. Listening and lipreading sessions share the shape
(lipreading options are Hangul syllables or short words; ``voice`` is the paired audio voice).
"""
from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import Field, StrictBool, StrictInt, field_validator

from ...schemas import ApiModel
from ..adaptive.engine.staircase import SNR_HI, SNR_LO

# "synth": a sound made on the device (L0 생활 소리, L1 Ling-6) — no talker. Appended last: the pack stores the index.
VOICES = ("f1", "m1", "f2", "m2", "m3", "synth")
Voice = Literal["f1", "m1", "f2", "m2", "m3", "synth"]
MAX_SESSIONS = 20
MAX_TRIALS = 200
MAX_MS = 600_000  # one answer may take up to 10 minutes; longer is not a reaction time

SESSION_ID = r"^[A-Za-z0-9_-]{1,64}$"
UNIT = r"^[a-z0-9:-]{1,32}$"  # listening: ladder step id ('s-j-ch'); lipreading: 'lips:<lesson>'
SYLLABLES = r"^[가-힣]{1,4}$"  # 1-4 precomposed Hangul syllables (NFC)
Syllables = Annotated[str, Field(pattern=SYLLABLES)]
EpochMs = Annotated[StrictInt, Field(ge=0, le=10**14)]


class TrialIn(ApiModel):
    at: EpochMs
    contrast: str = Field(min_length=1, max_length=40)
    options: list[Syllables] = Field(min_length=2, max_length=4)
    answer: Syllables
    picked: Syllables
    correct: StrictBool
    retest: StrictBool
    hinted: StrictBool
    ms: StrictInt = Field(ge=0, le=MAX_MS)
    voice: Voice
    snr: float | None = Field(default=None, ge=SNR_LO, le=SNR_HI, allow_inf_nan=False)  # absent/null = quiet

    @field_validator("snr", mode="before")
    @classmethod
    def _no_bool(cls, v: Any) -> Any:
        if isinstance(v, bool):
            raise ValueError("snr must be a number")
        return v


class SessionLogIn(ApiModel):
    id: str = Field(pattern=SESSION_ID)
    unit: str = Field(pattern=UNIT)
    title: str = Field(min_length=1, max_length=120)
    focus: str = Field(default="", max_length=40)
    started_at: EpochMs
    ended_at: EpochMs
    effort: Annotated[StrictInt, Field(ge=1, le=5)] | None = None
    trials: list[TrialIn] = Field(min_length=1, max_length=MAX_TRIALS)


class PracticeLogIn(ApiModel):
    sessions: list[SessionLogIn] = Field(min_length=1, max_length=MAX_SESSIONS)


class SessionResult(ApiModel):
    id: str
    status: Literal["created", "duplicate", "conflict"]


class PracticeLogOut(ApiModel):
    results: list[SessionResult]
    created: int
    duplicate: int
    conflict: int


class TrialOut(ApiModel):
    at: int
    contrast: str
    options: list[str]
    answer: str
    picked: str
    correct: bool
    retest: bool
    hinted: bool
    ms: int
    voice: str
    snr: float | None = None  # null = quiet


class SessionLogOut(ApiModel):
    id: str
    unit: str
    title: str
    focus: str
    started_at: int
    ended_at: int
    effort: int | None
    trials: list[TrialOut]


class PracticeLogPage(ApiModel):
    items: list[SessionLogOut]
    next_cursor: str | None  # pass back as ``after``; also the resume point when ``hasMore`` is false
    has_more: bool
