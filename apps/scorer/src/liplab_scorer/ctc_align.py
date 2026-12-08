"""CTC forced alignment (Viterbi), ported from the old app's ctc_align.py.

The old tests proved frame-for-frame equality with ``torchaudio.functional.forced_align`` (deprecated in torchaudio
2.9), so alignment spans — and therefore D-GOP scores — match the validated pipeline without torchaudio.

Lattice over ext = [b, y0, b, y1, …, b]: stay s→s, advance s-1→s, skip s-2→s only onto a non-blank whose label
differs from ext[s-2] (repeated labels need a blank between them). Ties: stay → advance → skip (torchaudio's order).
"""
from __future__ import annotations

from collections.abc import Sequence

import torch

_NEG_INF = float("-inf")


def forced_align(log_probs: torch.Tensor, targets: Sequence[int], blank: int = 0) -> tuple[list[int], list[float]]:
    """(T, C) log-probabilities + target ids → (label per frame, log-prob per frame). Raises ValueError when the
    input cannot be aligned (too few frames, blank in targets, ids out of range) instead of returning a wrong path."""
    tgt = [int(t) for t in targets]
    if not tgt:
        raise ValueError("empty target sequence")
    if blank in tgt:
        raise ValueError(f"blank id {blank} inside the targets")
    lp = log_probs
    if lp.dim() != 2:
        raise ValueError(f"log_probs must be (T, C), got {tuple(lp.shape)}")
    T, C = lp.shape
    for t in tgt + [blank]:
        if not 0 <= t < C:
            raise ValueError(f"token id {t} outside the vocabulary 0..{C - 1}")
    ext: list[int] = [blank]
    for tok in tgt:
        ext.extend((tok, blank))
    S = len(ext)
    min_frames = len(tgt) + sum(1 for a, b in zip(tgt, tgt[1:]) if a == b)
    if T < min_frames:
        raise ValueError(f"too few frames to align: {T} < minimum {min_frames}")

    device = lp.device
    ext_idx = torch.tensor(ext, dtype=torch.long, device=device)
    can_skip = torch.zeros(S, dtype=torch.bool, device=device)
    for s in range(2, S):
        if ext[s] != blank and ext[s - 2] != ext[s]:
            can_skip[s] = True
    emit = lp[:, ext_idx]
    alpha = torch.full((S,), _NEG_INF, dtype=torch.float32, device=device)
    alpha[0] = emit[0, 0]
    if S > 1:
        alpha[1] = emit[0, 1]
    back = torch.zeros((T, S), dtype=torch.int8, device=device)
    neg1 = torch.full((1,), _NEG_INF, device=device)
    neg2 = torch.full((2,), _NEG_INF, device=device)
    neg_s = torch.full((S,), _NEG_INF, device=device)
    for t in range(1, T):
        adv = torch.cat([neg1, alpha[:-1]])
        skip = torch.where(can_skip, torch.cat([neg2, alpha[:-2]]), neg_s)
        best, move = torch.stack([alpha, adv, skip]).max(dim=0)
        alpha = best + emit[t]
        back[t] = move.to(torch.int8)
    s = S - 2 if S > 1 and alpha[S - 2] > alpha[S - 1] else S - 1
    if alpha[s] == _NEG_INF:
        raise ValueError("no valid alignment path")
    moves = back.tolist()
    emit_rows = emit.tolist()
    labels = [0] * T
    scores = [0.0] * T
    for t in range(T - 1, -1, -1):
        labels[t] = ext[s]
        scores[t] = emit_rows[t][s]
        if t > 0:
            s -= (0, 1, 2)[moves[t][s]]
    return labels, scores


def token_spans(labels: Sequence[int], targets: Sequence[int], blank: int = 0) -> list[dict]:
    """Frame labels → [start, end] (inclusive) for *each occurrence* of each target, in order. Filtering by token id
    would merge repeated jamo (the old 9/09 bug that crushed clean-speech scores)."""
    runs: list[list[int]] = []
    for t, lab in enumerate(labels):
        if lab == blank:
            continue
        if runs and runs[-1][0] == lab and runs[-1][2] == t - 1:
            runs[-1][2] = t
        else:
            runs.append([lab, t, t])
    if len(runs) != len(targets):
        raise ValueError(f"span count {len(runs)} != target count {len(targets)}")
    return [{"start": r[1], "end": r[2]} for r in runs]
