"""'이렇게 들렸어요': the aligner's own free (greedy CTC) reading of the recording, written back as Hangul.

The aligner is a CTC model over position-tagged jamo (onset ``o:`` / nucleus ``n:`` / coda ``c:`` + word boundary ``|``).
Decoding it without a target sentence gives what the model *heard*, in the labels it was trained on: the sound as it is
pronounced (표준 발음: 밥을 → 바블, 같이 → 가치), not the spelling. We put the tokens back into syllable blocks, so the
text is "소리 나는 대로 적은 글". There is no language model and no spelling step, so the text can be misspelt
(…and often is, for short words: 오리 → 우리, see docs/03-ml/clip-qa.md) and is only as good as the acoustic model.

Privacy: the text is derived from the learner's speech, so it travels only in the response. It is never logged or stored
(the scorer logs outcome counts and latency only; the API does the same).
"""
from __future__ import annotations

from dataclasses import dataclass

import torch

from . import jamo

_ONSETS = jamo._INITIALS  # noqa: SLF001 - the unicode composition tables live next to the decomposition
_MEDIALS = jamo._MEDIALS  # noqa: SLF001
_FINALS = jamo._FINALS  # noqa: SLF001
FORM = "pronounced"  # the text is written as pronounced, not spelled


@dataclass(frozen=True)
class Heard:
    text: str  # "" when nothing readable came out
    syllables: int
    dropped: int  # decoded sounds that did not fit a syllable block (stray onsets/codas): a sign of a shaky reading
    confidence: float | None  # mean best-path probability over the decoded sounds, 0..1 (None when nothing was decoded)

    def as_dict(self) -> dict:
        return {"text": self.text, "syllables": self.syllables, "dropped": self.dropped,
                "confidence": self.confidence, "form": FORM}


def compose(onset: str, nucleus: str, coda: str) -> str:
    """Jamo → one Hangul syllable block ('' onset = silent ㅇ)."""
    return chr(0xAC00 + (_ONSETS.index(onset or "ㅇ") * 21 + _MEDIALS.index(nucleus)) * 28 + _FINALS.index(coda or ""))


def assemble(tokens: list[str]) -> tuple[str, int, int]:
    """Position-tagged tokens (with ``|`` between words) → (text, syllable count, dropped sounds)."""
    words: list[list[str]] = [[]]
    dropped = 0
    cur: dict[str, str] = {}

    def flush() -> None:
        nonlocal cur, dropped
        if "n" in cur:
            words[-1].append(compose(cur.get("o", ""), cur["n"], cur.get("c", "")))
        elif cur:
            dropped += len(cur)  # an onset or coda with no vowel
        cur = {}

    for tok in tokens:
        if tok == jamo.WORD_DELIM:
            flush()
            if words[-1]:
                words.append([])
            continue
        kind, _, j = tok.partition(":")
        if kind == "o":
            if "n" in cur:
                flush()
            elif "o" in cur:
                dropped += 1  # two onsets in a row: keep the later one
            cur["o"] = j
        elif kind == "n":
            if "n" in cur:
                flush()
            cur["n"] = j
        elif kind == "c":
            if "n" in cur and "c" not in cur:
                cur["c"] = j
            else:
                dropped += 1
        # <pad>/<unk> never reach here (greedy drops blanks; <unk> is skipped)
    flush()
    syl = ["".join(w) for w in words if w]
    return " ".join(syl), sum(len(s) for s in syl), dropped


def decode(log_probs: torch.Tensor) -> Heard:
    """Best-path CTC reading of ``log_probs`` (frames × vocab, log-softmax) as Hangul."""
    blank, unk = jamo.VOCAB[jamo.PAD], jamo.VOCAB[jamo.UNK]
    best_lp, ids = log_probs.max(dim=-1)
    ids_l, lp_l = ids.tolist(), best_lp.exp().tolist()
    tokens: list[str] = []
    probs: list[float] = []
    prev = None
    for i, p in zip(ids_l, lp_l):
        if i != prev and i not in (blank, unk):
            tok = jamo.ID_TO_TOKEN[i]
            tokens.append(tok)
            if tok != jamo.WORD_DELIM:
                probs.append(p)
        prev = i
    text, n_syl, dropped = assemble(tokens)
    conf = round(sum(probs) / len(probs), 3) if probs else None
    return Heard(text=text, syllables=n_syl, dropped=dropped, confidence=conf)
