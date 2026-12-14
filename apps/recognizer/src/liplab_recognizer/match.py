"""Text side of the recognizer: normalise, distance, and the 'did they say the expected sentence?' verdict.

Everything compares **Hangul syllables only** (spaces, punctuation, digits and Latin are dropped on both sides), so
"예약하고 왔어요." and "예약 하고 왔어요" are the same. Distance = edit distance ÷ the longer side (0 = same, 1 = nothing
shared). The verdict has three answers on purpose: ``match`` (heard what was expected), ``differ`` (clearly something
else) and ``unsure`` (in between): a wrong 'match' or 'differ' is worse for a learner than 'say it once more'.
"""
from __future__ import annotations

from dataclasses import dataclass

MAX_EXPECTED = 5
MAX_EXPECTED_CHARS = 80


def norm(s: str) -> str:
    return "".join(c for c in s if "가" <= c <= "힣")


def lev(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y))
        prev = cur
    return prev[-1]


def dist(a: str, b: str) -> float:
    a, b = norm(a), norm(b)
    return lev(a, b) / max(1, len(a), len(b))


def clean_expected(items: list[str]) -> list[str]:
    """The candidate sentences as the recognizer compares them: Hangul-only checked, deduplicated, capped."""
    out: list[str] = []
    for t in items[: MAX_EXPECTED * 4]:  # look a little past the cap: blanks and duplicates do not use up a slot
        t = " ".join((t or "").split())[:MAX_EXPECTED_CHARS]
        if norm(t) and t not in out:
            out.append(t)
        if len(out) == MAX_EXPECTED:
            break
    return out


def prompt_for(expected: list[str]) -> str | None:
    """The text handed to the recognizer as context (initial prompt): the candidates, nothing else."""
    return " ".join(expected) if expected else None


@dataclass(frozen=True)
class Rule:
    """Thresholds of the two-pass verdict (SPKREC2). The recognizer reads the recording twice: ``free`` (no context) and
    ``primed`` (the candidates handed over as context). ``primed`` only echoes a candidate when the audio supports it,
    ``free`` is the honest reading; asking both is what keeps a primed model from just agreeing with what it was told.

      match  : the closest candidate is within ``primed_match_max`` of the primed text AND ``free_match_max`` of the free text,
               and when the primed text is not exactly the candidate the context must have helped (free farther than primed):
               if both readings agree on the same one-syllable difference the audio supports it, so it is not a match
      differ : the closest candidate is farther than ``primed_differ_min`` from the primed text
      unsure : in between (the learner is asked to say it once more, never told they are wrong)
    """

    primed_match_max: float = 0.2
    free_match_max: float = 0.6
    primed_differ_min: float = 0.5
    version: str = "turbo-2026-12-14b"


DEFAULT = Rule()


def judge(free: str, primed: str | None, expected: list[str], rule: Rule = DEFAULT) -> dict:
    """Closest candidate and the verdict. ``free``/``primed`` are recognizer texts (any spelling/spacing).
    Without a primed reading (``primed is None``) only the free reading decides, with the same thresholds on it."""
    rows = []
    for i, c in enumerate(expected):
        d_free = dist(free, c)
        d_primed = dist(primed, c) if primed is not None else d_free
        rows.append((d_primed, d_free, i))
    d_p, d_f, best = min(rows)
    helped = primed is None or d_p == 0 or d_f > d_p
    if d_p <= rule.primed_match_max and d_f <= rule.free_match_max and helped:
        verdict = "match"
    elif d_p > rule.primed_differ_min:
        verdict = "differ"
    else:
        verdict = "unsure"
    return {
        "verdict": verdict,
        "best": best if verdict != "differ" else None,
        "distance": round(d_f, 3),
        "primedDistance": None if primed is None else round(d_p, 3),
        "candidates": [{"index": i, "distance": round(f, 3)} for _p, f, i in sorted(rows, key=lambda r: r[2])],
        "rule": rule.version,
    }
