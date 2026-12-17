"""Wire shape of one question record (docs/app/attempt-record.md v1; the web learn-store.js ``attempts``).

Unknown extra fields from a newer app are ignored (and not stored) so an update never blocks syncing.
"""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import ConfigDict, Field, StrictBool, StrictInt

from ...schemas import ApiModel

MAX_BATCH = 100
ID = r"^[A-Za-z0-9_-]{1,64}$"
EpochMs = Annotated[StrictInt, Field(ge=0, le=10**14)]
Text120 = Annotated[str, Field(max_length=120)]
Kind = Literal["listen", "lips", "speak", "talk", "review"]


class Turn(ApiModel):
    model_config = ConfigDict(alias_generator=ApiModel.model_config["alias_generator"], populate_by_name=True, extra="ignore")
    who: Literal["them", "me"]
    text: Text120


class AttemptIn(ApiModel):
    model_config = ConfigDict(alias_generator=ApiModel.model_config["alias_generator"], populate_by_name=True, extra="ignore")
    v: Literal[1]
    id: str = Field(pattern=ID)
    t: EpochMs
    kind: Kind
    where: str = Field(default="", max_length=40)
    step: str | None = Field(default=None, max_length=40)
    session: str | None = Field(default=None, max_length=64)
    item_id: str = Field(max_length=120)
    shown: Text120 = ""
    answer: Text120 = ""
    picked: Text120 = ""
    ok: StrictBool
    options: list[Annotated[str, Field(max_length=40)]] | None = Field(default=None, max_length=8)
    heard: Text120 | None = None
    turns: list[Turn] | None = Field(default=None, max_length=12)
    ms: StrictInt | None = Field(default=None, ge=0, le=3_600_000)
    hinted: StrictBool | None = None
    pair: list[Annotated[str, Field(max_length=8)]] | None = Field(default=None, min_length=2, max_length=2)
    speed: float | None = Field(default=None, ge=0, le=4, allow_inf_nan=False)
    # added with the usage log (docs/app/attempt-record.md "v1 추가 필드"): how the question was worked, all optional
    plays: StrictInt | None = Field(default=None, ge=0, le=99)  # how many times the sound / mouth video was played
    slow: StrictBool | None = None  # listened at a slower speed than normal
    cams: StrictInt | None = Field(default=None, ge=0, le=99)  # how many times the mouth/face view was switched
    edits: StrictInt | None = Field(default=None, ge=0, le=99)  # how many times the answer was changed before it counted
    # added for restoring progress on another device (FIXA 12-17): which step cell an answer counts toward, all optional
    pid: str | None = Field(default=None, pattern=ID, max_length=40)  # listening sound-pair id (data/listen-stages.json)
    mix: StrictBool | None = None  # answered in a mixed round ('섞어서') rather than a one-pair round; both count for the merged 'listen' cell (CURR7), at least one mixed round is needed to pass
    first_try: StrictBool | None = None  # listen hint flow: result of the first, sound-only try
    hint_used: StrictBool | None = None  # listen hint flow: the mouth-shape hint was opened
    retest: StrictBool | None = None  # listen hint flow: result of the sound-only retest (absent if no retest)
    sent: StrictBool | None = None  # lip-reading: a sentence item (not a word)
    sk: str | None = Field(default=None, max_length=12)  # speaking drill kind (rhythm, vowel, words)


class AttemptsIn(ApiModel):
    attempts: list[AttemptIn] = Field(min_length=1, max_length=MAX_BATCH)


class AttemptResult(ApiModel):
    id: str
    status: Literal["created", "duplicate", "conflict"]


class AttemptsOut(ApiModel):
    results: list[AttemptResult]
    created: int
    duplicate: int
    conflict: int


class AttemptsPage(ApiModel):
    items: list[AttemptIn]
    next_cursor: str | None
    has_more: bool
