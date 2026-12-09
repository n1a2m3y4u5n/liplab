"""``python -m clipqa fit``: pick the thresholds and measure what they do → clipqa/thresholds.json + out/validation.json

Data (rows in the cache, see collect.py):
- untouched: every dev clip (4,940). These already passed the old app's Whisper large-v3 + D-GOP gate, so they are
  mostly good — but not certainly, so a flag on one is counted as a *false flag* (an upper bound).
- faults: a stratified sample (voice × length bucket, 30 each = 450 clips), every fault in faults.py applied to each.
- concat: joined clips whose boundary is known (syllable timing).

Protocol: texts are split in two halves by a hash of the text (library.half). Each check's thresholds are chosen on
half 0 only: the grid value that detects the most of that check's faults while flagging at most its budget of the
untouched half-0 clips. Every number reported as the result is from half 1, which the choice never saw. Detection
counts only clips whose untouched version passed (a fault on an already-flagged clip proves nothing). As a stability
check the choice is repeated the other way round (chosen on 1, reported on 0).
"""
from __future__ import annotations

import json
from collections import defaultdict
from contextlib import contextmanager
from datetime import date
from itertools import product

import numpy as np

from . import REPO, collect, rules

OUT = REPO / "ml" / "clip-qa" / "out"
BUCKETS = ("1", "short", "long")
# the fault family each check is meant to catch (every fault is reported against all checks together)
TARGETS = {
    "text": ("word", "syllable", "jamo"),
    "end": ("trunc100", "trunc150", "trunc200", "truncpad100", "truncpad150", "truncpad200"),
    "noise": ("white20", "white10", "babble20", "babble10"),
}
# share of untouched tune clips each check may flag
BUDGET = {"text": {"1": 0.03, "short": 0.02, "long": 0.015}, "end": 0.01, "noise": 0.002}
GRID = {
    "text": dict(cer=[0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.67, 0.75, 0.8, 1.0, 1.01, 1.5, 9],
                 llr=[-0.5, -0.75, -1.0, -1.25, -1.5, -2.0, -2.5, -3.0, -3.5, -4.0, -5.0, -6.0, -7.0, -8.0, -10.0, -99],
                 lowRun=[2, 3, 99]),
    "end": dict(trailMinMs=[20, 40, 60], endDb=[-4, -3, -2, -1, 0, 1, 2, 3, 99], lastConf=[0, 0.02, 0.05, 0.1, 0.2],
                lastSylMs=[60, 80, 100]),
    "noiseSnrDb": [15, 20, 25, 30, 35, 40],
    "sylLeadMs": [0, 10, 20, 30, 40],
}


def _rate(xs) -> float:
    xs = list(xs)
    return float(np.mean(xs)) if xs else float("nan")


def _label(r: dict) -> str:
    """The text the clip is checked against (a text fault pretends the label says something else)."""
    return r.get("faultText") or r["text"]


def _search(grid: dict, bad, untouched, faulty, budget):
    """Best detection on `faulty` with false flags on `untouched` within budget; ties → fewer false flags."""
    best = None
    keys = list(grid)
    for vals in product(*(grid[k] for k in keys)):
        th = dict(zip(keys, vals))
        ffr = _rate(bad(r, th) for r in untouched)
        if ffr > budget:
            continue
        det = _rate(bad(r, th) for r in faulty)
        if best is None or det > best[0] + 1e-9 or (abs(det - best[0]) < 1e-9 and ffr < best[1] - 1e-9):
            best = (det, ffr, th)
    return best


def _lead_err(rs, lead):
    return np.array([max(0.0, r["predStart"] - lead) - r["truthStart"] for r in rs], float)


