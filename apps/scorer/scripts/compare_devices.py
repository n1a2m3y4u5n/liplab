"""Do CPU and CUDA give the same reference scores? Run every recording through score_wav on both devices.

    python scripts/compare_devices.py --model-dir D:/models --recordings rec [--devices cpu cuda] [--out compare.json]

Prints, per recording, status/band/raw on each device and the largest differences; exits 1 if any band or status
differs or raw differs by more than --tol (default 0.5 on the 0-100 display scale, well inside the MDC95 of ~21).
Recordings follow bench_matrix.py (``<x>_<sentenceId>_<y>.wav`` + sentences.txt). Synthetic voices: this checks
that the devices agree, not that the scores are right.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "src"))
sys.path.insert(0, str(HERE / "scripts"))

from bench_matrix import load_set  # noqa: E402


def run(device: str, model_dir: Path, clips, threads: int) -> tuple[list[dict], float]:
    from liplab_scorer import recheck, service
    from liplab_scorer.model import Engine

    engine = Engine(model_dir / "aligner", model_dir / "scorer", threads=threads, device=device)
    if str(engine.device) != device and not str(engine.device).startswith(device):
        raise SystemExit(f"asked for {device}, got {engine.device}")
    rp = recheck.load_params() if recheck.enabled() else None
    service.score_wav(engine, clips[0][0], clips[0][1], recheck_params=rp)  # warm-up
    out, t0 = [], time.perf_counter()
    for data, text in clips:
        r = service.score_wav(engine, data, text, recheck_params=rp)
        t = r.get("therapist") or {}
        out.append({"status": r["status"], "abstain": r.get("abstain"), "band": r.get("band"), "raw": t.get("raw"),
                    "display": t.get("display"), "inferMs": r["timing"]["inferMs"]})
    return out, (time.perf_counter() - t0) / len(clips)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model-dir", type=Path, required=True)
    ap.add_argument("--recordings", type=Path, required=True)
    ap.add_argument("--devices", nargs=2, default=["cpu", "cuda"])
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--tol", type=float, default=0.5)
    ap.add_argument("--out", type=Path, default=Path("compare_devices.json"))
    args = ap.parse_args()
    clips = load_set(args.recordings)
    a_dev, b_dev = args.devices
    a, a_s = run(a_dev, args.model_dir, clips, args.threads)
    b, b_s = run(b_dev, args.model_dir, clips, args.threads)
    rows, bad, worst = [], 0, 0.0
    for i, (x, y) in enumerate(zip(a, b)):
        same = x["status"] == y["status"] and x["band"] == y["band"] and x["abstain"] == y["abstain"]
        d = abs((x["display"] or 0) - (y["display"] or 0)) if x["display"] is not None and y["display"] is not None else 0.0
        worst = max(worst, d)
        if not same or d > args.tol:
            bad += 1
        rows.append({"i": i, a_dev: x, b_dev: y, "displayDiff": round(d, 4), "same": same})
    summary = {"n": len(clips), "mismatches": bad, "maxDisplayDiff": round(worst, 4), "tol": args.tol,
               f"{a_dev}MsPerClip": round(a_s * 1000), f"{b_dev}MsPerClip": round(b_s * 1000)}
    args.out.write_text(json.dumps({"summary": summary, "rows": rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
