"""Intended text → CTC target tokens, grouped by Hangul syllable (the unit the app's `syl` timing counts)."""
from __future__ import annotations

import re
from dataclasses import dataclass

from liplab_scorer import jamo

HANGUL = re.compile("[가-힣]")
# Vowels standard Seoul speech no longer keeps apart (ㅐ=ㅔ, ㅒ=ㅖ, ㅙ=ㅞ=ㅚ): a read-back that swaps them is not an error.
_MERGE = {"n:ㅐ": "n:ㅔ", "n:ㅒ": "n:ㅖ", "n:ㅙ": "n:ㅚ", "n:ㅞ": "n:ㅚ"}
MERGED_ID = {jamo.VOCAB[a]: jamo.VOCAB[b] for a, b in _MERGE.items()}


def syllable_count(text: str) -> int:
    """Hangul syllables in `text` (spaces and punctuation dropped), as apps/web counts them."""
    return len(HANGUL.findall(text))


@dataclass(frozen=True)
class Target:
    text: str
    tokens: list[str]          # jamo CTC tokens with "|" between words (the models' training labels)
    ids: list[int]
    groups: list[list[int]]    # token indices per Hangul syllable, in text order
    scorable: list[int]        # token indices that are jamo (not "|")

    @property
    def jamo_ids(self) -> list[int]:
        return [self.ids[i] for i in self.scorable]


def target(text: str) -> Target | None:
    """None when the label path can't pronounce `text` (digits, Latin …) or the syllables don't line up with it."""
    if not text or jamo.unsupported_chars(text):
        return None
    tokens: list[str] = []
    groups: list[list[int]] = []
    for word in text.split():
        syl = jamo.pronounced_syllables(word)
        if not syl:
            continue
        if tokens:
            tokens.append(jamo.WORD_DELIM)
        for onset, nucleus, coda in syl:
            g = []
            for tok in (("o:" + onset) if onset else None, "n:" + nucleus, ("c:" + coda) if coda else None):
                if tok:
                    g.append(len(tokens))
                    tokens.append(tok)
            groups.append(g)
    if not tokens or tokens != jamo.text_to_tokens(text) or len(groups) != syllable_count(text):
        return None
    ids = [jamo.VOCAB[t] for t in tokens]
    return Target(text, tokens, ids, groups, [i for i, t in enumerate(tokens) if jamo.is_scorable(t)])


def merged(ids: list[int]) -> list[int]:
    return [MERGED_ID.get(i, i) for i in ids]


def edit_distance(a: list[int], b: list[int]) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y))
        prev = cur
    return prev[-1]


def jamo_error_rate(decoded: list[int], tgt: list[int]) -> float:
    """Jamo-level CER (the 'character' of a jamo CTC model): edit distance / target length, merged vowels equal."""
    return edit_distance(merged(decoded), merged(tgt)) / max(1, len(tgt))


def compose(onset: str, nucleus: str, coda: str = "") -> str:
    i = jamo._INITIALS.index(onset)
    m = jamo._MEDIALS.index(nucleus)
    f = jamo._FINALS.index(coda)
    return chr(0xAC00 + (i * 21 + m) * 28 + f)
