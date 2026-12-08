"""Isotonic calibration of the display score onto P(SLP accepts the reading), fitted on calibration speakers only.

    .venv/Scripts/python -m gate.calibrate --manifest M.csv --scores var/gate/scores.jsonl --out var/gate/calibration.json
                                           [--split var/gate/split.json]

- Split: speakers, not clips. Within each group (general / ci / ha) the sorted speaker IDs are shuffled with
  prereg.SEED and the first round(prereg.CAL_FRACTION × n) become calibration speakers; the rest are test speakers.
  A given --split file is used as is, after the leak check.
- Leak check (before anything is written): a speaker (after strip + casefold) in both sets, or a speaker in the
  manifest that the split does not assign, stops the run with LeakError and no table.
- Fit: x = display score, y = mean of the SLPs' 0/1 accept judgments, on scored, SLP-labelled sentence rows of
  calibration speakers (synthetic different-sentence pairs carry no labels and are not used). Pool-adjacent-violators
  with tied x pooled (liplab_scorer.calibration.fit_isotonic); bands low < prereg.BAND_LOW ≤ mid < prereg.BAND_HIGH ≤ high.
- Report: ECE on the held-out test speakers before (display / 100 read as a probability) and after.
- Output: the JSON the scorer loads (liplab_scorer.calibration.load_table, env LIPLAB_SCORER_CALIBRATION).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

from liplab_scorer import calibration as C

from . import metrics, prereg
from .manifest import Row, norm_id, read_manifest
from .scores import load_cache


class LeakError(ValueError):
    """The calibration/test split shares a speaker (or leaves one unassigned)."""


def make_split(rows: list[Row], frac: float = prereg.CAL_FRACTION, seed: int = prereg.SEED) -> dict:
    by_group: dict[str, list[str]] = {}
    for spk, grp in sorted({(r.speaker, r.group) for r in rows}):
        by_group.setdefault(grp, []).append(spk)
    rng = np.random.default_rng(seed)
    cal: list[str] = []
    test: list[str] = []
    for grp in sorted(by_group):
        spk = sorted(by_group[grp])
        order = rng.permutation(len(spk))
        k = int(round(frac * len(spk)))
        cal += [spk[i] for i in order[:k]]
        test += [spk[i] for i in order[k:]]
    return {"seed": seed, "calFraction": frac, "stratifiedBy": "group", "calibration": sorted(cal), "test": sorted(test)}


def check_split(split: dict, rows: list[Row]) -> tuple[set[str], set[str]]:
    cal = [norm_id(s) for s in split.get("calibration", [])]
    test = [norm_id(s) for s in split.get("test", [])]
    both = sorted(set(cal) & set(test))
    if both:
        raise LeakError(f"{len(both)} speaker(s) in both calibration and test: {both[:10]}")
    missing = sorted({r.speaker for r in rows} - set(cal) - set(test))
    if missing:
        raise LeakError(f"{len(missing)} speaker(s) not assigned by the split: {missing[:10]}")
    return set(cal), set(test)


def labelled(rows: list[Row], scores: dict[str, dict], speakers: set[str]) -> list[tuple[Row, float, float]]:
    out = []
    for r in rows:
        if r.task != "sentence" or r.synthetic_pair or r.speaker not in speakers:
            continue
        y = r.accept_mean()
        s = scores.get(r.key)
        if y is None or not s or s.get("status") != "scored" or s.get("display") is None:
            continue
        out.append((r, float(s["display"]), y))
    return out


def fit(rows: list[Row], scores: dict[str, dict], split: dict, rs_seed: int = prereg.SEED,
        B: int = prereg.BOOTSTRAP) -> tuple[C.Isotonic, dict]:
    """→ (table, report). Raises LeakError before fitting if the split leaks."""
    cal_spk, test_spk = check_split(split, rows)
    cal = labelled(rows, scores, cal_spk)
    test = labelled(rows, scores, test_spk)
    if len(cal) < 2:
        raise ValueError(f"only {len(cal)} SLP-labelled scored rows from calibration speakers: nothing to fit")
    if {r.speaker for r, _, _ in cal} & {r.speaker for r, _, _ in test}:  # belt and braces: cannot happen after check
        raise LeakError("a speaker contributes rows to both fits")
    xs = [x for _, x, _ in cal]
    ys = [y for _, _, y in cal]
    digest = hashlib.sha256(json.dumps([sorted(cal_spk), xs, ys]).encode()).hexdigest()[:8]
    version = f"slp-isotonic-{dt.date.today():%Y%m%d}-{digest}"
    table = C.fit_isotonic(xs, ys, version=version, low=prereg.BAND_LOW, high=prereg.BAND_HIGH,
                           source=f"gate/calibrate.py: {len(cal)} rows, {len({r.speaker for r, _, _ in cal})} "
                                  f"calibration speakers, seed {split.get('seed')}")
    report: dict = {"version": version, "nCalRows": len(cal), "nCalSpeakers": len({r.speaker for r, _, _ in cal}),
                    "nTestRows": len(test), "nTestSpeakers": len({r.speaker for r, _, _ in test}),
                    "bands": {"low": prereg.BAND_LOW, "high": prereg.BAND_HIGH}, "split": split}
    if test:
        spk = [r.speaker for r, _, _ in test]
        strata = {r.speaker: r.gate_group for r, _, _ in test}
        rs = metrics.Resampler(spk, strata, B=B, seed=rs_seed)
        y = [v for _, _, v in test]
        before = [min(1.0, max(0.0, x / 100)) for _, x, _ in test]
        after = [table(x) for _, x, _ in test]
        report["eceBefore"] = metrics.ece_ci(before, y, spk, rs).as_dict()
        report["eceAfter"] = metrics.ece_ci(after, y, spk, rs).as_dict()
    return table, report


def write_table(table: C.Isotonic, report: dict, out: Path) -> None:
    meta = {k: report[k] for k in ("nCalRows", "nCalSpeakers", "nTestRows", "nTestSpeakers") if k in report}
    meta.update({"seed": report["split"].get("seed"), "calFraction": report["split"].get("calFraction"),
                 "eceAfterTest": (report.get("eceAfter") or {}).get("value"), "fittedAt": dt.datetime.now().isoformat(timespec="seconds")})
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(C.table_to_dict(table, "p_slp_accept", meta), ensure_ascii=False, indent=1), encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--manifest", required=True, type=Path)
    ap.add_argument("--scores", required=True, type=Path, help="scorer cache JSONL (run_gate writes it)")
    ap.add_argument("--split", type=Path, help="split JSON; default: make one with prereg.SEED and save it next to --out")
    ap.add_argument("--out", required=True, type=Path)
    a = ap.parse_args(argv)
    rows = read_manifest(a.manifest)
    split = json.loads(a.split.read_text(encoding="utf-8")) if a.split else make_split(rows)
    try:
        table, report = fit(rows, load_cache(a.scores), split)
    except LeakError as exc:
        print(f"REFUSED (no table written): {exc}", file=sys.stderr)
        return 2
    write_table(table, report, a.out)
    if not a.split:
        (a.out.parent / "split.json").write_text(json.dumps(split, indent=1), encoding="utf-8")
    eb, ea = report.get("eceBefore", {}), report.get("eceAfter", {})
    print(f"wrote {a.out} ({table.version}); ECE on test speakers before {eb.get('value')} {eb.get('ci')} "
          f"→ after {ea.get('value')} {ea.get('ci')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
