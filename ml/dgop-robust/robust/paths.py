"""Where things live. Downloaded corpora and every per-item row stay outside the repository.

- ``LIPLAB_ROBUST_DATA``: the downloaded parquet/tsv files (untrusted input, read with ``python -I``).
- ``LIPLAB_ROBUST_CACHE``: decoded audio, segments, per-item results, checkpoints.
- ``LIPLAB_DGOP_DIR``: the shipped int8 aligner/scorer (read only, sha256-pinned).
Only aggregates are written to ``ml/dgop-robust/out``.
"""
from __future__ import annotations

import os
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent  # ml/dgop-robust
REPO = HERE.parent.parent
_SCRATCH = Path(os.environ.get("TEMP", "C:/Temp")) / "liplab-dgop-robust"
DATA = Path(os.environ.get("LIPLAB_ROBUST_DATA", str(_SCRATCH / "untrusted")))
CACHE = Path(os.environ.get("LIPLAB_ROBUST_CACHE", str(_SCRATCH / "cache")))
MODEL_DIR = Path(os.environ.get("LIPLAB_DGOP_DIR", r"D:\work\models\dgop_ours"))
OUT = HERE / "out"


def _outside_repo(p: Path, what: str) -> Path:
    try:
        p.resolve().relative_to(REPO.resolve())
    except ValueError:
        return p
    raise SystemExit(f"{what} ({p}) must be outside the repository: audio and per-item rows never go into git")


def cache(*parts: str) -> Path:
    p = _outside_repo(CACHE, "LIPLAB_ROBUST_CACHE").joinpath(*parts)
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def data(*parts: str) -> Path:
    return _outside_repo(DATA, "LIPLAB_ROBUST_DATA").joinpath(*parts)
