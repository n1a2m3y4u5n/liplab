"""Frozen analysis constants of docs/03-ml/dgop-gate-prereg.md. Changing anything here after the freeze is a protocol
deviation: record it in the prereg's change log and label the result 'post hoc'. run_gate stamps the SHA-256 of every
gate/*.py file into the verdict so a reader can check nothing moved after the freeze.
"""
from __future__ import annotations

SEED = 20261209                 # bootstrap, speaker split, synthetic mismatch pairs
BOOTSTRAP = 2000                # speaker-cluster bootstrap replicates
CI_LEVEL = 0.95                 # two-sided percentile interval; '≥' criteria use its lower end, '≤' its upper end
CAL_FRACTION = 0.40             # share of speakers (per group) that fit the calibration table; the rest are test speakers
MISMATCH_PER_RECORDING = 3      # synthetic 'different sentence' pairs per correctly read recording
ECE_BINS = 10                   # equal-mass bins (sorted by predicted value, np.array_split; ties split in sort order)
MIN_SHARE = 0.80                # a criterion is '판정 불가(표본 부족)' below this share of the planned speakers

# Calibrated bands (output = P(SLP accepts the reading)); the placeholder keeps 50/65 on the display scale.
BAND_LOW = 0.50
BAND_HIGH = 0.80

# Chip categories from the scorer's per-jamo `chip` value × 100 (old E1 rule: ≥70 green, 45–69 orange, <45 red).
CHIP_FLAG = 45.0                # below → '확인 필요' (category 2)
CHIP_OK = 70.0                  # at or above → category 0
KAPPA_WEIGHTS = "linear"
CHIP_MIN_ERR_TOKENS = 20        # per sound, SLP-labelled errors needed to judge it
CHIP_MIN_OK_TOKENS = 100        # per sound, SLP-labelled correct tokens needed
CHIP_MIN_SPEAKERS = 10

PLAN_PAIR_SPEAKERS = {"general": 20, "hi": 15}   # 07 §1 짝 소리 점검: 일반 20 + 청각장애 15명
VOT_MIN_TOKENS = 200
VOT_MIN_SPEAKERS = 10

# Sample plan (07 §1): app-mic recordings, general 30 + cochlear-implant/hearing-aid 20, 8 devices, quiet + noise.
PLAN_SPEAKERS = {"general": 30, "hi": 20}
PLAN_DEVICES = 8
PLAN_CONDITIONS = ("quiet", "noise")

# Signal-level abstains do not depend on whether the recording matches the target sentence: they count toward
# coverage (abstain rate) but are left out of discrimination. Content abstains are the scorer's answer to the pair
# (recording, sentence) and rank below every score. `too_short` is content: its limit is 0.08 s × the target's
# syllables, so it fires when a short recording is scored against a longer sentence (seen in the TTS dry run).
SIGNAL_ABSTAINS = frozenset({"no_speech", "too_long", "low_snr", "bad_audio", "unsupported_text"})
MODEL_ABSTAINS = frozenset({"alignment", "mismatch", "too_short"})

# 07 §1 thresholds, copied verbatim. op: '>=' → judged on the CI lower end, '<=' → upper end, 'within' → both ends.
THRESHOLDS = {
    "S1": (">=", 0.92), "S2": (">=", 0.85), "S3": ("<=", 0.10), "S4": ("within", 0.10), "S5": ("<=", 0.05),
    "S6": (">=", 0.70),
    "C1": (">=", 0.80), "C2": ("<=", 0.10), "C3": ("<=", 1.0), "C4": (">=", 0.60),
    "P1": (">=", 0.90), "P2": (">=", 0.80), "P3": ("<=", 0.30),
    "A1": ("<=", 15.0),
}

FALLBACK = {  # 07 §1 '미달 시' → what the app does (also for '판정 불가': nothing ships without '통과')
    "sentence": ("그래프만", "speaking.referenceScore = off: 높낮이·크기 그래프만 보인다"),
    "chips": ("회색", "speaking.soundChips = grey: 통과한 소리가 없으면 모든 칩 회색"),
    "pair": ("끔", "speaking.pairCheck = off"),
    "airflow": ("끔", "speaking.airflowBar = off"),
}
