"""python -m clipqa <command>   (run from ml/clip-qa; see README.md)

  check   --items items.jsonl [--audio-root DIR] --out verdict.json [--index-out index.json]   new recordings / TTS
  dev     measure every clip of the dev library (rows in the cache outside the repo)
  faults  fault-injection sample                       concat  syllable-boundary ground truth by joining clips
  fit     thresholds on the tune half (→ clipqa/thresholds.json), numbers on the test half (→ out/validation.json)
  report  apply the rules to the dev rows → out/report.json + apps/web/src/data/devClipsQa.json
  parity  CPU int8 vs CUDA on a few clips (same transcript, spans within a frame)
"""
from __future__ import annotations

import argparse
import sys


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="clipqa")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("dev", "faults", "concat", "parity"):
        p = sub.add_parser(name)
        p.add_argument("--device", default="auto")
        p.add_argument("--limit", type=int, default=0)
    sub.add_parser("fit")
    sub.add_parser("report")
    p = sub.add_parser("check")
    p.add_argument("--items", required=True, help="JSONL: {id, text, path | file, voice?} per clip")
    p.add_argument("--audio-root", default=None, help="folder the relative paths are under")
    p.add_argument("--out", required=True)
    p.add_argument("--index-out", default=None, help="contentClips.json-format index of the clips that pass")
    p.add_argument("--device", default="auto")
    a = ap.parse_args(argv)

    if a.cmd == "fit":
        from . import fit
        fit.main()
        return 0
    if a.cmd == "report":
        from . import report
        report.main()
        return 0
    from .engine import Models

    models = Models(a.device)
    print(f"models on {models.device}: aligner {models.sha256['aligner'][:8]}… scorer {models.sha256['scorer'][:8]}…", flush=True)
    if a.cmd == "check":
        from . import pipeline
        return pipeline.main(a, models)
    from . import collect
    if a.cmd == "dev":
        print(collect.run_dev(models, a.limit), "clips")
    elif a.cmd == "faults":
        print(collect.run_faults(models, a.limit or 30), "clips")
    elif a.cmd == "concat":
        print(collect.run_concat(models, a.limit or 300), "joins")
    elif a.cmd == "parity":
        from . import parity
        parity.main(models, a.limit or 12)
    return 0


if __name__ == "__main__":
    sys.exit(main())
