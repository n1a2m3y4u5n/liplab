"""The machine listener: the D-GOP CTC jamo recogniser, loaded exactly as apps/scorer does (sha256-pinned int8 files),
then dequantised once and moved to the GPU for speed.

It answers closed-set questions the way the app asks the learner: given the audio and k candidate jamo sequences
(the options of a contrast set, or every phoneme of a class swapped into one position), the posterior of each
candidate is softmax over the CTC log-likelihoods log p(sequence | audio). Nothing is trained here.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

import numpy as np
import torch
from torch import nn

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "apps" / "scorer" / "src"))
from liplab_scorer import jamo, model as dmodel  # noqa: E402  (read-only use of the scorer package)

MODEL_DIR = Path(os.environ.get("LIPLAB_DGOP_DIR", r"D:\work\models\dgop_ours"))
BLANK = jamo.VOCAB[jamo.PAD]


def _dequantise(m: nn.Module) -> int:
    n = 0
    for parent in list(m.modules()):
        for name, child in list(parent.named_children()):
            if isinstance(child, dmodel.Int8Linear):
                lin = nn.Linear(child.in_features, child.out_features, bias=child.bias is not None)
                lin.weight.data = child.weight.detach().float().clone()
                if child.bias is not None:
                    lin.bias.data = child.bias.detach().float().clone()
                setattr(parent, name, lin)
                n += 1
    return n


class Recogniser:
    def __init__(self, which: str = "scorer", device: str = "cuda" if torch.cuda.is_available() else "cpu"):
        dmodel.check_vocab(MODEL_DIR / which)
        m, sha = dmodel.load_int8_ctc(MODEL_DIR / which, dmodel.PINNED_SHA256[which])
        self.sha256 = sha
        self.n_dequant = _dequantise(m)
        self.model = m.to(device).eval()
        self.device = device

    @torch.no_grad()
    def log_probs(self, waves: torch.Tensor, chunk: int = 48) -> torch.Tensor:
        """(B, N) equal-length waves → (B, T, 49) log-probabilities. Each row is normalised like the scorer's
        signal.normalize (zero mean, unit variance)."""
        out = []
        for i in range(0, waves.shape[0], chunk):
            x = waves[i:i + chunk].to(self.device, torch.float32)
            x = (x - x.mean(dim=1, keepdim=True)) / torch.sqrt(x.var(dim=1, unbiased=False, keepdim=True) + 1e-7)
            with torch.autocast("cuda", dtype=torch.bfloat16, enabled=self.device == "cuda"):
                logits = self.model(x).logits
            out.append(torch.log_softmax(logits.float(), dim=-1))
        return torch.cat(out)


def ctc_loglik(lp: torch.Tensor, seqs: list[list[int]]) -> torch.Tensor:
    """(B, T, C) log-probs, O target sequences → (B, O) log p(seq | audio) by the CTC forward algorithm, batched."""
    B, T, _ = lp.shape
    O = len(seqs)
    Lmax = max(len(s) for s in seqs)
    S = 2 * Lmax + 1
    ext = torch.full((O, S), BLANK, dtype=torch.long)
    skip = torch.zeros((O, S), dtype=torch.bool)
    ends = torch.zeros(O, dtype=torch.long)
    for o, s in enumerate(seqs):
        for j, tok in enumerate(s):
            ext[o, 2 * j + 1] = tok
            if j > 0 and s[j - 1] != tok:
                skip[o, 2 * j + 1] = True
        ends[o] = 2 * len(s)
    ext, skip, ends = ext.to(lp.device), skip.to(lp.device), ends.to(lp.device)
    emit = lp[:, :, ext]  # (B, T, O, S)
    neg = torch.tensor(float("-inf"), device=lp.device)
    alpha = torch.full((B, O, S), float("-inf"), device=lp.device)
    alpha[:, :, 0] = emit[:, 0, :, 0]
    alpha[:, :, 1] = emit[:, 0, :, 1]
    for t in range(1, T):
        a1 = torch.cat([torch.full((B, O, 1), float("-inf"), device=lp.device), alpha[:, :, :-1]], dim=2)
        a2 = torch.cat([torch.full((B, O, 2), float("-inf"), device=lp.device), alpha[:, :, :-2]], dim=2)
        a2 = torch.where(skip[None], a2, neg)
        alpha = torch.logsumexp(torch.stack([alpha, a1, a2]), dim=0) + emit[:, t]
    idx = ends[None, :, None].expand(B, O, 1)
    last = alpha.gather(2, idx)[..., 0]
    prev = alpha.gather(2, (idx - 1).clamp(min=0))[..., 0]
    return torch.logaddexp(last, prev)


def token_ids(tokens: list[str]) -> list[int]:
    return [jamo.VOCAB[t] for t in tokens]
