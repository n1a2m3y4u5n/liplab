"""Forced alignment → per-token spans → per-syllable [startMs, endMs].

- Spans: the scorer package's CTC Viterbi (frame-for-frame equal to torchaudio.forced_align), on the aligner's
  log-probabilities of the trimmed clip (lead capped at 0.5 s, tail cut at speech end + 50 ms, like apps/scorer).
- Final tokens: the aligner emits a sentence's last vowel at the end of its input, not where it is spoken (old app,
  docs/dgop-final-vowel-2026-10.md). ``retime_tail`` is the old app's validated fix (dgop-final-vowel-fix2, gate
  "late"): re-split [start of the token before the tail group, speech end + 50 ms] without blanks, by a monotone
  best-score segmentation of the blank-free renormalised posteriors. On the old TTS voices it took the final-vowel
  start error against MFA from 150 ms to 18 ms median. Timing only — scores keep the CTC spans.
- Syllable times: the old app's ``sound_clips.syllable_times`` rule. A syllable starts at its first jamo's start and
  ends where the next one starts, unless the gap is longer than 180 ms (a pause): then it ends 60 ms after its last
  jamo. Nothing beyond the clip's length.
"""
from __future__ import annotations

import numpy as np
import torch

from liplab_scorer import ctc_align, jamo

FRAME_MS = 20.0  # wav2vec2 conv stride 320 @ 16 kHz
BLANK = jamo.VOCAB[jamo.PAD]
DELIM = jamo.VOCAB[jamo.WORD_DELIM]
TAIL_RESEG_LATE_FRAMES = 2
PAUSE_GAP_MS = 180.0
TAIL_MS = 60.0


def spans(aligner_lp: torch.Tensor, ids: list[int]) -> tuple[list[dict], list[float]] | None:
    """([{start, end}] frames (inclusive) per target token, log-prob per frame along the path), or None when the clip
    can't be aligned to the text."""
    try:
        labels, scores = ctc_align.forced_align(aligner_lp, ids, blank=BLANK)
        return ctc_align.token_spans(labels, ids, blank=BLANK), scores
    except ValueError:
        return None


def ctc_llr(lp: torch.Tensor, ids: list[int]) -> float:
    """(log p(text | audio) − log p(best path)) / number of target jamo: how far the intended text is from what the
    model hears, summed over all alignments (CTC forward). 0 = the text is the model's best reading. Word boundaries
    are not scored: the scorer often emits "|" at the end of a clip or skips it between words, so its mass is folded
    into blank (as the transcript, which drops it) and the target is the jamo alone."""
    lp = lp.double().clone()
    lp[:, BLANK] = torch.logaddexp(lp[:, BLANK], lp[:, DELIM])
    lp[:, DELIM] = float("-inf")
    ids = [i for i in ids if i != DELIM]
    T = lp.shape[0]
    nll = torch.nn.functional.ctc_loss(lp[:, None, :], torch.tensor([ids]), torch.tensor([T]),
                                       torch.tensor([len(ids)]), blank=BLANK, reduction="sum", zero_infinity=False)
    best = float(lp.max(dim=-1).values.sum())
    return (-float(nll) - best) / max(1, len(ids))


def monotone_segments(scores: np.ndarray) -> list[int]:
    """(n, S) scores → start frame of each state in the best split where the S states take ≥ 1 frame each, in order
    (first frame state 0, last frame state S−1; ties stay). Port of the old dgop_acoustic._monotone_segments."""
    sc = np.asarray(scores, dtype=np.float64)
    n, S = sc.shape
    if n < S:
        raise ValueError("fewer frames than states")
    neg = -np.inf
    acc = np.full(S, neg)
    acc[0] = sc[0, 0]
    adv = np.zeros((n, S), dtype=bool)
    for t in range(1, n):
        prev = np.concatenate([[neg], acc[:-1]])
        take = prev > acc
        acc = np.where(take, prev, acc) + sc[t]
        adv[t] = take
    starts = [0] * S
    s = S - 1
    for t in range(n - 1, 0, -1):
        if s == 0:
            break
        if adv[t, s]:
            starts[s] = t
            s -= 1
    return starts


