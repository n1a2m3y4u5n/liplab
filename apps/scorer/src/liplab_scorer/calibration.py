"""Raw score → display scale → (placeholder) calibrated value → learner band.

Three steps, each named in the response so a therapist view can show where a number came from:

1. ``raw``      mean target posterior of the aligned jamo × 100 (old dgop.sentence_dgop, naive GOP).
2. ``display``  the 2026-09-25 anchor curve fitted for *this* aligner/scorer pair (old data/dgop_calibration_ours.json:
                538 clean/mild/moderate/severe medians 86 / 54.5 / 30.35 / 8.15 → 90 / 72 / 58 / 40, log-space
                interpolation). Monotone, so AUC is unchanged. It is the scale every validation number is reported on:
                pass line 65, MDC95 20.9 (SEM 7.5), "different sentence passes" 1.5 % / 8.8 % (old model card draft).
3. ``calibrated`` 07-ml-avatar §2: isotonic regression onto "probability a speech-language therapist accepts this".
                We have no SLP labels yet, so the table is the identity on the display scale and ``fitted`` is False.
                Everything downstream must treat the result as *uncalibrated* (the response says ``calibrated: false``).

Bands (provisional, display scale, to be re-set from SLP labels in M5 pre-registration):
- high ≥ 65: the old pass line; different-sentence reads land here 1.5 % (608 c28) / 0 % (538) / 8.8 % (608 c27).
- low  < 50: (raw ≈ 17) chosen so correctly read sentences rarely land here (gate: ≤ 10 % "low" for correct reads).
             At 65, 11.8 % of correct 608 reads fell below; 50 is 15 display points lower (≈ 2 SEM).
- mid  otherwise.

A fitted table lives in a JSON file (``TABLE_FORMAT``, written by ``apps/scorer/gate/calibrate.py``) and is used only
when ``LIPLAB_SCORER_CALIBRATION`` points at it; without it the scorer keeps PLACEHOLDER. Its ``low``/``high`` are on
the table's output scale (probability for an SLP-fitted table, docs/03-ml/dgop-gate-prereg.md §5).
"""
from __future__ import annotations

import bisect
import json
import math
from dataclasses import dataclass, field
from pathlib import Path

FLOOR = 0.05
# Fitted 2026-09-25 on AI Hub 538 (10 speakers × 300 sentences, rule-degraded) for the dgop_ours aligner/scorer.
DISPLAY_ANCHORS: tuple[tuple[float, float], ...] = (
    (0.0, 0.0), (8.15, 40.0), (30.35, 58.0), (54.5, 72.0), (86.0, 90.0), (110.7977, 100.0),
)
DISPLAY_SCALE = "display-2026-09-25"
MDC95 = 20.9  # display points, test-retest on 608 paired sessions (old claim ledger 0.3)
SEM = 7.5


def _x(raw: float) -> float:
    return math.log10(max(float(raw), 0.0) + FLOOR)


def to_display(raw: float, anchors: tuple[tuple[float, float], ...] = DISPLAY_ANCHORS) -> float:
    """Old dgop.calibrate_score: log-space linear interpolation between anchors, clamped to 0..100."""
    x = _x(raw)
    if x <= _x(anchors[0][0]):
        return round(anchors[0][1], 1)
    for (r1, d1), (r2, d2) in zip(anchors, anchors[1:]):
        x1, x2 = _x(r1), _x(r2)
        if x <= x2:
            t = (x - x1) / (x2 - x1) if x2 > x1 else 1.0
            return round(max(0.0, min(100.0, d1 + t * (d2 - d1))), 1)
    return round(anchors[-1][1], 1)


