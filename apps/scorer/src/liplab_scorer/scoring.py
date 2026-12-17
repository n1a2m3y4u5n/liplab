"""D-GOP sentence scoring and abstention, given the two models' log-probabilities (pure; tests use synthetic ones).

Score (old dgop.py / dgop_acoustic.py, 2026-09-15 formula): the aligner forced-aligns the target jamo; for each jamo
the scorer's mean posterior over that span is the jamo's value (naive GOP); the sentence raw score is the mean over
aligned, scorable jamo × 100. Per-jamo "chip" values use the old E1 rule (max of the span mean and each frame in
[start−1, end+1]) — kept for the therapist view only: no sound is validated yet (07 §1: chips grey until per-sound
AUC ≥ 0.80, false flags ≤ 10 %, weighted κ ≥ 0.60), so ``validated`` is always False and the learner sees none.

Abstain (07 §2 "보류가 첫 장치다") instead of scoring when:
- ``no_speech``  nothing rises above the noise floor;
- ``low_snr``    estimated SNR < 10 dB;
- ``too_short``  speech span < max(0.35 s, 0.08 s × syllables) — faster than ~12 syllables/s is not a reading;
                 for one- or two-syllable targets (낱말 판, SPEAK34) the floor is 0.20 s instead of 0.35 s: synthetic
                 two-syllable words read 0.28–0.34 s and 10 % were refused (SCORER 12-17). Sentences are unchanged;
- ``too_long``   speech span > 12 s (latency target is for ≤ 10 s utterances; upload cap 15 s);
- ``alignment``  forced alignment failed, or > 40 % of jamo sit on blank-dominated frames, or > 25 % of spans are
                 longer than 0.5 s (a token swallowing a pause: the path was forced through speech that isn't there);
- ``mismatch``   the aligner's free (greedy) decoding is far from the target: jamo edit distance / target length > 0.70.
Thresholds are provisional (bench on TTS + silence/noise/wrong-sentence probes, scripts/bench.py); they get
pre-registered with real app recordings in M5.
"""
from __future__ import annotations

from dataclasses import dataclass

import torch

from . import calibration, ctc_align, jamo

FRAME_S = 0.02  # wav2vec2 conv stride 320 @ 16 kHz
SNR_MIN_DB = 10.0
# Scored but noisy: on TTS takes the median display score fell from 87 (clean) to 69 at ~15 dB and 59 at ~13 dB
# (scripts/bench.py, 2026-12-09), so below 20 dB the learner is told the room may have pulled the result down.
NOISY_DB = 20.0
# A refusal for 'mismatch' or 'alignment' while the room is this loud is the room's doing, not the reader's: with
# babble at a nominal 10 dB the aligner reads the background talkers as extra words and 71 % of correct reads came back
# 'mismatch' (docs/03-eval/speaking-robustness-2026-12-14.md). Whether we refuse is unchanged; only the reason shown
# is 'low_snr' ("조용한 곳에서 다시"), never "다른 말로 들렸어요". The estimator reads ~3 dB above the nominal SNR
# (nominal 20 dB → ~22-23, nominal 10 dB → ~14), so 25 covers a nominal 20 dB room and below; a quiet room reads ≥ 30.
NOISE_RELABEL_DB = 25.0
MIN_SPEECH_S = 0.35
MIN_SPEECH_SHORT_S = 0.20  # 1–2 syllable targets (낱말)
MIN_S_PER_SYLLABLE = 0.08
MAX_SPEECH_S = 12.0
BLANK_DOMINATED = 0.5  # mean blank posterior over a token's span above this = token placed on blank frames
MAX_BLANK_RATIO = 0.40
LONG_SPAN_FRAMES = 25  # 0.5 s
MAX_LONG_RATIO = 0.25
MAX_MISMATCH = 0.70  # BAND 12-17: 0.75→0.70(합성 다른 문장 읽기 보류 84→90%대, 사람 낭독 보류 0.8→1.0%)
# BAND 12-17(사장님 '뭘 하든 아주 가까워요만'): 학습자 띠 상한. 점수 숫자(therapist)는 그대로, 칸만 낮춘다.
# - mismatch(= 1 − 정렬기 자유 읽기와 목표의 자모 일치율) > 0.5 → mid 까지. 0.5 는 사람 낭독(Zeroth 개발) 약 90% 분위라
#   더 낮추면 맞게 읽은 사람 말이 크게 깎인다(일치 90% 미만 mid 로 하면 사람 high 98%→12%).
# - '다시 들어 볼 소리'가 글자를 짚음, 또는 기준표 문장에서 그 점수가 tau_mid 를 넘음 → mid 까지.
# - 문장이 아예 다르면 MAX_MISMATCH(0.70) 넘어 보류 'mismatch'("화면의 문장과 다르게 들렸어요").
# 근거와 표: docs/03-eval/band-cap-2026-12-17.md
BAND_MID_MISMATCH = 0.50
_BANDS = ("low", "mid", "high")


