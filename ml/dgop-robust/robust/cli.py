"""Commands (all through run.py, python -I)."""
from __future__ import annotations

import argparse
import json
import time


def main(argv: list[str]) -> None:
    ap = argparse.ArgumentParser(prog="run.py")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("items", help="cut app-length items (cached)")
    p.add_argument("sets", nargs="+")
    p = sub.add_parser("eval", help="score items × conditions with one model pair")
    p.add_argument("set")
    p.add_argument("--model", default="base", help="'base' (shipped, pinned) or a folder with aligner/ and scorer/")
    p.add_argument("--name", default=None)
    p.add_argument("--conds", default="all")
    p.add_argument("--limit", type=int, default=None)
    p.add_argument("--diagnose", action="store_true")
    p.add_argument("--shard", default=None, help="k/n: only clusters whose sorted index ≡ k (mod n), to split one set over PCs")
    p = sub.add_parser("parity", help="score_take vs the service's score_wav on real takes")
    p.add_argument("--n", type=int, default=20)
    p = sub.add_parser("report", help="aggregate rows → out/*.json")
    p.add_argument("names", nargs="+")
    p.add_argument("--out", required=True)
    p = sub.add_parser("compare", help="paired candidate − base with the pre-registered gates")
    p.add_argument("base")
    p.add_argument("cand")
    p.add_argument("--out", required=True)
    p = sub.add_parser("power", help="sample size for the clean-condition gates from an earlier paired comparison")
    p.add_argument("base")
    p.add_argument("cand")
    p.add_argument("--out", required=True)
    p.add_argument("--power", type=float, default=0.9)
    p.add_argument("--grid", default="", help="cluster counts to check by resampling, e.g. 200,320,790")
    p.add_argument("--sims", type=int, default=400)
    p.add_argument("--reps", type=int, default=400)
    p = sub.add_parser("speakers", help="voice overlap of FLEURS train with FLEURS validation/test and Zeroth (no scores)")
    p.add_argument("train_parquet")
    p.add_argument("--out", required=True)
    p = sub.add_parser("train", help="fine-tune with channel augmentation")
    p.add_argument("--which", choices=["scorer", "aligner"], required=True)
    p.add_argument("--init", default="base")
    p.add_argument("--out", required=True)
    p.add_argument("--epochs", type=float, default=2.0)
    p.add_argument("--lr", type=float, default=1e-5)
    p.add_argument("--batch-seconds", type=float, default=160.0)
    p.add_argument("--max-steps", type=int, default=0)
    p.add_argument("--seed", type=int, default=20261209)
    p.add_argument("--clean-p", type=float, default=0.3)
    p.add_argument("--workers", type=int, default=6)
    p.add_argument("--qat", action="store_true", help="train through int8 rounding (straight-through)")
    p.add_argument("--contrast", type=float, default=0.0, help="weight of the near-sound contrast loss (SPEAK3); 0 = off")
    p.add_argument("--contrast-k", type=int, default=4, help="near-sound alternatives per utterance")
    p.add_argument("--contrast-margin", type=float, default=3.0, help="margin in nats")
    p.add_argument("--save-every", type=int, default=0, help="also write a checkpoint folder every N steps (0 = only at the end)")
    p = sub.add_parser("export", help="trained checkpoint → int8 file in the scorer's format")
    p.add_argument("ckpt")
    p.add_argument("--out", required=True)
    a = ap.parse_args(argv)

    if a.cmd == "items":
        from . import segments
        from .engine import GpuEngine
        e = GpuEngine()
        for s in a.sets:
            t0 = time.perf_counter()
            items = segments.build(e, s)
            spk = len({i["spk"] for i in items})
            print(f"{s}: {len(items)} items, {spk} speakers/clusters, {time.perf_counter() - t0:.0f} s")
    elif a.cmd == "eval":
        from . import evaluate, perturb, segments
        from .engine import GpuEngine
        from pathlib import Path
        e = GpuEngine() if a.model == "base" else GpuEngine(name=Path(a.model).name, aligner_dir=Path(a.model) / "aligner", scorer_dir=Path(a.model) / "scorer")
        print("model sha256:", {k: v[:12] for k, v in e.sha.items()})
        items = _items(a.set)
        if a.shard:
            k, n = (int(x) for x in a.shard.split("/"))
            cl = sorted({it["spk"] for it in items})
            mine = {c for i, c in enumerate(cl) if i % n == k}
            items = [it for it in items if it["spk"] in mine]
            print(f"shard {k}/{n}: {len(mine)} clusters, {len(items)} items")
        conds = perturb.BATTERY if a.conds == "all" else a.conds.split(",")
        name = a.name or f"{a.set}--{e.name}"
        evaluate.run(e, a.set, items, conds, name, diagnose=a.diagnose, limit=a.limit)
    elif a.cmd == "parity":
        from . import perturb, segments
        from .engine import GpuEngine, parity_with_service
        e = GpuEngine()
        items = _items("tts")[: a.n] + _items("zeroth-test")[: a.n]
        takes = [(perturb.make_take(it["words"], c, segments.seed_of("take", it["id"], c), segments.talkers_for(segments.babble_talkers("x"), it["spk"], it["id"])), it["text"])
                 for it in items for c in ("clean", "babble15", "reverb04")]
        print(json.dumps(parity_with_service(e, takes)))
    elif a.cmd == "report":
        from . import stats
        stats.report(a.names, a.out)
    elif a.cmd == "compare":
        from . import stats
        stats.compare(a.base, a.cand, a.out)
    elif a.cmd == "power":
        from . import power
        power.run(a.base, a.cand, a.out, power=a.power, sims=a.sims, reps=a.reps, grid=a.grid)
    elif a.cmd == "speakers":
        from . import speakers
        from .engine import GpuEngine
        speakers.run(GpuEngine(), a.train_parquet, a.out)
    elif a.cmd == "train":
        from . import train
        train.main(a)
    elif a.cmd == "export":
        from . import train
        train.export(a.ckpt, a.out)


def _items(name: str):
    import pickle
    from . import paths
    f = paths.cache("items", f"{name}.pkl")
    if not f.exists():
        raise SystemExit(f"run 'items {name}' first")
    return pickle.loads(f.read_bytes())
