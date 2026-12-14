"""Load the int8 D-GOP aligner/scorer and run them on CPU.

The files were written by the old app's quant_int8.export_ctc(): every nn.Linear except ``lm_head`` stored as a
per-output-channel symmetric int8 matrix + fp32 scale; forward is y = (x · Qᵀ) ⊙ s + b in fp32 (weights-only int8 to
cut memory ~4×; no speed gain). We rebuild the model skeleton on the meta device, swap the Linear layers for
``Int8Linear`` shells, and assign the stored tensors — no fp32 checkpoint is ever read.

Integrity: each file's sha256 must match the pinned value (07-ml-avatar §2 · 05-architecture §7) or loading stops.
The vocab must be the 49-token jamo vocab the labels are built from.
"""
from __future__ import annotations

import hashlib
import json
import os
import struct
import threading
import time
from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from pathlib import Path

import torch
import torch.nn.functional as F
from torch import nn

from . import jamo

INT8_FILE = "model.int8.safetensors"
PINNED_SHA256 = {
    "aligner": "18681947f740b7486f8fa4f93c7c0f68fe1595ac4fa9822800dfd38d713f5e66",
    "scorer": "e8340d58dd911e380eca508815526eb77ec658560456ce1fe4c16b9b6e3654c4",
}


class ModelIntegrityError(RuntimeError):
    pass


class Int8Linear(nn.Module):
    """nn.Linear with per-channel int8 weights (old quant_int8.Int8Linear, same buffers and forward)."""

    def __init__(self, lin: nn.Linear):
        super().__init__()
        w = lin.weight.detach().float()
        scale = w.abs().amax(dim=1).clamp(min=1e-12) / 127.0
        self.in_features = lin.in_features
        self.out_features = lin.out_features
        self.register_buffer("qweight", torch.round(w / scale[:, None]).clamp_(-127, 127).to(torch.int8))
        self.register_buffer("scale", scale)
        self.register_buffer("bias", None if lin.bias is None else lin.bias.detach().float().clone())

    @classmethod
    def empty(cls, in_features: int, out_features: int, bias: bool, device: str = "meta") -> "Int8Linear":
        self = cls.__new__(cls)
        nn.Module.__init__(self)
        self.in_features = in_features
        self.out_features = out_features
        self.register_buffer("qweight", torch.empty(out_features, in_features, dtype=torch.int8, device=device))
        self.register_buffer("scale", torch.empty(out_features, dtype=torch.float32, device=device))
        self.register_buffer("bias", torch.empty(out_features, dtype=torch.float32, device=device) if bias else None)
        return self

    @property
    def weight(self) -> torch.Tensor:
        return self.qweight.to(self.scale.dtype) * self.scale[:, None]

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        y = F.linear(x, self.qweight.to(x.dtype)) * self.scale.to(x.dtype)
        if self.bias is not None:
            y = y + self.bias.to(x.dtype)
        return y


def _linear_targets(model: nn.Module, skip: Iterable[str]) -> Iterator[tuple[nn.Module, str, nn.Linear]]:
    skip = set(skip or ())
    for parent_name, parent in list(model.named_modules()):
        for child_name, child in list(parent.named_children()):
            full = f"{parent_name}.{child_name}" if parent_name else child_name
            if type(child) is nn.Linear and child_name not in skip and full not in skip:
                yield parent, child_name, child


def quantize_linears(model: nn.Module, skip: Iterable[str] = ("lm_head",)) -> int:
    """Swap nn.Linear for Int8Linear in place (old quantize_linears). Used by tests and export_int8."""
    n = 0
    for parent, name, child in list(_linear_targets(model, skip)):
        setattr(parent, name, Int8Linear(child))
        n += 1
    return n


def export_int8(model: nn.Module, out_dir: Path, skip: Iterable[str] = ("lm_head",)) -> Path:
    """Write ``model.int8.safetensors`` + config the way the old export_ctc() did (tests build tiny models with it)."""
    from safetensors.torch import save_file

    skip = tuple(skip)
    quantize_linears(model, skip)
    out_dir.mkdir(parents=True, exist_ok=True)
    model.config.save_pretrained(out_dir)
    sd = {k: v.detach().contiguous() for k, v in model.state_dict().items()}
    path = out_dir / INT8_FILE
    save_file(sd, str(path), metadata={"liplab_quant": "int8", "format": "1", "skip": ",".join(skip)})
    return path


def _metadata(raw: bytes) -> dict:
    n = struct.unpack("<Q", raw[:8])[0]
    return json.loads(raw[8 : 8 + n].decode("utf-8")).get("__metadata__") or {}


def load_int8_ctc(model_dir: Path, expected_sha256: str | None) -> tuple[nn.Module, str]:
    """→ (eval model on CPU, sha256). Refuses a file whose sha256 differs from ``expected_sha256``."""
    from safetensors.torch import load as st_load
    from transformers import Wav2Vec2Config, Wav2Vec2ForCTC

    path = Path(model_dir) / INT8_FILE
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if expected_sha256 is not None and digest != expected_sha256:
        raise ModelIntegrityError(f"{path.parent.name}: sha256 {digest[:8]}… does not match pinned {expected_sha256[:8]}…")
    meta = _metadata(raw)
    if meta.get("liplab_quant") != "int8" or meta.get("kind", "ctc") != "ctc":
        raise ModelIntegrityError(f"{path.parent.name}: not a LIPLAB int8 CTC file")
    skip = tuple(x for x in meta.get("skip", "").split(",") if x)
    config = Wav2Vec2Config.from_pretrained(str(model_dir))
    with torch.device("meta"):
        model = Wav2Vec2ForCTC(config)
    for parent, name, child in list(_linear_targets(model, skip)):
        setattr(parent, name, Int8Linear.empty(child.in_features, child.out_features, child.bias is not None))
    sd = st_load(raw)
    del raw
    model.load_state_dict(sd, strict=True, assign=True)
    left = [n for n, t in list(model.named_parameters()) + list(model.named_buffers()) if t is not None and t.is_meta]
    if left:
        raise ModelIntegrityError(f"{path.parent.name}: {len(left)} tensors left unfilled (e.g. {left[:2]})")
    model.eval()
    for p in model.parameters():
        p.requires_grad_(False)
    return model, digest


