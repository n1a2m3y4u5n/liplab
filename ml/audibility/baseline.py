"""Psychoacoustic baseline: SII band audibility × per-phoneme cue regions. Public numbers only; this is what ships.

For a listener with band thresholds T (dB HL, better ear, sii.band_thresholds):

- phoneme audibility  α_p = mean over efforts e of Σ_i c_p,i · A_i(H_i + L_p,i ; T_i, e)
- phoneme difficulty  1 − α_p
- contrast {p, q}     the bands where the two cue profiles differ, d_i ∝ |c_p,i − c_q,i|, must be audible at the
                      louder of the two levels: α_pq = mean_e Σ_i d_i · A_i(H_i + max(L_p,i, L_q,i); T_i, e)
- contrast set        mean over the pairs (or over the pairs with the answer, for one item); a syllable-count set
                      (배/배추) needs only the extra syllable's vowel to be heard: 1 − α_vowel.

Efforts = the four SII standard speech spectra (normal 62, raised 68, loud 75, shout 82 dB SPL), weighted equally:
the app's volume can be turned up, so a sound counts as hard when it stays hard across that range, and a severe
loss still gets an ordering instead of 'everything 0'. Every term is non-increasing in every threshold, so worse
thresholds never make a sound more audible (tests/test_baseline.py checks it numerically as well).
"""
from __future__ import annotations

from itertools import combinations

import numpy as np

import sii
from cues import PROFILES, key_of

EFFORT_WEIGHTS = {"normal": 0.25, "raised": 0.25, "loud": 0.25, "shout": 0.25}

_INI = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
_MED = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"]
_FIN = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ",
        "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
# a final is heard as one of seven (표준발음법 8–11항)
_FIN_REP = {"ㄲ": "ㄱ", "ㅋ": "ㄱ", "ㄳ": "ㄱ", "ㄺ": "ㄱ", "ㅅ": "ㄷ", "ㅆ": "ㄷ", "ㅈ": "ㄷ", "ㅊ": "ㄷ", "ㅌ": "ㄷ", "ㅎ": "ㄷ",
            "ㄵ": "ㄴ", "ㄶ": "ㄴ", "ㄼ": "ㄹ", "ㄽ": "ㄹ", "ㄾ": "ㄹ", "ㅀ": "ㄹ", "ㄻ": "ㅁ", "ㅍ": "ㅂ", "ㅄ": "ㅂ", "ㄿ": "ㅂ"}


def split(syl: str) -> tuple[str, str, str] | None:
    c = ord(syl) - 0xAC00
    if not 0 <= c <= 11171:
        return None
    return _INI[c // 588], _MED[(c % 588) // 28], _FIN[c % 28]


def contrast_keys(options: list[str]) -> tuple[str, list[str | None]] | None:
    """('pos', [cue key per option]) for the first jamo position where the options differ (first differing
    syllable), like the app's targetPhoneme; ('count', [vowel key of the extra syllable or None]) when the options
    differ in length. None when nothing differs or a syllable is not Hangul."""
    if len({len(o) for o in options}) > 1:
        n = min(len(o) for o in options)
        keys: list[str | None] = []
        for o in options:
            if len(o) == n:
                keys.append(None)
                continue
            s = split(o[n])
            keys.append(key_of("n:" + s[1]) if s else None)
        return "count", keys
    for i in range(len(options[0])):
        parts = [split(o[i]) for o in options]
        if any(p is None for p in parts):
            return None
        for k, tag in ((0, "o"), (1, "n"), (2, "c")):
            vals = [p[k] for p in parts]
            if len(set(vals)) > 1:
                out: list[str | None] = []
                for v in vals:
                    if tag == "c":
                        v = _FIN_REP.get(v, v)
                    silent = not v or (tag == "o" and v == "ㅇ")  # no final, or the silent initial ㅇ
                    out.append(None if silent else key_of(f"{tag}:{v}"))
                return "pos", out
    return None


class Listener:
    """Band thresholds → difficulties. Construct from app-style audiogram points or from band thresholds."""

    def __init__(self, thresholds: np.ndarray):
        self.T = np.asarray(thresholds, dtype=float)

    @classmethod
    def from_points(cls, points: list[dict]) -> "Listener | None":
        pts = sii.better_ear(points)
        return cls(sii.band_thresholds(pts)) if sii.usable(pts) else None

    def audibility(self, level: np.ndarray) -> np.ndarray:
        """effort-averaged band audibility of a component at ``level`` (dB re LTASS) per band"""
        return sum(w * sii.band_audibility(self.T, sii.HEADROOM + level, e) for e, w in EFFORT_WEIGHTS.items())

    def phoneme(self, key: str) -> float:
        c, lev = PROFILES[key]
        return 1.0 - float(np.sum(c * self.audibility(lev)))

    def pair(self, p: str, q: str) -> float:
        cp, lp = PROFILES[p]
        cq, lq = PROFILES[q]
        d = np.abs(cp - cq)
        if d.sum() < 1e-9:
            return max(self.phoneme(p), self.phoneme(q))
        d = d / d.sum()
        return 1.0 - float(np.sum(d * self.audibility(np.maximum(lp, lq))))

    def contrast(self, options: list[str], answer: str | None = None) -> float | None:
        ck = contrast_keys(options)
        if ck is None:
            return None
        kind, keys = ck
        if kind == "count":
            vals = [self.phoneme(k) for k in keys if k]
            return float(np.mean(vals)) if vals else None
        idx = list(range(len(options)))
        pairs = [(a, b) for a, b in combinations(idx, 2) if keys[a] and keys[b] and keys[a] != keys[b]]
        if answer is not None and answer in options:
            ai = options.index(answer)
            pairs = [pr for pr in pairs if ai in pr] or pairs
        if not pairs:
            return None
        return float(np.mean([self.pair(keys[a], keys[b]) for a, b in pairs]))

    def all_phonemes(self) -> dict[str, float]:
        return {k: self.phoneme(k) for k in PROFILES}

    def sii(self, effort: str = "normal") -> float:
        return sii.sii(self.T, effort)


def from_octaves(db: dict[int, float] | list[float]) -> Listener:
    """Archetype helper: thresholds at the audiogram grid (dict hz→dB or list over sii.AUDIOGRAM_FREQS)."""
    if not isinstance(db, dict):
        db = dict(zip(sii.AUDIOGRAM_FREQS, db))
    return Listener(sii.band_thresholds(sorted((float(h), float(v)) for h, v in db.items())))
