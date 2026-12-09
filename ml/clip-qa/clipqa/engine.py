"""The D-GOP aligner and scorer, loaded the way apps/scorer loads them (sha256-pinned int8 files, 49-token vocab).

CPU: int8 weights as in the service. CUDA: the int8 matrices are dequantised once to fp32 ``nn.Linear`` (same
values the int8 forward multiplies with) and run in fp32 with TF32 off — the old app checked this path against CPU
(identical scores and timings, docs/sound-qa-2026-10.md 8.1); ``python -m clipqa parity`` re-checks it here.
"""
from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import torch
from torch import nn

from liplab_scorer import model as dmodel
from liplab_scorer import signal

MODEL_DIR = Path(os.environ.get("LIPLAB_DGOP_DIR", r"D:\work\models\dgop_ours"))


def _dequantise(m: nn.Module) -> None:
    for parent in list(m.modules()):
        for name, child in list(parent.named_children()):
            if isinstance(child, dmodel.Int8Linear):
                lin = nn.Linear(child.in_features, child.out_features, bias=child.bias is not None)
                lin.weight.data = child.weight.detach().float().clone()
                if child.bias is not None:
                    lin.bias.data = child.bias.detach().float().clone()
                setattr(parent, name, lin)


class Models:
    def __init__(self, device: str = "auto", model_dir: Path = MODEL_DIR, threads: int | None = None):
        if device == "auto":
            device = "cuda" if torch.cuda.is_available() else "cpu"
        self.device = device
        # the Viterbi and CTC sums run per frame on the CPU: few threads are faster for those tiny ops, and the
        # owner's scorer service may share this CPU
        torch.set_num_threads(threads or (2 if device != "cpu" else max(1, min(8, (os.cpu_count() or 2) // 2))))
        torch.backends.cuda.matmul.allow_tf32 = False
        torch.backends.cudnn.allow_tf32 = False
        self.sha256 = {}
        nets = {}
        for which in ("aligner", "scorer"):
            dmodel.check_vocab(model_dir / which)
            m, sha = dmodel.load_int8_ctc(model_dir / which, dmodel.PINNED_SHA256[which])
            self.sha256[which] = sha
            if device != "cpu":
                _dequantise(m)
                m = m.to(device)
            nets[which] = m.eval()
        self.aligner, self.scorer = nets["aligner"], nets["scorer"]

    @torch.inference_mode()
    def log_probs(self, wave16k: np.ndarray) -> tuple[torch.Tensor, torch.Tensor]:
        """Trimmed 16 kHz wave → (aligner, scorer) log-probabilities (T, 49) on CPU, float32."""
        x = torch.as_tensor(signal.normalize(wave16k), dtype=torch.float32)[None].to(self.device)
        a = torch.log_softmax(self.aligner(x).logits[0].float(), dim=-1).cpu()
        s = torch.log_softmax(self.scorer(x).logits[0].float(), dim=-1).cpu()
        return a, s