def check_vocab(model_dir: Path) -> None:
    vocab = json.loads((Path(model_dir) / "vocab.json").read_text(encoding="utf-8"))
    if vocab != jamo.VOCAB:
        raise ModelIntegrityError(f"{Path(model_dir).name}: vocab.json is not the 49-token jamo vocab")


class SharedFeatureEncoder(nn.Module):
    """One CNN feature encoder for both models, reusing the last result for the same input (old 9/27 trick).
    Only installed when the two encoders' weights are bit-identical (the aligner was fine-tuned from the scorer
    with the encoder frozen), so outputs are unchanged and one CNN pass (~18 % of a forward) is saved."""

    def __init__(self, inner: nn.Module):
        super().__init__()
        self.inner = inner
        self._local = threading.local()  # per inference thread, so one Engine can serve 2 workers

    def forward(self, input_values: torch.Tensor) -> torch.Tensor:
        last = getattr(self._local, "last", None)
        if last is not None and last[0].shape == input_values.shape and torch.equal(last[0], input_values):
            return last[1]
        out = self.inner(input_values)
        self._local.last = (input_values.detach().clone(), out)
        return out

    def clear(self) -> None:
        self._local.last = None


def share_feature_encoder(aligner: nn.Module, scorer: nn.Module) -> SharedFeatureEncoder | None:
    a, b = aligner.wav2vec2, scorer.wav2vec2
    sa, sb = a.feature_extractor.state_dict(), b.feature_extractor.state_dict()
    if sa.keys() != sb.keys() or not all(torch.equal(sa[k], sb[k]) for k in sa):
        return None
    shared = SharedFeatureEncoder(a.feature_extractor)
    a.feature_extractor = shared
    b.feature_extractor = shared
    return shared


def pick_device(name: str) -> torch.device:
    """``cuda`` only when a CUDA build of torch sees a GPU; otherwise the CPU (validated) path, with a warning, so a
    missing driver or a CPU-only venv slows scoring down instead of taking speaking offline."""
    want = torch.device(name)
    if want.type == "cuda" and not torch.cuda.is_available():
        import logging

        logging.getLogger("liplab.scorer").warning("LIPLAB_SCORER_DEVICE=%s but no CUDA GPU is usable: running on cpu", name)
        return torch.device("cpu")
    return want


@dataclass
class LoadInfo:
    aligner_sha256: str
    scorer_sha256: str
    load_seconds: float
    shared_encoder: bool
    threads: int
    device: str = "cpu"


class Engine:
    """Both models in memory once; ``log_probs(wave)`` runs aligner then scorer on the same normalised input.
    Safe to call from the service's 1–2 inference threads (modules are read-only; the encoder cache is per thread)."""

    def __init__(self, aligner_dir: Path, scorer_dir: Path, threads: int, verify: bool = True, device: str | None = None):
        t0 = time.perf_counter()
        # "cpu" (default, the validated path) or "cuda" (benchmarks / a GPU machine; scores must be re-checked against
        # the CPU ones before relying on it). The alignment DP in ctc_align always runs on the CPU.
        self.device = pick_device(device or os.environ.get("LIPLAB_SCORER_DEVICE") or "cpu")
        torch.set_num_threads(max(1, threads))
        for d in (aligner_dir, scorer_dir):
            check_vocab(d)
        self.aligner, a_sha = load_int8_ctc(aligner_dir, PINNED_SHA256["aligner"] if verify else None)
        self.scorer, s_sha = load_int8_ctc(scorer_dir, PINNED_SHA256["scorer"] if verify else None)
        self.shared = share_feature_encoder(self.aligner, self.scorer)
        if self.device.type != "cpu":
            self.aligner.to(self.device)
            self.scorer.to(self.device)
        self.info = LoadInfo(a_sha, s_sha, round(time.perf_counter() - t0, 2), self.shared is not None, torch.get_num_threads(),
                             str(self.device))

    @torch.inference_mode()
    def aligner_log_probs(self, normalized: "torch.Tensor | object") -> torch.Tensor:
        """Aligner only (free reading without a target): skips the scorer head, about half a forward."""
        x = torch.as_tensor(normalized, dtype=torch.float32)[None].to(self.device)
        try:
            a = torch.log_softmax(self.aligner(x).logits[0], dim=-1)
        finally:
            if self.shared is not None:
                self.shared.clear()
        return a if self.device.type == "cpu" else a.cpu()

    @torch.inference_mode()
    def log_probs(self, normalized: "torch.Tensor | object") -> tuple[torch.Tensor, torch.Tensor]:
        x = torch.as_tensor(normalized, dtype=torch.float32)[None].to(self.device)
        try:
            a = torch.log_softmax(self.aligner(x).logits[0], dim=-1)
            s = torch.log_softmax(self.scorer(x).logits[0], dim=-1)
        finally:
            if self.shared is not None:
                self.shared.clear()  # do not keep a learner's audio features around after scoring
        if a.shape[0] != s.shape[0]:
            raise RuntimeError(f"aligner/scorer frame counts differ ({a.shape[0]} vs {s.shape[0]})")
        return (a, s) if self.device.type == "cpu" else (a.cpu(), s.cpu())
