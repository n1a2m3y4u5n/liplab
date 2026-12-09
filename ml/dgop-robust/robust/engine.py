"""The D-GOP aligner + scorer on the GPU, and the product's scoring path for an in-memory take.

Models load exactly as ``apps/scorer`` loads them (int8 file, 49-token vocab; the shipped pair is sha256-pinned).
On CUDA the int8 matrices are dequantised once to fp32 ``nn.Linear`` with TF32 off — the same values the CPU int8
forward multiplies with (clip-qa checked the two paths agree to < 0.001 in log-probability; ``parity`` re-checks).

``score_take`` mirrors ``liplab_scorer.service.score_wav`` step for step (measure → early abstain → trim →
normalise → models → align/score/abstain) without the WAV round trip: takes are already 16-bit quantised, so the
decoded samples are identical. ``parity_with_service`` checks that on real takes.
"""
from __future__ import annotations

import hashlib
import io
import wave
from pathlib import Path

import numpy as np
import torch
from torch import nn

from liplab_scorer import calibration, jamo, scoring, service, signal
from liplab_scorer import model as dmodel

from . import paths


def _dequantise(m: nn.Module) -> None:
    for parent in list(m.modules()):
        for name, child in list(parent.named_children()):
            if isinstance(child, dmodel.Int8Linear):
                lin = nn.Linear(child.in_features, child.out_features, bias=child.bias is not None)
                lin.weight.data = child.weight.detach().float().clone()
                if child.bias is not None:
                    lin.bias.data = child.bias.detach().float().clone()
                setattr(parent, name, lin)


def _load_fp32(d: Path) -> tuple[nn.Module, str]:
    """A training checkpoint (model.safetensors, fp32) — for diagnosis only; the product reads int8 files."""
    from safetensors.torch import load_file
    from transformers import Wav2Vec2Config, Wav2Vec2ForCTC
    f = d / "model.safetensors"
    m = Wav2Vec2ForCTC(Wav2Vec2Config.from_pretrained(str(d)))
    m.load_state_dict(load_file(str(f)))
    return m, "fp32:" + hashlib.sha256(f.read_bytes()).hexdigest()


def load_pair(aligner_dir: Path, scorer_dir: Path, pinned: bool, device: str = "cuda") -> tuple[nn.Module, nn.Module, dict]:
    nets, sha = {}, {}
    for which, d in (("aligner", aligner_dir), ("scorer", scorer_dir)):
        dmodel.check_vocab(d)
        if not pinned and not (d / "model.int8.safetensors").exists() and (d / "model.safetensors").exists():
            m, digest = _load_fp32(d)
        else:
            m, digest = dmodel.load_int8_ctc(d, dmodel.PINNED_SHA256[which] if pinned else None)
        sha[which] = digest
        if device != "cpu":
            _dequantise(m)
            m = m.to(device)
        nets[which] = m.eval()
    return nets["aligner"], nets["scorer"], sha


class GpuEngine:
    """``log_probs(normalised)`` like ``liplab_scorer.model.Engine``; results cached by input hash (the same take is
    scored against several targets)."""

    def __init__(self, name: str = "base", aligner_dir: Path | None = None, scorer_dir: Path | None = None, device: str = "cuda"):
        torch.backends.cuda.matmul.allow_tf32 = False
        torch.backends.cudnn.allow_tf32 = False
        torch.set_num_threads(4)
        pinned = aligner_dir is None and scorer_dir is None
        self.name = name
        self.device = device
        self.aligner, self.scorer, self.sha = load_pair(aligner_dir or paths.MODEL_DIR / "aligner", scorer_dir or paths.MODEL_DIR / "scorer", pinned, device)
        self._cache: dict[str, tuple[torch.Tensor, torch.Tensor]] = {}

    @torch.inference_mode()
    def log_probs(self, normalized) -> tuple[torch.Tensor, torch.Tensor]:
        arr = np.ascontiguousarray(np.asarray(normalized, dtype=np.float32))
        key = hashlib.blake2b(arr.tobytes(), digest_size=16).hexdigest()
        hit = self._cache.get(key)
        if hit is not None:
            return hit
        x = torch.from_numpy(arr)[None].to(self.device)
        a = torch.log_softmax(self.aligner(x).logits[0].float(), dim=-1).cpu()
        s = torch.log_softmax(self.scorer(x).logits[0].float(), dim=-1).cpu()
        if len(self._cache) > 64:
            self._cache.clear()
        self._cache[key] = (a, s)
        return a, s


def score_take(engine, take: np.ndarray, text: str, tokens: list[str] | None = None, trim_window: tuple[int, int] | None = None,
               aligner_lp: torch.Tensor | None = None) -> dict:
    """The product path for one take and one target. ``tokens`` replaces the target's label (substitution probes; the
    silent-ㅎ positions still come from ``text``). ``trim_window``/``aligner_lp`` are for the alignment diagnosis only
    (score a perturbed take on the clean take's trim and alignment)."""
    toks = tokens if tokens is not None else jamo.text_to_tokens(text)
    stats = signal.measure(take)
    out: dict = {"quality": stats.as_dict()}
    reason = scoring.pre_inference_abstain(stats.speech_s, stats.active_s, stats.snr_db, jamo.syllable_count(toks))
    if reason:
        return {"status": "abstain", "abstain": reason, **out}
    if trim_window is None:
        trimmed, offset = signal.trim(take, lead_s=signal.LEAD_MARGIN_S)
    else:
        a, b = trim_window
        trimmed, offset = take[a:b], a
    a_lp, s_lp = engine.log_probs(signal.normalize(trimmed))
    if aligner_lp is not None:
        if aligner_lp.shape[0] != s_lp.shape[0]:
            return {"status": "abstain", "abstain": "frames", **out}
        a_lp = aligner_lp
    res = scoring.score_log_probs(toks, a_lp, s_lp, offset / signal.SR, set(jamo.silent_linking_h(text)), scoring.DEFAULT, calibration.PLACEHOLDER)
    res["quality"] = {**out["quality"], **res.get("quality", {})}
    return res


def trim_window(take: np.ndarray) -> tuple[int, int]:
    trimmed, a = signal.trim(take, lead_s=signal.LEAD_MARGIN_S)
    return a, a + len(trimmed)


def wav_bytes(y: np.ndarray) -> bytes:
    q = np.clip(np.round(y * 32768.0), -32768, 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(signal.SR)
        w.writeframes(q.tobytes())
    return buf.getvalue()


def parity_with_service(engine, takes: list[tuple[np.ndarray, str]]) -> dict:
    """score_take vs the service's own score_wav on the same takes (must be identical)."""
    same = 0
    worst = 0.0
    for y, text in takes:
        a = score_take(engine, y, text)
        b = service.score_wav(engine, wav_bytes(y), text)
        if a["status"] == b["status"] == "scored":
            d = abs(a["therapist"]["display"] - b["therapist"]["display"])
            worst = max(worst, d)
            same += d == 0
        else:
            same += a.get("abstain") == b.get("abstain")
    return {"n": len(takes), "identical": same, "maxDisplayDiff": worst}