def cap_band(band: str, mismatch: float | None, rechecked: bool, near: bool = False) -> tuple[str, str | None]:
    """→ (band, 상한 이유 또는 None). 이유: 'mismatch' | 'recheck' | 'near'."""
    i = _BANDS.index(band)
    if i < 2:
        return band, None
    if mismatch is not None and mismatch > BAND_MID_MISMATCH:
        return "mid", "mismatch"
    if rechecked:
        return "mid", "recheck"
    if near:
        return "mid", "near"
    return band, None


# 학습자용 0~100 점수(BAND 12-17, 사장님 '숫자로'): 기존 display(소리값 평균을 펼친 값)는 소리 하나 틀림·다른 문장에도 80~90 이라
# 그대로 쓰지 않는다. display 에서 자모 일치율이 75% 아래로 떨어진 만큼 빼고, 띠 상한 이유에 따라 위를 막은 뒤, 최종 띠의 구간
# (high 80~100, mid 50~79, low 0~49)에 맞춘다. 문장이 다르게 들려 보류되면 0~30(일치율 × 40). 그 밖의 보류는 점수 없음.
SCORE_RANGE = {"high": (80, 100), "mid": (50, 79), "low": (0, 49)}
SCORE_CAP = {"recheck": 62, "near": 72, "mismatch": 70}


def learner_score(display: float | None, mismatch: float | None, band: str | None, cap_reason: str | None,
                  abstain: str | None = None) -> int | None:
    if abstain is not None:
        if abstain == "mismatch" and mismatch is not None:
            return int(round(min(30.0, max(0.0, 40.0 * (1.0 - mismatch)))))
        return None
    if display is None or band not in SCORE_RANGE:
        return None
    s = float(display) - 40.0 * max(0.0, (mismatch or 0.0) - 0.25)
    if cap_reason in SCORE_CAP:
        s = min(s, SCORE_CAP[cap_reason])
    lo, hi = SCORE_RANGE[band]
    return int(round(min(hi, max(lo, s))))


@dataclass(frozen=True)
class Thresholds:
    snr_min_db: float = SNR_MIN_DB
    min_speech_s: float = MIN_SPEECH_S
    min_speech_short_s: float = MIN_SPEECH_SHORT_S
    min_s_per_syllable: float = MIN_S_PER_SYLLABLE
    max_speech_s: float = MAX_SPEECH_S
    max_blank_ratio: float = MAX_BLANK_RATIO
    max_long_ratio: float = MAX_LONG_RATIO
    max_mismatch: float = MAX_MISMATCH


DEFAULT = Thresholds()


def pre_inference_abstain(speech_s: float, active_s: float, snr_db: float | None, syllables: int,
                          th: Thresholds = DEFAULT) -> str | None:
    """Reasons decidable from the signal alone (no model time spent)."""
    if snr_db is None or active_s < 0.1:
        return "no_speech"
    if speech_s > th.max_speech_s:
        return "too_long"
    floor = th.min_speech_short_s if 1 <= syllables <= 2 else th.min_speech_s
    if speech_s < max(floor, th.min_s_per_syllable * syllables):
        return "too_short"
    if snr_db < th.snr_min_db:
        return "low_snr"
    return None


def noise_reason(reason: str, snr_db: float | None) -> str:
    """The reason to show: a model-side refusal in a loud room is reported as the room (see NOISE_RELABEL_DB)."""
    if reason in ("mismatch", "alignment") and snr_db is not None and snr_db < NOISE_RELABEL_DB:
        return "low_snr"
    return reason


