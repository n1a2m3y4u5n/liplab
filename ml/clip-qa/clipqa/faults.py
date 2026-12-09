"""Synthetic faults for validating the detector (we cannot listen, so we break clean clips on purpose).

Signal faults change the audio, text faults change the intended text and keep the audio (the read-back sees a clip
that says something else — the same situation as a TTS voice mispronouncing the text):

  trunc{100,150,200}   the last N ms of speech cut off, file ends right there (an engine stopping early)
  truncpad{100,150,200} the same, then a 10 ms fade and 150 ms of silence (cut, then padded by a normaliser)
  white{20,10} / babble{20,10}  noise over the whole clip at that SNR (dB, re the active speech level)
  clip{6,12}           +6 / +12 dB gain with hard clipping at full scale
  quiet                −15 dB
  word                 one word replaced by another word with the same number of syllables
  syllable             one syllable replaced by a random syllable
  jamo                 one consonant or vowel changed to a confusable one (ㄱ→ㅋ, ㅗ→ㅜ, ㄴ→ㅇ …)
"""
from __future__ import annotations

import random

import numpy as np

from liplab_scorer import jamo

from . import text as T

SR = 16000
SIGNAL = ["trunc100", "trunc150", "trunc200", "truncpad100", "truncpad150", "truncpad200",
          "white20", "white10", "babble20", "babble10", "clip6", "clip12", "quiet"]
TEXT = ["word", "syllable", "jamo"]
ALL = SIGNAL + TEXT


def speech_bounds(y: np.ndarray) -> tuple[int, int] | None:
    """(first, last+1) sample of the 10 ms windows above max(p99 − 35 dB, p10 + 6 dB) (apps/scorer's speech rule)."""
    n = SR // 100
    m = len(y) // n
    if m < 3:
        return None
    db = 10 * np.log10(np.mean(y[: m * n].astype(np.float64).reshape(m, n) ** 2, axis=1) + 1e-12)
    idx = np.nonzero(db > max(np.percentile(db, 99) - 35.0, np.percentile(db, 10) + 6.0))[0]
    return None if not len(idx) else (int(idx[0]) * n, int(idx[-1] + 1) * n)


def active_db(y: np.ndarray) -> float:
    b = speech_bounds(y)
    seg = y if b is None else y[b[0]:b[1]]
    return 10 * np.log10(np.mean(seg.astype(np.float64) ** 2) + 1e-12)


