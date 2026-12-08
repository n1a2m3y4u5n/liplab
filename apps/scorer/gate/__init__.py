"""Release-gate evaluation harness for the D-GOP items of 07-ml-avatar §1 (docs/03-ml/dgop-gate-prereg.md).

numpy only. Run from apps/scorer:  .venv/Scripts/python -m gate.run_gate --help
"""
from __future__ import annotations

import sys
from pathlib import Path

_SRC = Path(__file__).resolve().parents[1] / "src"
if str(_SRC) not in sys.path:  # liplab_scorer (calibration table format, jamo labels) without installing the package
    sys.path.insert(0, str(_SRC))