def greedy_tokens(log_probs: torch.Tensor, blank: int = 0, delim: int = 2) -> list[int]:
    """Best-path CTC decoding: argmax per frame, collapse repeats, drop blanks and word boundaries."""
    ids = log_probs.argmax(dim=-1).tolist()
    out: list[int] = []
    prev = None
    for i in ids:
        if i != prev and i not in (blank, delim):
            out.append(i)
        prev = i
    return out


def edit_distance(a: list[int], b: list[int]) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y))
        prev = cur
    return prev[-1]


def score_log_probs(tokens: list[str], aligner_lp: torch.Tensor, scorer_lp: torch.Tensor, offset_s: float = 0.0,
                    silent_h: set[int] | None = None, th: Thresholds = DEFAULT,
                    table: calibration.Isotonic = calibration.PLACEHOLDER) -> dict:
    """→ {"status": "scored", band, therapist{…}, quality{…}} or {"status": "abstain", "abstain": reason, quality{…}}."""
    vocab = jamo.VOCAB
    blank = vocab[jamo.PAD]
    ids = [vocab[t] for t in tokens]
    target_jamo = [i for i, t in zip(ids, tokens) if jamo.is_scorable(t)]
    T = int(aligner_lp.shape[0])
    decoded = greedy_tokens(aligner_lp, blank, vocab[jamo.WORD_DELIM])
    mismatch = edit_distance(decoded, target_jamo) / max(1, len(target_jamo))
    quality: dict = {"frames": T, "mismatch": round(mismatch, 3)}
    try:
        labels, _ = ctc_align.forced_align(aligner_lp, ids, blank=blank)
        spans = ctc_align.token_spans(labels, ids, blank=blank)
    except ValueError:
        return {"status": "abstain", "abstain": "alignment", "quality": quality}

    a_blank = aligner_lp[:, blank].exp()
    scorer_p = scorer_lp.exp()
    phones: list[dict] = []
    values: list[float] = []
    blank_dom = long_spans = n_scorable = 0
    for i, (tok, tid, sp) in enumerate(zip(tokens, ids, spans)):
        s, e = sp["start"], sp["end"]
        if not jamo.is_scorable(tok):
            continue
        n_scorable += 1
        if float(a_blank[s : e + 1].mean()) > BLANK_DOMINATED:
            blank_dom += 1
        if e - s + 1 > LONG_SPAN_FRAMES:
            long_spans += 1
        dist = scorer_p[s : e + 1].mean(dim=0)
        value = float(dist[tid])
        lo, hi = max(0, s - 1), min(T - 1, e + 1)
        chip = max(value, float(scorer_p[lo : hi + 1, tid].max()))
        values.append(value)
        phones.append({
            "token": tok,
            "value": round(min(1.0, max(0.0, value)), 4),
            "chip": round(min(1.0, max(0.0, chip)), 4),
            "t0": round(offset_s + s * FRAME_S, 3),
            "t1": round(offset_s + (e + 1) * FRAME_S, 3),
            "silentH": bool(silent_h and i in silent_h),
            "validated": False,
        })
    blank_ratio = blank_dom / max(1, n_scorable)
    long_ratio = long_spans / max(1, n_scorable)
    quality.update({"blankRatio": round(blank_ratio, 3), "longSpanRatio": round(long_ratio, 3)})
    if not values or blank_ratio > th.max_blank_ratio or long_ratio > th.max_long_ratio:
        return {"status": "abstain", "abstain": "alignment", "quality": quality}
    if mismatch > th.max_mismatch:
        return {"status": "abstain", "abstain": "mismatch", "quality": quality}

    raw = round(sum(values) / len(values) * 100.0, 1)
    display = calibration.to_display(raw)
    cal = round(table(display), 3)
    return {
        "status": "scored",
        "band": table.band(cal),
        "therapist": {
            "raw": raw,
            "display": display,
            "scale": calibration.DISPLAY_SCALE,
            "mdc95": calibration.MDC95,
            "calibratedValue": cal,
            "calibrated": table.fitted,
            "calibration": table.version,
            "phones": phones,
        },
        "quality": quality,
    }
