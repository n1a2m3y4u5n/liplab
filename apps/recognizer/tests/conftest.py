"""Shared helpers: WAV builders and a scripted fake engine (no GPU, no model)."""
from __future__ import annotations

import io
import wave

import numpy as np

from liplab_recognizer.service import Transcript

SR = 16000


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
    """free reading → ``free``; with a prompt → ``primed`` (or ``free`` when not given). Records every call."""

    name = "fake"

    def __init__(self, free: str, primed: str | None = None, **extra):
        self.free, self.primed, self.extra = free, primed, extra
        self.calls: list[str | None] = []

    def transcribe(self, samples, prompt=None):
        self.calls.append(prompt)
        text = self.free if prompt is None or self.primed is None else self.primed
        return Transcript(text, **self.extra)