@dataclass(frozen=True)
class Isotonic:
    """A fitted isotonic map as breakpoints (x ascending, y non-decreasing), linear between them, flat outside.
    ``low``/``high`` are the band cut-offs on the *output* scale of this table."""

    version: str
    points: tuple[tuple[float, float], ...]
    low: float
    high: float
    fitted: bool
    source: str = ""
    xs: tuple[float, ...] = field(init=False, repr=False)

    def __post_init__(self) -> None:
        xs = tuple(p[0] for p in self.points)
        ys = [p[1] for p in self.points]
        if len(xs) < 2 or any(b <= a for a, b in zip(xs, xs[1:])) or any(b < a for a, b in zip(ys, ys[1:])):
            raise ValueError("isotonic table must have ≥2 points, x strictly increasing, y non-decreasing")
        if not self.low < self.high:
            raise ValueError("band cut-offs must satisfy low < high")
        object.__setattr__(self, "xs", xs)

    def __call__(self, x: float) -> float:
        pts = self.points
        if x <= pts[0][0]:
            return pts[0][1]
        if x >= pts[-1][0]:
            return pts[-1][1]
        i = bisect.bisect_right(self.xs, x)
        (x1, y1), (x2, y2) = pts[i - 1], pts[i]
        return y1 + (x - x1) / (x2 - x1) * (y2 - y1)

    def band(self, value: float) -> str:
        return "low" if value < self.low else "high" if value >= self.high else "mid"


# PLACEHOLDER — identity on the display scale until SLP judgments exist (07 §2, M5). Not a calibration.
PLACEHOLDER = Isotonic(
    version="placeholder-identity-0",
    points=((0.0, 0.0), (100.0, 100.0)),
    low=50.0,
    high=65.0,
    fitted=False,
    source="identity; no speech-language therapist labels yet",
)


def fit_isotonic(xs: list[float], ys: list[float], version: str, low: float, high: float, source: str) -> Isotonic:
    """Pool-adjacent-violators fit of y (e.g. 1 = SLP accepted, 0 = not) on x (display score). Ready for when labels
    arrive; the product keeps using PLACEHOLDER until a pre-registered fit replaces it."""
    if len(xs) != len(ys) or len(xs) < 2:
        raise ValueError("need ≥2 paired points")
    # Pool tied x first (display scores are rounded to 0.1, so ties are common): one weighted point per distinct x.
    # Without this, equal-x points with rising y became separate blocks and all but the first were dropped.
    pooled: dict[float, list[float]] = {}
    for x, y in zip(xs, ys):
        acc = pooled.setdefault(float(x), [0.0, 0.0])
        acc[0] += float(y)
        acc[1] += 1.0
    blocks: list[list[float]] = []  # [sum_y, n, x_min, x_max]
    for x in sorted(pooled):
        s, n = pooled[x]
        blocks.append([s, n, x, x])
        while len(blocks) > 1 and blocks[-2][0] / blocks[-2][1] > blocks[-1][0] / blocks[-1][1]:
            s, n, _, x_max = blocks.pop()
            blocks[-1][0] += s
            blocks[-1][1] += n
            blocks[-1][3] = x_max
    points: list[tuple[float, float]] = []
    for s, n, x_min, x_max in blocks:
        for x in (x_min, x_max):
            if not points or x > points[-1][0]:
                points.append((x, s / n))
    if len(points) == 1:
        points.append((points[0][0] + 1e-6, points[0][1]))
    return Isotonic(version=version, points=tuple(points), low=low, high=high, fitted=True, source=source)


TABLE_FORMAT = "liplab-dgop-calibration/1"


def table_to_dict(table: Isotonic, output_scale: str, meta: dict | None = None) -> dict:
    """The on-disk form of a table: what ``load_table`` reads back bit for bit (``meta`` is informational only)."""
    d = {"format": TABLE_FORMAT, "version": table.version, "inputScale": DISPLAY_SCALE, "outputScale": output_scale,
         "points": [[x, y] for x, y in table.points], "low": table.low, "high": table.high, "fitted": table.fitted,
         "source": table.source}
    if meta:
        d["meta"] = meta
    return d


def table_from_dict(d: dict) -> Isotonic:
    if d.get("format") != TABLE_FORMAT:
        raise ValueError(f"not a {TABLE_FORMAT} table")
    if d.get("inputScale") != DISPLAY_SCALE:
        raise ValueError(f"table was fitted on input scale {d.get('inputScale')!r}, the scorer reports {DISPLAY_SCALE!r}")
    return Isotonic(version=str(d["version"]), points=tuple((float(x), float(y)) for x, y in d["points"]),
                    low=float(d["low"]), high=float(d["high"]), fitted=bool(d["fitted"]), source=str(d.get("source", "")))


def load_table(path: str | Path) -> Isotonic:
    """Read a table written by gate/calibrate.py. Raises ValueError on any format problem (the scorer refuses to start)."""
    return table_from_dict(json.loads(Path(path).read_text(encoding="utf-8")))