def retime_tail(aligner_lp: torch.Tensor | np.ndarray, tokens: list[str], ids: list[int], sp: list[dict],
                end_frame: int | None) -> list[dict]:
    """Copy of ``sp`` with the tail tokens' spans re-split (old dgop_acoustic.retime_tail, gate 'late', group widened
    to earlier tokens that also start at the speech end). Unchanged when the gate isn't met or the split can't fit."""
    out = [dict(s) for s in sp]
    if end_frame is None or not tokens or len(out) != len(tokens):
        return out
    nuc = [i for i, t in enumerate(tokens) if t.startswith("n:")]
    if not nuc:
        return out
    k, K = nuc[-1], len(tokens) - 1
    lp = aligner_lp.detach().cpu().numpy() if hasattr(aligner_lp, "detach") else np.asarray(aligner_lp)
    T = lp.shape[0]
    e = min(int(end_frame), T - 1)
    late = e - TAIL_RESEG_LATE_FRAMES
    if out[K]["start"] < late:
        return out
    g = k
    while g - 1 >= 0 and out[g - 1]["start"] >= late:
        g -= 1
    p = g - 1
    while p >= 0 and tokens[p] == jamo.WORD_DELIM:
        p -= 1
    if p < 0:
        return out
    a = int(out[p]["start"])
    states = [p] + list(range(p + 1, K + 1))
    if e - a + 1 < len(states):
        return out
    seg = lp[a:e + 1].astype(np.float64).copy()
    seg[:, BLANK] = -np.inf
    m = seg.max(axis=1, keepdims=True)
    seg = seg - (m + np.log(np.exp(seg - m).sum(axis=1, keepdims=True)))
    starts = monotone_segments(seg[:, [ids[i] for i in states]])
    bounds = starts[1:] + [e - a + 1]
    for j, i in enumerate(states[1:]):
        out[i] = {**out[i], "start": a + bounds[j], "end": a + bounds[j + 1] - 1, "retimed": True}
    return out


def syllable_times(sp: list[dict], groups: list[list[int]], offset_ms: float = 0.0, duration_ms: float | None = None,
                   pause_gap_ms: float = PAUSE_GAP_MS, tail_ms: float = TAIL_MS, frame_ms: float = FRAME_MS,
                   shift_ms: float = 0.0) -> list[list[int]] | None:
    """Token spans (frames) + syllable groups → [[startMs, endMs]] in clip time. None if any syllable is unaligned
    or the result isn't monotone (old sound_clips.syllable_times)."""
    if not groups:
        return None
    raw = []
    for g in groups:
        if not g:
            return None
        s = max(0.0, min(sp[i]["start"] for i in g) * frame_ms + offset_ms + shift_ms)
        e = (max(sp[i]["end"] for i in g) + 1) * frame_ms + offset_ms + shift_ms
        raw.append((s, e))
    out = []
    for k, (s, e) in enumerate(raw):
        nxt = raw[k + 1][0] if k + 1 < len(raw) else None
        if nxt is not None and nxt - e <= pause_gap_ms:
            end = nxt
        else:
            end = e + tail_ms
            if nxt is not None:
                end = min(end, nxt)
        if duration_ms is not None:
            end = min(end, float(duration_ms))
        out.append([int(round(s)), int(round(max(end, s + 1)))])
    for k in range(1, len(out)):
        if out[k][0] < out[k - 1][0]:
            return None
    return out


def greedy(lp: torch.Tensor) -> list[int]:
    """Best-path CTC decoding: argmax per frame, collapse repeats, drop blanks and word boundaries."""
    out: list[int] = []
    prev = None
    for i in lp.argmax(dim=-1).tolist():
        if i != prev and i not in (BLANK, DELIM):
            out.append(i)
        prev = i
    return out


def lead_starts(syl: list[list[int]] | None, lead_ms: float) -> list[list[int]] | None:
    """Start every syllable `lead_ms` earlier (the aligner emits a syllable's first jamo about a frame after its sound
    begins; validated on joined clips, see fit.py). A syllable that ran up to this one keeps running up to it; starts
    stay ≥ 0 and strictly increasing."""
    if not syl or lead_ms <= 0:
        return syl
    out = [list(p) for p in syl]
    for k, (s, _) in enumerate(syl):
        floor = out[k - 1][0] + 1 if k else 0
        ns = int(max(floor, s - lead_ms))
        if k and out[k - 1][1] >= s:
            out[k - 1][1] = ns
        elif k:
            out[k - 1][1] = min(out[k - 1][1], ns)
        out[k][0] = ns
    for p in out:
        p[1] = max(p[1], p[0] + 1)
    return out