def select(dev: list[dict], fa: list[dict], concat: list[dict]) -> tuple[dict, dict]:
    """Thresholds from one half's rows → (thresholds, what they did on that half)."""
    th: dict = {"text": {}}
    tune: dict = {}
    for b in BUCKETS:
        u = [r for r in dev if r["bucket"] == b]
        f = [r for r in fa if r["bucket"] == b and r["fault"] in TARGETS["text"]]
        det, ffr, t = _search(GRID["text"], rules.text_bad, u, f, BUDGET["text"][b])
        th["text"][b] = t
        tune[f"text/{b}"] = {"detectedPct": round(det * 100, 1), "falseFlagPct": round(ffr * 100, 2)}
    f = [r for r in fa if r["fault"] in TARGETS["end"]]
    det, ffr, th["end"] = _search(GRID["end"], rules.end_bad, dev, f, BUDGET["end"])
    tune["end"] = {"detectedPct": round(det * 100, 1), "falseFlagPct": round(ffr * 100, 2)}
    f = [r for r in fa if r["fault"] in TARGETS["noise"]]
    det, ffr, t = _search({"v": GRID["noiseSnrDb"]}, lambda r, t: r.get("snrDb", 99) < t["v"], dev, f, BUDGET["noise"])
    th["noiseSnrDb"] = t["v"]
    tune["noise"] = {"detectedPct": round(det * 100, 1), "falseFlagPct": round(ffr * 100, 2)}
    ok = [r for r in concat if r.get("ok")]
    mae = {lead: float(np.mean(np.abs(_lead_err(ok, lead)))) for lead in GRID["sylLeadMs"]}
    th["sylLeadMs"] = min(mae, key=mae.get)
    tune["sylLead"] = {str(k): round(v, 1) for k, v in mae.items()}
    return th, tune


@contextmanager
def using(th: dict):
    saved = dict(rules.TH)
    rules.TH.update(th)
    try:
        yield
    finally:
        rules.TH.clear()
        rules.TH.update(saved)


def evaluate(dev: list[dict], fa: list[dict]) -> dict:
    """What the rules in force do on these rows."""
    flags = {r["id"]: rules.judge(r, r["text"]) for r in dev}
    clean = {r["id"] for r in fa if r["fault"] == "none" and not rules.judge(r, r["text"])}
    det = {}
    for fault in sorted({r["fault"] for r in fa} - {"none"}):
        rs = [r for r in fa if r["fault"] == fault and r["id"] in clean]
        hit = [rules.judge(r, _label(r)) for r in rs]
        by_b = {b: round(_rate(bool(h) for r, h in zip(rs, hit) if r["bucket"] == b) * 100, 1) for b in BUCKETS}
        reasons: dict = defaultdict(int)
        for h in hit:
            for q in h:
                reasons[q] += 1
        det[fault] = {"n": len(rs), "detectedPct": round(_rate(bool(h) for h in hit) * 100, 1), "byBucketPct": by_b,
                      "reasons": dict(sorted(reasons.items(), key=lambda x: -x[1]))}
    ffr = {"all": round(_rate(bool(f) for f in flags.values()) * 100, 2)}
    for b in BUCKETS:
        ffr[b] = round(_rate(bool(flags[r["id"]]) for r in dev if r["bucket"] == b) * 100, 2)
    reasons: dict = defaultdict(int)
    for f in flags.values():
        for q in f:
            reasons[q] += 1
    fam = {k: round(_rate(det[f]["detectedPct"] for f in v if f in det), 1) for k, v in TARGETS.items()}
    return {"untouchedClips": len(dev), "falseFlagPct": ffr, "falseFlagReasons": dict(reasons),
            "faultBaseClips": len(clean), "familyMeanDetectedPct": fam, "detection": det}


def boundary(concat: list[dict], lead: float) -> dict:
    """Syllable starts against the known join (the second clip's speech onset)."""
    out: dict = {}
    ok = [r for r in concat if r.get("ok")]
    for kind in ("tight", "pause", "chain", "all"):
        rs = [r for r in ok if kind == "all" or r["kind"] == kind]
        if not rs:
            continue
        err = _lead_err(rs, lead)
        raw = _lead_err(rs, 0)
        old = np.array([r["oldMapStart"] - r["truthStart"] for r in rs if r.get("oldMapStart") is not None], float)
        a = np.abs(err)
        out[kind] = {
            "boundaries": len(rs),
            "signedMedianMs": round(float(np.median(err)), 1),
            "absMedianMs": round(float(np.median(a)), 1), "absP90Ms": round(float(np.percentile(a, 90)), 1),
            "within50MsPct": round(float(np.mean(a <= 50)) * 100, 1), "within100MsPct": round(float(np.mean(a <= 100)) * 100, 1),
            "noLead": {"signedMedianMs": round(float(np.median(raw)), 1), "absMedianMs": round(float(np.median(np.abs(raw))), 1),
                       "absP90Ms": round(float(np.percentile(np.abs(raw), 90)), 1)},
            "oldMapping": {"absMedianMs": round(float(np.median(np.abs(old))), 1),
                           "absP90Ms": round(float(np.percentile(np.abs(old), 90)), 1)} if len(old) else None,
        }
    out["failedJoins"] = sum(1 for r in concat if not r.get("ok"))
    return out


