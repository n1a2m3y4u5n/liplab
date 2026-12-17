"""Recording check + 참고 점수 (reference score) response.

The scorer's JSON is re-validated here field by field (unknown fields dropped), so nothing the scorer adds later
reaches clients by accident. The learner UI reads ``band`` only; ``therapist`` keeps the raw value, the ±MDC95 and
the calibration state for a therapist view (07-ml-avatar §2: no number or percentage for learners).
"""
from __future__ import annotations

from typing import Literal

from pydantic import ConfigDict, Field

from ...schemas import ApiModel

Band = Literal["low", "mid", "high"]
AbstainReason = Literal[
    # decided by the scorer (apps/scorer/src/liplab_scorer/scoring.py)
    "no_speech", "low_snr", "too_short", "too_long", "alignment", "mismatch", "unsupported_text", "bad_audio",
    # decided here: the scorer is full, or down/slow/misconfigured
    "busy", "unavailable",
    # decided by the recognizer (apps/recognizer): the audio is there but the reading is not trustworthy
    "unclear",
]


class _FromScorer(ApiModel):
    model_config = ConfigDict(**{**ApiModel.model_config, "extra": "ignore"})


class PhoneOut(_FromScorer):
    """One aligned jamo. Not validated per sound (07 §1): never shown to learners as a judgement."""

    token: str = Field(max_length=8)
    value: float = Field(ge=0, le=1)
    chip: float = Field(ge=0, le=1)
    t0: float
    t1: float
    silent_h: bool = False
    validated: Literal[False] = False


class TherapistOut(_FromScorer):
    raw: float = Field(ge=0, le=100, description="Mean scorer posterior over aligned jamo × 100 (model scale).")
    display: float = Field(ge=0, le=100, description="2026-09-25 display scale; validation numbers live here.")
    scale: str = Field(max_length=40)
    mdc95: float = Field(description="Minimal detectable change (95 %) on the display scale: compare takes ± this.")
    calibrated_value: float
    calibrated: bool = Field(description="False until an isotonic table is fitted on SLP labels.")
    calibration: str = Field(max_length=40)
    phones: list[PhoneOut] = Field(default_factory=list, max_length=200)


class ScoreQualityOut(_FromScorer):
    snr_db: float | None = None
    speech_ms: int | None = None
    mismatch: float | None = None
    noisy: bool = False


class ScoreTimingOut(_FromScorer):
    infer_ms: int | None = None
    total_ms: int | None = None


class RecheckOut(_FromScorer):
    """'다시 들어 볼 소리' (decision 0030): one letter of the sentence to listen to once more. No score, no probability.
    ``syllable`` counts the sentence's Hangul syllables from 0, ``token`` is the sound's position-tagged jamo (o:ㅂ = onset),
    ``alt`` the same-kind sound that fit the recording better there (shown as 'ㅂ이 ㅁ처럼 들렸어요'; absent from older scorers)."""

    syllable: int = Field(ge=0, le=200)
    token: str = Field(max_length=8)
    alt: str | None = Field(default=None, max_length=8)
    t0: float | None = None
    t1: float | None = None


class HeardOut(_FromScorer):
    """'이렇게 들렸어요': the scorer model's own free reading of the recording, written as Hangul **as pronounced**
    (밥을 → 바블), not spelled. Derived from the learner's speech: returned in this response only, never logged or stored.
    No language model and no spelling step, so it can be misspelt; ``confidence`` (mean best-path probability, 0..1)
    and ``dropped`` (sounds that fit no syllable) tell how shaky the reading was."""

    text: str = Field(max_length=600)
    syllables: int = Field(ge=0, le=600)
    dropped: int = Field(default=0, ge=0, le=600)
    confidence: float | None = Field(default=None, ge=0, le=1)
    form: Literal["pronounced", "spelled"] = Field(
        default="pronounced", description="'spelled' (recognizer, written as normal Korean) or 'pronounced' (CTC fallback, written as sounded)."
    )


class ScorerOut(_FromScorer):
    status: Literal["scored", "abstain"]
    band: Band | None = None
    score: int | None = Field(
        default=None, ge=0, le=100,
        description="Learner-facing 0-100 score (BAND 2026-12-17): display minus a penalty when the free reading disagrees with the target, "
        "capped when a sound was flagged, kept inside the band's range (high 80-100, mid 50-79, low 0-49); 0-30 when the reading was a "
        "different sentence (abstain 'mismatch'); null for other abstentions. therapist.display is unchanged.",
    )
    abstain: AbstainReason | None = None
    therapist: TherapistOut | None = None
    quality: ScoreQualityOut | None = None
    recheck: list[RecheckOut] = Field(default_factory=list, max_length=2)
    heard: HeardOut | None = Field(default=None, description="What the model heard; absent when the audio never reached the model.")
    scorer_version: str | None = Field(default=None, max_length=80)
    timing: ScoreTimingOut | None = None


class CandidateDistanceOut(_FromScorer):
    index: int = Field(ge=0, le=4, description="Position in the ``expected`` list that was sent.")
    distance: float = Field(ge=0, le=1)


class ExpectedOut(_FromScorer):
    """Did the learner say one of the expected sentences? ``match`` (yes, ``best`` is which), ``differ`` (clearly not),
    ``unsure`` (say it once more; never shown as 'wrong'). ``distance``: syllable edit distance (0 same … 1 nothing shared)
    between the free reading and the closest candidate; ``candidates`` has one entry per sentence sent, in order."""

    verdict: Literal["match", "differ", "unsure"]
    best: int | None = Field(default=None, ge=0, le=4)
    distance: float = Field(ge=0, le=1)
    primed_distance: float | None = Field(default=None, ge=0, le=1)
    candidates: list[CandidateDistanceOut] = Field(default_factory=list, max_length=5)
    rule: str | None = Field(default=None, max_length=40)


class RecognizeOut(_FromScorer):
    """The scorer's answer without a target sentence: ``heard`` or an abstention (signal reasons, or busy/unavailable here)."""

    status: Literal["heard", "abstain"]
    engine: Literal["whisper", "ctc"] = Field(
        default="ctc", description="'whisper' = the GPU recognizer (usable text); 'ctc' = the scorer's own reading (not reliable: do not show)."
    )
    heard: HeardOut | None = None
    expected: ExpectedOut | None = Field(default=None, description="Only with ``expected`` sentences and the whisper engine.")
    abstain: AbstainReason | None = None
    quality: ScoreQualityOut | None = None
    scorer_version: str | None = Field(default=None, max_length=80)
    timing: ScoreTimingOut | None = None


class SpeakingHeardOut(ApiModel):
    duration_ms: int
    peak_dbfs: float
    active_level_dbfs: float | None
    active_ratio: float
    clipped: bool
    recognition: RecognizeOut = Field(description="A reading or an abstention, never an error.")


class SpeakingCheckOut(ApiModel):
    duration_ms: int
    peak_dbfs: float
    active_level_dbfs: float | None
    active_ratio: float
    clipped: bool
    scorer: ScorerOut | None = Field(
        default=None, description="null when no sentence was sent; otherwise a result or an abstention, never an error."
    )
    reference_only: Literal[True] = True