def truncate(y: np.ndarray, cut_ms: int, pad: bool) -> np.ndarray:
    b = speech_bounds(y)
    end = (b[1] if b else len(y)) - int(cut_ms * SR / 1000)
    out = y[: max(SR // 10, end)].copy()
    if not pad:
        return out
    f = int(0.01 * SR)
    out[-f:] *= 0.5 * (1 + np.cos(np.linspace(0, np.pi, f)))
    return np.concatenate([out, np.zeros(int(0.15 * SR), np.float32)])


def add_noise(y: np.ndarray, snr_db: float, noise: np.ndarray) -> np.ndarray:
    n = np.resize(noise, len(y)).astype(np.float64)
    target = active_db(y) - snr_db
    n *= 10 ** ((target - 10 * np.log10(np.mean(n**2) + 1e-12)) / 20)
    return (y + n).astype(np.float32)


def babble(others: list[np.ndarray], n: int, rng: np.random.Generator) -> np.ndarray:
    """Sum of 4 other clips, each looped from a random point (a crowd of talkers)."""
    out = np.zeros(n)
    for o in others[:4]:
        k = int(rng.integers(0, len(o)))
        out += np.resize(np.roll(o, -k), n)
    return out


def apply_signal(kind: str, y: np.ndarray, rng: np.random.Generator, others: list[np.ndarray]) -> np.ndarray:
    if kind.startswith("truncpad"):
        return truncate(y, int(kind[8:]), pad=True)
    if kind.startswith("trunc"):
        return truncate(y, int(kind[5:]), pad=False)
    if kind.startswith("white"):
        return add_noise(y, float(kind[5:]), rng.standard_normal(len(y)))
    if kind.startswith("babble"):
        return add_noise(y, float(kind[6:]), babble(others, len(y), rng))
    if kind.startswith("clip"):
        return np.clip(y * 10 ** (float(kind[4:]) / 20), -1.0, 1.0).astype(np.float32)
    if kind == "quiet":
        return (y * 10 ** (-15 / 20)).astype(np.float32)
    raise ValueError(kind)


# ---- text faults ----------------------------------------------------------------------------------------------------

_ONSET_NEAR = [set("ㄱㅋㄲ"), set("ㄷㅌㄸ"), set("ㅂㅍㅃ"), set("ㅈㅊㅉ"), set("ㅅㅆ"), set("ㄴㄷ"), set("ㅁㅂ"), set("ㄹㄴ"),
               set("ㅎㅇ")]
_VOWEL_NEAR = [("ㅏ", "ㅓ"), ("ㅗ", "ㅜ"), ("ㅓ", "ㅗ"), ("ㅡ", "ㅜ"), ("ㅣ", "ㅡ"), ("ㅑ", "ㅕ"), ("ㅛ", "ㅠ"), ("ㅏ", "ㅐ"),
               ("ㅓ", "ㅕ"), ("ㅗ", "ㅛ"), ("ㅜ", "ㅠ"), ("ㅘ", "ㅝ")]
_CODA_NEAR = [set("ㄴㅇㅁ"), set("ㄱㄷㅂ"), set("ㄹㄴ")]
_ONSETS = list("ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ")
_VOWELS = list("ㅏㅓㅗㅜㅡㅣㅐㅔㅑㅕㅛㅠ")
_CODAS = ["", "", "", "ㄱ", "ㄴ", "ㄹ", "ㅁ", "ㅂ", "ㅇ"]


def _hangul_positions(text: str) -> list[int]:
    return [i for i, c in enumerate(text) if "가" <= c <= "힣"]


def _differs(a: str, b: str) -> bool:
    ta, tb = T.target(a), T.target(b)
    return ta is not None and tb is not None and T.merged(ta.jamo_ids) != T.merged(tb.jamo_ids) and len(ta.groups) == len(tb.groups)


def _near_jamo(ch: str, rng: random.Random) -> str | None:
    o, n, c = jamo.decompose(ch)
    choices = []
    for g in _ONSET_NEAR:
        if o in g:
            choices += [("o", x) for x in sorted(g - {o})]
    for a, b in _VOWEL_NEAR:
        if n == a:
            choices.append(("n", b))
        elif n == b:
            choices.append(("n", a))
    for g in _CODA_NEAR:
        if c in g:
            choices += [("c", x) for x in sorted(g - {c})]
    rng.shuffle(choices)
    for kind, x in choices:
        try:
            return T.compose(x if kind == "o" else o, x if kind == "n" else n, x if kind == "c" else c)
        except ValueError:
            continue
    return None


def text_fault(kind: str, text: str, rng: random.Random, words_by_len: dict[int, list[str]]) -> str | None:
    """A changed intended text whose pronounced jamo differ from `text`, or None if none was found."""
    pos = _hangul_positions(text)
    if not pos:
        return None
    for _ in range(30):
        if kind == "jamo":
            i = rng.choice(pos)
            r = _near_jamo(text[i], rng)
            new = None if r is None else text[:i] + r + text[i + 1:]
        elif kind == "syllable":
            i = rng.choice(pos)
            r = T.compose(rng.choice(_ONSETS), rng.choice(_VOWELS), rng.choice(_CODAS))
            new = text[:i] + r + text[i + 1:]
        elif kind == "word":
            words = text.split()
            k = rng.choice([j for j, w in enumerate(words) if T.syllable_count(w)])
            w = words[k]
            core = "".join(c for c in w if "가" <= c <= "힣")
            pool = [x for x in words_by_len.get(len(core), []) if x != core]
            if not pool:
                return None
            words[k] = w.replace(core, rng.choice(pool)) if core in w else rng.choice(pool)
            new = " ".join(words)
        else:
            raise ValueError(kind)
        if new and new != text and _differs(text, new):
            return new
    return None


def word_pool(texts: list[str]) -> dict[int, list[str]]:
    """Hangul-only words of the corpus by syllable count (the replacement vocabulary for 'word')."""
    out: dict[int, set[str]] = {}
    for t in texts:
        for w in t.split():
            core = "".join(c for c in w if "가" <= c <= "힣")
            if core and T.target(core):
                out.setdefault(len(core), set()).add(core)
    return {k: sorted(v) for k, v in out.items()}