def agreement(dev: list[dict]) -> dict:
    """New timing (before the start lead) vs the manifest's existing `syl` (same aligner, older pipeline: no tail trim,
    frame time = duration / frames, the final syllable fixed by a heuristic) and vs the energy onset/offset."""
    parts = defaultdict(list)
    for r in dev:
        n, o = r.get("syl"), r.get("oldSyl")
        if r["bucket"] == "1" or not n or not o or len(n) != len(o):
            continue
        for i in range(len(n)):
            parts["first" if i == 0 else "last" if i == len(n) - 1 else "inner"].append(n[i][0] - o[i][0])
        parts["lastEnd"].append(n[-1][1] - o[-1][1])
    out = {}
    for k, v in parts.items():
        a = np.abs(np.array(v, float))
        out[k] = {"n": len(v), "signedMedianMs": round(float(np.median(v)), 1), "absMedianMs": round(float(np.median(a)), 1),
                  "absP90Ms": round(float(np.percentile(a, 90)), 1), "within40MsPct": round(float(np.mean(a <= 40)) * 100, 1)}
    on = np.array([r["syl"][0][0] - r["leadMs"] for r in dev if r.get("syl") and "leadMs" in r], float)
    off = np.array([r["syl"][-1][1] - r["speechEndMs"] for r in dev if r.get("syl") and "speechEndMs" in r], float)
    out["firstStartMinusEnergyOnset"] = {"medianMs": round(float(np.median(on)), 1), "absP90Ms": round(float(np.percentile(np.abs(on), 90)), 1)}
    out["lastEndMinusEnergyEnd"] = {"medianMs": round(float(np.median(off)), 1), "absP90Ms": round(float(np.percentile(np.abs(off), 90)), 1)}
    out["clipsWithSyl"] = sum(1 for r in dev if r.get("syl"))
    out["multiSyllableClips"] = sum(1 for r in dev if r["bucket"] != "1")
    return out


def main() -> None:
    dev, fa, concat = collect.rows("dev"), collect.rows("faults"), collect.rows("concat")
    half = lambda rows, h: [r for r in rows if r.get("half") == h]  # noqa: E731
    th, tune = select(half(dev, 0), half(fa, 0), half(concat, 0))
    with using(th):
        test = evaluate(half(dev, 1), half(fa, 1))
    th_rev, _ = select(half(dev, 1), half(fa, 1), half(concat, 1))
    with using(th_rev):
        rev = evaluate(half(dev, 0), half(fa, 0))
    (rules.FILE).write_text(json.dumps({
        "fitted": date.today().isoformat(), "by": "python -m clipqa fit (chosen on half 0)", "thresholds": th,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    rules.load()
    result = {
        "generated": date.today().isoformat(),
        "protocol": __doc__.strip().split("\n\n")[2],
        "budgets": BUDGET,
        "thresholds": rules.describe(),
        "tune": tune,
        "test": test,
        "reverse": {"thresholds": th_rev, "falseFlagPct": rev["falseFlagPct"], "familyMeanDetectedPct": rev["familyMeanDetectedPct"],
                    "detectedPct": {k: v["detectedPct"] for k, v in rev["detection"].items()}},
        "boundary": {"tune": boundary(half(concat, 0), th["sylLeadMs"]), "test": boundary(half(concat, 1), th["sylLeadMs"])},
        "agreementWithExistingSyl": agreement(dev),
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "validation.json").write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(json.dumps({"thresholds": th, "tune": tune, "test": {k: test[k] for k in ("falseFlagPct", "falseFlagReasons", "familyMeanDetectedPct")},
                      "detectedPct": {k: v["detectedPct"] for k, v in test["detection"].items()},
                      "reverse": result["reverse"], "boundaryTest": result["boundary"]["test"]}, ensure_ascii=False, indent=1))
