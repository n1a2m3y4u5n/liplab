"""Shared helpers: synthetic CTC log-probabilities (no model needed) and WAV builders."""
from __future__ import annotations

import io
import wave

import numpy as np
import pytest
import torch

from liplab_scorer import jamo

SR = 16000


def peaky_log_probs(token_ids: list[int], frames: int, vocab_size: int = jamo.VOCAB_SIZE, hot: float = 10.0,
                    blank: int = 0) -> torch.Tensor:
    """CTC-like output: blank everywhere, each target id spikes on one frame, evenly spread."""
    logits = torch.full((frames, vocab_size), -hot)
    logits[:, blank] = hot
    step = frames / (len(token_ids) + 1)
    for k, tid in enumerate(token_ids):
        t = int(round((k + 1) * step))
        logits[t, :] = -hot
        logits[t, tid] = hot
    return torch.log_softmax(logits, dim=-1)


def wav_bytes(y: np.ndarray) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def speech_like(seconds: float = 1.5, lead: float = 0.4, tail: float = 0.5, noise_db: float = -60.0, seed: int = 0) -> np.ndarray:
    """A voiced-ish signal (amplitude-modulated harmonics) between quiet lead/tail, over a noise floor."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(seconds * SR)) / SR
    env = 0.5 + 0.5 * np.sin(2 * np.pi * 3 * t) ** 2
    voiced = sum(np.sin(2 * np.pi * f * t) / (i + 1) for i, f in enumerate((140, 280, 420, 900, 1800)))
    speech = 0.2 * env * voiced / 2.3
    y = np.concatenate([np.zeros(int(lead * SR)), speech, np.zeros(int(tail * SR))])
    return (y + rng.standard_normal(len(y)) * 10 ** (noise_db / 20)).astype(np.float32)


class FakeEngine:
    """Stands in for model.Engine: returns peaky log-probs for ``tokens`` (or a flat scorer when ``flat_scorer``)."""

    def __init__(self, tokens: list[str], flat_scorer: bool = False):
        self.ids = [jamo.VOCAB[t] for t in tokens]
        self.flat_scorer = flat_scorer
        self.calls = 0

    def log_probs(self, normalized):
        self.calls += 1
        frames = max(len(self.ids) * 2 + 2, len(normalized) // 320)
        a = peaky_log_probs(self.ids, frames)
        s = torch.log_softmax(torch.zeros_like(a), dim=-1) if self.flat_scorer else a.clone()
        return a, s


@pytest.fixture
def sr() -> int:
    return SR
