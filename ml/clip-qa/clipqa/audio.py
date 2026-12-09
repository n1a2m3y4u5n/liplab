"""Read any clip (Ogg Opus, WAV, FLAC …) as 16 kHz mono float32. Decoded audio is cached only outside the repo."""
from __future__ import annotations

import hashlib
import os
import tempfile
from math import gcd
from pathlib import Path

import numpy as np

from . import REPO

SR = 16000
CACHE = Path(os.environ.get("LIPLAB_CLIPQA_CACHE", Path(tempfile.gettempdir()) / "liplab-clipqa-cache"))


def _guard(p: Path) -> Path:
    if p.resolve().is_relative_to(REPO.resolve()):
        raise RuntimeError("the decode cache must be outside the repo (no audio or features may enter it)")
    return p


def resample(y: np.ndarray, sr: int, to: int = SR) -> np.ndarray:
    if sr == to:
        return y.astype(np.float32)
    from scipy.signal import resample_poly

    g = gcd(sr, to)
    return resample_poly(y, to // g, sr // g).astype(np.float32)


def load(path: str | Path) -> np.ndarray:
    import soundfile as sf

    y, sr = sf.read(str(path), dtype="float32", always_2d=True)
    return resample(y.mean(axis=1), sr)


def load_cached(path: str | Path) -> np.ndarray:
    p = Path(path)
    st = p.stat()
    key = hashlib.sha1(f"{p.resolve()}|{st.st_size}|{st.st_mtime_ns}".encode()).hexdigest()[:20]
    f = _guard(CACHE) / f"{key}.npy"
    if f.exists():
        return np.load(f)
    y = load(p)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.save(f, y)
    return y
