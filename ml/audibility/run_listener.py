"""Machine-listener experiment: every stimulus clip × every (audiogram, presentation level) condition.

    ml/.venv/Scripts/python ml/audibility/run_listener.py [--limit N] [--check]

Writes (aggregates only; no audio, no clip ids):
- out/listener_conditions.json   the audiograms (family, split) and levels
- out/listener_units.npz         per condition × unit: Σ P(correct), Σ argmax-correct, n; per condition × token: summed
                                 posterior over the class (soft confusion rows)
Per-item values go to the cache outside the repo (for bootstrap intervals).
Seeds: audiogram generator 20261209 (train) / 20261210 (held-out); noise seed = clip index.
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch

import archetypes
import sii
import stimuli
from hlsim import Simulator
from listener import Recogniser, ctc_loglik, token_ids

OUT = Path(__file__).resolve().parent / "out"
LEVELS = {e: sii.STATED_OVERALL[e] for e in sii.EFFORTS}
N_TRAIN, N_TEST = 40, 30
SEED_TRAIN, SEED_TEST = 20261209, 20261210


def conditions() -> tuple[list[dict], list[np.ndarray]]:
    auds: list[dict] = []
    for fam, name, th in archetypes.named():
        auds.append({"name": name, "family": fam, "split": "archetype", "db": th.tolist()})
    for i, th in enumerate(archetypes.random_audiograms(N_TRAIN, SEED_TRAIN)):
        auds.append({"name": f"train-{i:02d}", "family": "random", "split": "train", "db": th.tolist()})
    for i, th in enumerate(archetypes.random_audiograms(N_TEST, SEED_TEST)):
        auds.append({"name": f"test-{i:02d}", "family": "random", "split": "test", "db": th.tolist()})
    return auds, [np.array(a["db"]) for a in auds]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0, help="only the first N clips (smoke test)")
    ap.add_argument("--check", action="store_true", help="print timing for 3 clips and stop")
    args = ap.parse_args()
    torch.manual_seed(0)
    np.random.seed(0)

    auds, ths = conditions()
    conds = [(a, lev) for a in range(len(auds)) for lev in LEVELS.values()]
    clips, audio = stimuli.build()
    if args.limit:
        clips = clips[:: max(1, len(clips) // args.limit)][: args.limit]
    units = sorted({it["unit"] for c in clips for it in c["items"] if it["kind"] != "id"})
    tokens = stimuli.ONSETS + stimuli.NUCLEI + stimuli.CODAS
    u_index = {u: i for i, u in enumerate(units)}
    t_index = {t: i for i, t in enumerate(tokens)}
    C = len(conds)
    # [Σ p, Σ argmax-correct, n] per condition × unit, split by exact ('set') vs context ('ctx') items
    set_acc = np.zeros((2, C, len(units), 3))
    id_acc = np.zeros((C, len(tokens), 3))
    conf = np.zeros((C, len(tokens), max(len(v) for v in stimuli.CLASS.values())))

    sim = Simulator()
    tabs = sim.tables(ths)
    rec = Recogniser("scorer")
    print(f"recogniser sha256 {rec.sha256[:8]}…, {rec.n_dequant} linears dequantised, device {rec.device}; "
          f"{len(clips)} clips × {C} conditions", flush=True)
    per_item: list[np.ndarray] = []
    t0 = time.time()
    for ci, clip in enumerate(clips):
        y = audio[clip["id"]]
        waves = sim.run(y, tabs, [(a, lev) for a, lev in conds], seed=ci)
        lp = rec.log_probs(waves)
        for it in clip["items"]:
            seqs = [token_ids(o) for o in it["options"]]
            ll = ctc_loglik(lp, seqs)  # (C, O)
            post = torch.softmax(ll, dim=1).cpu().numpy()
            p = post[:, it["answer"]]
            hit = (post.argmax(1) == it["answer"]).astype(float)
            per_item.append(p.astype(np.float16))
            if it["kind"] == "id":
                ti = t_index[it["unit"]]
                id_acc[:, ti] += np.stack([p, hit, np.ones_like(p)], 1)
                conf[:, ti, : post.shape[1]] += post
            else:
                k = 0 if it["kind"] == "set" else 1
                set_acc[k, :, u_index[it["unit"]]] += np.stack([p, hit, np.ones_like(p)], 1)
        if args.check and ci == 2:
            dt = time.time() - t0
            print(f"3 clips in {dt:.1f}s → full run ≈ {dt / 3 * len(clips) / 60:.0f} min", flush=True)
            return
        if ci % 100 == 0:
            el = time.time() - t0
            print(f"{ci}/{len(clips)} clips, {el / 60:.1f} min, eta {el / (ci + 1) * (len(clips) - ci - 1) / 60:.0f} min", flush=True)

    OUT.mkdir(exist_ok=True)
    meta = {
        "audiograms": auds,
        "levels": LEVELS,
        "conditions": [[a, lev] for a, lev in conds],
        "units": units,
        "tokens": tokens,
        "n_clips": len(clips),
        "n_texts": len({c["text"] for c in clips}),
        "voices": sorted({c["voice"] for c in clips}),
        "recogniser": {"model": "dgop_ours/scorer int8 (dequantised fp32, bf16 autocast)", "sha256": rec.sha256},
        "source": "liplab-old Supertonic synthetic clips (DEV ONLY, licence unconfirmed); aggregates only",
    }
    (OUT / "listener_conditions.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    np.savez_compressed(OUT / "listener_units.npz", set_acc=set_acc.astype(np.float32), id_acc=id_acc.astype(np.float32),
                        conf=conf.astype(np.float32))
    np.save(stimuli.CACHE / "per_item_pcorrect.npy", np.stack(per_item))
    print(f"done in {(time.time() - t0) / 60:.1f} min → {OUT}", flush=True)


if __name__ == "__main__":
    main()
