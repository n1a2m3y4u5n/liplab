"""The QA rules: which measured numbers flag a clip, and why. Pure (no models).

The fitted thresholds (text, end, noise) live in thresholds.json next to this file, written by ``python -m clipqa fit``
(chosen on half of the texts, reported on the other half: out/validation.json, docs/03-ml/clip-qa.md). Change them
only with a new fit. The fixed ones below come from the library's mastering, not from a fit.

Reason codes (the app's `qa` field and the review list carry them):
  text       the recogniser reads something else: jamo CER above the bucket's limit, the intended text far less likely
             than the recogniser's best reading (CTC log-likelihood ratio per token), or two neighbouring
             syllables the aligner can't find
  end        the ending looks cut off: no silence after the speech, the speech still loud in its last 30 ms, or a final
             syllable both very short and barely recognised
  noise      background noise: active speech level − noise floor (silence around the speech) below the limit
  clip       samples at full scale
  level      active speech level far from the library's −24 dBFS
  silence    no silence before the speech (a cut-off start) or a long silence before/after it
  align      the text can't be forced onto the audio (nothing to time, nothing to trust)
  silent     no speech found
  unchecked  the label path can't pronounce the text (digits, Latin …): a person must listen
  heard      a person listened and rejected it (ml/clip-qa/heard.json; an "ok" there clears every flag)
"""
from __future__ import annotations

import json
from pathlib import Path

from . import text as T

VERSION = "clip-qa rules 2026-12-09"
FILE = Path(__file__).with_name("thresholds.json")
LOW_CONF = 0.05  # a syllable "not found": mean posterior of its jamo below this

FIXED: dict = {
    "clipSamples": 3,           # the old app's sound QA: 3+ samples at |x| ≥ 0.99 = fail
    "levelDb": [-32.0, -16.0],  # active level; the library is normalised to −24 dBFS (decoded Ogg measures −28 … −18.5)
    "leadMs": [30, 700],        # the library has 100–370 ms before the speech
    "trailMaxMs": 900,          # … and at most 410 ms after it
}
TH: dict = {}


def load(path: Path = FILE) -> dict:
    """(Re)load the fitted thresholds; the module does this once on import."""
    TH.clear()
    TH.update(FIXED)
    if path.exists():
        TH.update(json.loads(path.read_text(encoding="utf-8"))["thresholds"])
    return TH


def bucket(text: str) -> str:
    """'1' one syllable · 'short' 2–4 syllables (words, short phrases) · 'long' 5+. By length, not by spaces: the
    recogniser's per-token numbers are as noisy for "비 와요" as for "가방"."""
    n = T.syllable_count(text)
    return "1" if n <= 1 else "short" if n <= 4 else "long"


def describe() -> dict:
    return {"version": VERSION, **TH}


def low_run(m: dict) -> int:
    """Longest run of neighbouring syllables whose jamo the aligner's path barely finds."""
    best = cur = 0
    for c in m.get("sylConf") or []:
        cur = cur + 1 if c < LOW_CONF else 0
        best = max(best, cur)
    return best


def text_bad(m: dict, th: dict) -> bool:
    return m.get("cer", 0) > th["cer"] or m.get("llr", 0) < th["llr"] or low_run(m) >= th.get("lowRun", 99)


def end_bad(m: dict, th: dict) -> bool:
    return (m.get("trailMs", 999) < th["trailMinMs"] or m.get("endDb", -99) > th["endDb"]
            or (m.get("lastConf", 1) < th["lastConf"] and m.get("lastSylMs", 999) < th["lastSylMs"]))


def judge(m: dict, text: str) -> list[str]:
    """Reason codes for one clip's measurements (measure.measure output); [] = passed."""
    if not TH.get("text"):
        raise RuntimeError(f"no fitted thresholds at {FILE}: run `python -m clipqa fit`")
    if m.get("unsupported") or T.target(text) is None:
        return ["unchecked"]
    if not m.get("speech", True):
        return ["silent"]
    out: list[str] = []
    if not m.get("aligned", False):
        out.append("align")
    if text_bad(m, TH["text"][bucket(text)]):
        out.append("text")
    if end_bad(m, TH["end"]):
        out.append("end")
    if m.get("snrDb", 99) < TH["noiseSnrDb"]:
        out.append("noise")
    if m.get("nClip", 0) >= TH["clipSamples"]:
        out.append("clip")
    lo, hi = TH["levelDb"]
    if not lo <= m.get("activeDb", -24) <= hi:
        out.append("level")
    a, b = TH["leadMs"]
    if not a <= m.get("leadMs", 150) <= b or m.get("trailMs", 0) > TH["trailMaxMs"]:
        out.append("silence")
    return out


load()
