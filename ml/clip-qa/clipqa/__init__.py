"""Clip read-back QA and syllable timing for LIPLAB practice audio (dev library and the content pipeline).

The D-GOP aligner/scorer (apps/scorer, sha256-pinned int8 files) read each clip back against its intended text:
CTC transcript error, alignment confidence (final syllable included), silence, level and clipping. The same alignment
gives one [startMs, endMs] per Hangul syllable. Rules and thresholds live in ``rules.py``; docs/03-ml/clip-qa.md has
the method and the validation numbers.
"""
from __future__ import annotations

import sys
from pathlib import Path

__version__ = "1.0.0"

REPO = Path(__file__).resolve().parents[3]
_SCORER_SRC = REPO / "apps" / "scorer" / "src"
if str(_SCORER_SRC) not in sys.path:
    sys.path.insert(0, str(_SCORER_SRC))  # read-only reuse of the scorer package (jamo labels, CTC Viterbi, model)
