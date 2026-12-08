"""How precise will the D-GOP gate be at the planned sample? (docs/03-ml/dgop-gate-prereg.md §7)

Runs the *same* analysis code as the real gate (run_gate.evaluate: speaker split, isotonic calibration on calibration
speakers, speaker-cluster bootstrap) on synthetic studies from gate/synth.py, for three speaker plans and three worlds.

Speakers (all worlds): speaker effects heavy-tailed (t, df 4), hearing-impaired readings 82 ± 12 display points,
general 86 ± 4, different sentences 38 ± 11. With the old pipeline's behaviour (no abstain) this reproduces the old
608 category-28 result: 18 hearing-impaired speakers → AUC ≈ 0.97, 95 % interval ≈ 0.05 wide (observed 0.971
[0.946, 0.994]). The worlds add the current scorer's content abstains (75 % of different-sentence pairs, 3 % / 8 % of
readings general / HI; the TTS dry run abstained on ~90 % of different-sentence pairs) and differ only in how much the
scorer mis-hears whole speakers relative to the SLPs (speaker-level bias, SD 0 / 3 / 6 display points). That bias is
what moves the 'low' rate on accepted readings and the machine–SLP ICC, so each world's large-sample truth is printed.

Run: .venv/Scripts/python -m gate.precision_sim [--sims 200] [--bootstrap 1000]   (numpy; seeded; ~23 min on main-desk)
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np

from . import prereg, run_gate, synth

BASE = dict(mu=(86.0, 82.0), sd_spk=(4.0, 12.0), spk_df=4.0, mismatch_mu=38.0, mismatch_sd=11.0,
            p_mismatch_abstain=0.75, p_content_abstain=(0.03, 0.08))
WORLDS = {f"화자 편향 SD {b}": {**BASE, "sd_spk_machine": float(b)} for b in (0, 3, 6)}
PLANS = [(20, 10), (30, 20), (45, 30)]
CRIT = ("S1", "S2", "S3", "S4", "S5", "S6")


def one(world: dict, n_g: int, n_h: int, seed: int, B: int) -> dict:
    rows, scores, machine = synth.generate(n_general=n_g, n_hi=n_h, seed=seed, sound_labelled=0, pair_speakers=(0, 0),
                                           vot_speakers=0, **world)
    plan = prereg.PLAN_SPEAKERS  # the 80 % floor scales with the simulated plan
    prereg.PLAN_SPEAKERS = {"general": n_g, "hi": n_h}
    try:
        result, _, _ = run_gate.evaluate(rows, scores, machine, B=B, seed=seed)
    finally:
        prereg.PLAN_SPEAKERS = plan
    out = {}
    for c in result["rows"][0]["criteria"]:
        if c["id"] in CRIT and c.get("estimate"):
            e = c["estimate"]
            out[c["id"]] = (e["value"], e["ci"][0], e["ci"][1], c["verdict"])
    out["row"] = result["rows"][0]["verdict"]
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sims", type=int, default=200)
    ap.add_argument("--bootstrap", type=int, default=1000)
    ap.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1] / "var" / "gate" / "precision_sim.json")
    a = ap.parse_args(argv)
    t0 = time.perf_counter()
    report: dict = {"sims": a.sims, "bootstrap": a.bootstrap, "worlds": {}}
    for wname, world in WORLDS.items():
        big = one(world, 600, 400, 7, 100)  # the world's truth ≈ point estimates of a 1,000-speaker study
        truth = {c: round(big[c][0], 3) for c in CRIT if c in big}
        report["worlds"][wname] = {"truth": truth}
        print(f"\n== {wname} ==  truth ≈ " + ", ".join(f"{c} {v:.3f}" for c, v in truth.items()))
        print("  median estimate [median lower, median upper] · half-width median/p90 · P(criterion passes)")
        for n_g, n_h in PLANS:
            res = [one(world, n_g, n_h, 1000 * n_g + s, a.bootstrap) for s in range(a.sims)]
            summ: dict = {}
            for cid in CRIT:
                vals = [r[cid] for r in res if cid in r and None not in r[cid][:3]]
                if not vals:
                    continue
                v = np.array([x[:3] for x in vals], float)
                hw = (v[:, 2] - v[:, 1]) / 2
                summ[cid] = {"median": round(float(np.median(v[:, 0])), 4), "medianLo": round(float(np.median(v[:, 1])), 4),
                             "medianHi": round(float(np.median(v[:, 2])), 4), "medianHalfWidth": round(float(np.median(hw)), 4),
                             "p90HalfWidth": round(float(np.percentile(hw, 90)), 4),
                             "pPass": round(float(np.mean([x[3] == "pass" for x in vals])), 3)}
            summ["rowPass"] = round(float(np.mean([r["row"] == "pass" for r in res])), 3)
            report["worlds"][wname][f"{n_g}+{n_h}"] = summ
            line = " · ".join(f"{c} {d['median']:.3f} [{d['medianLo']:.3f}, {d['medianHi']:.3f}] "
                              f"±{d['medianHalfWidth']:.3f}/{d['p90HalfWidth']:.3f} p={d['pPass']:.2f}"
                              for c, d in summ.items() if c != "rowPass")
            print(f"  {n_g}+{n_h}: {line} · row {summ['rowPass']:.2f}  ({time.perf_counter() - t0:.0f}s)", flush=True)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"→ {a.out}")


if __name__ == "__main__":
    main()
