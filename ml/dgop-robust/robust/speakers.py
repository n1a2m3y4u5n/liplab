"""Do the new confirmation set's voices overlap earlier sets? (docs/03-ml/dgop-robustness.md §11.2)

FLEURS has no speaker ids. Its paper says train/dev and test have disjoint speakers, but not train and dev. So this
checks it from the audio, with a voice vector from the shipped aligner (mean and spread of one middle layer's states
over the first 8 s, centred, cosine). Nothing here is a model score; no item is kept or dropped by it.

- The layer is chosen on Zeroth test (10 known speakers): same-speaker vs other-speaker pair AUC.
- Control with no overlap by design: each FLEURS test recording's best match among train recordings.
- Question: each FLEURS validation recording's best match among train recordings. If validation speakers also read
  train sentences, these best matches sit above the control's.
- Zeroth (training corpus of both models, incl. the six dev speakers) against FLEURS train, beside FLEURS test.
Writes numbers only.
"""
from __future__ import annotations

import io
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import torch

from liplab_scorer import signal

from . import data, segments, stats

SR = 16000
LAYERS = (3, 6, 9, 12)
MAX_S = 8.0


def _fleurs_rows(f: Path) -> list[dict]:
    rows = []
    pf = pq.ParquetFile(f)
    for g in range(pf.num_row_groups):
        for r in pf.read_row_group(g, columns=["id", "audio"]).to_pylist():
            rows.append({"sid": int(r["id"]), "wav": data._decode(r["audio"])})
    return rows


@torch.inference_mode()
def _embed(engine, ys: list[np.ndarray]) -> dict[int, np.ndarray]:
    out = {L: [] for L in LAYERS}
    for y in ys:
        x = torch.from_numpy(np.ascontiguousarray(signal.normalize(y[: int(MAX_S * SR)]), dtype=np.float32))[None].to(engine.device)
        hs = engine.aligner(x, output_hidden_states=True).hidden_states
        for L in LAYERS:
            h = hs[L][0].float()
            out[L].append(torch.cat([h.mean(0), h.std(0)]).cpu().numpy())
    return {L: np.stack(v) for L, v in out.items()}


def _unit(*blocks: np.ndarray) -> list[np.ndarray]:
    mu = np.concatenate(blocks).mean(0)
    res = []
    for b in blocks:
        z = b - mu
        res.append(z / np.linalg.norm(z, axis=1, keepdims=True))
    return res


def _q(x: np.ndarray) -> dict:
    return {k: round(float(v), 4) for k, v in zip(("p50", "p90", "p99", "max"), np.percentile(x, [50, 90, 99, 100]))}


def run(engine, train_parquet: str, out: str, zeroth_per_speaker: int = 12) -> None:
    tr = _fleurs_rows(Path(train_parquet))
    dv = [{"sid": int(r["spk"][1:]), "wav": r["wav"]} for r in data.fleurs("validation")]
    te = [{"sid": int(r["spk"][1:]), "wav": r["wav"]} for r in data.fleurs("test")]
    zt = data.zeroth("test")
    ztr = data.ZerothTrain()
    seen, zsel = {}, []
    for i, it in enumerate(ztr.items):
        if seen.get(it["spk"], 0) < zeroth_per_speaker:
            seen[it["spk"]] = seen.get(it["spk"], 0) + 1
            zsel.append(i)
    devs = set(segments.dev_speakers([it["spk"] for it in ztr.items]))
    print(f"FLEURS train {len(tr)}, validation {len(dv)}, test {len(te)}; Zeroth test {len(zt)}, Zeroth train {len(zsel)} ({len(seen)} speakers)", flush=True)
    E = {
        "tr": _embed(engine, [r["wav"] for r in tr]),
        "dv": _embed(engine, [r["wav"] for r in dv]),
        "te": _embed(engine, [r["wav"] for r in te]),
        "zt": _embed(engine, [r["wav"] for r in zt]),
        "ztr": _embed(engine, [ztr.wav(i) for i in zsel]),
    }
    # 1. layer choice on Zeroth test (known speakers)
    spk = np.array([r["spk"] for r in zt])
    iu = np.triu_indices(len(zt), 1)
    same = (spk[:, None] == spk[None, :])[iu]
    layer_auc = {}
    for L in LAYERS:
        (z,) = _unit(E["zt"][L])
        s = (z @ z.T)[iu]
        layer_auc[L] = stats._auc(s[same], np.ones(same.sum()), s[~same], np.ones((~same).sum()))
    L = max(layer_auc, key=layer_auc.get)
    print("Zeroth test same-vs-other speaker AUC by layer:", {k: round(v, 4) for k, v in layer_auc.items()}, "→ layer", L, flush=True)
    tr_u, dv_u, te_u, zt_u, ztr_u = _unit(E["tr"][L], E["dv"][L], E["te"][L], E["zt"][L], E["ztr"][L])
    zs = (zt_u @ zt_u.T)[iu]
    # 2. FLEURS: best match among train recordings
    tr_sid = np.array([r["sid"] for r in tr])
    S_tt = tr_u @ tr_u.T
    S_tt[tr_sid[:, None] == tr_sid[None, :]] = -2.0  # same sentence = other readers by design; leave out
    tr_nn = S_tt.max(1)
    same_sentence = (tr_u @ tr_u.T)[np.triu_indices(len(tr), 1)][(tr_sid[:, None] == tr_sid[None, :])[np.triu_indices(len(tr), 1)]]
    te_nn = (te_u @ tr_u.T).max(1)
    dv_nn = (dv_u @ tr_u.T).max(1)
    T = float(np.percentile(te_nn, 99))
    rng = np.random.default_rng(stats.SEED)
    boot = [float((dv_nn[rng.integers(0, len(dv_nn), len(dv_nn))] > T).mean()) for _ in range(stats.REPS)]
    # 3. Zeroth (all train speakers incl. dev six, and test) vs FLEURS
    z_all = np.concatenate([ztr_u, zt_u])
    zspk = np.array([ztr.items[i]["spk"] for i in zsel] + [r["spk"] for r in zt])
    Sz = z_all @ z_all.T
    np.fill_diagonal(Sz, -2.0)
    z_self_same = np.array([Sz[i][zspk == zspk[i]].max() for i in range(len(zspk))])
    z_self_other = np.array([Sz[i][zspk != zspk[i]].max() for i in range(len(zspk))])
    tr_to_z = (tr_u @ z_all.T).max(1)
    te_to_z = (te_u @ z_all.T).max(1)
    dv_to_z = (dv_u @ z_all.T).max(1)
    dev_idx = np.isin(zspk, sorted(devs))
    tr_to_dev = (tr_u @ z_all[dev_idx].T).max(1)
    Tz = float(np.percentile(z_self_other, 99))
    res = {
        "layer": L, "layerAUC": {str(k): round(v, 4) for k, v in layer_auc.items()},
        "counts": {"fleursTrain": len(tr), "fleursValidation": len(dv), "fleursTest": len(te), "zerothTest": len(zt), "zerothTrainSampled": len(zsel), "zerothTrainSpeakers": len(seen)},
        "zerothTestPairs": {"same": _q(zs[same]), "other": _q(zs[~same])},
        "fleurs": {
            "trainBestOtherSentence": _q(tr_nn), "trainSameSentenceOtherReader": _q(same_sentence),
            "testBestInTrain_control": _q(te_nn), "validationBestInTrain": _q(dv_nn),
            "threshold_p99_control": round(T, 4),
            "shareAboveThreshold": {"test_control": round(float((te_nn > T).mean()), 4), "validation": round(float((dv_nn > T).mean()), 4),
                                    "validationCI": [round(float(np.percentile(boot, 2.5)), 4), round(float(np.percentile(boot, 97.5)), 4)],
                                    "trainBestOtherSentence": round(float((tr_nn > T).mean()), 4), "trainSameSentenceOtherReader": round(float((same_sentence > T).mean()), 4)},
        },
        "zeroth": {
            "zerothBestSameSpeaker": _q(z_self_same), "zerothBestOtherSpeaker": _q(z_self_other), "threshold_p99_otherSpeaker": round(Tz, 4),
            "fleursTrainBestInZeroth": _q(tr_to_z), "fleursTestBestInZeroth": _q(te_to_z), "fleursValidationBestInZeroth": _q(dv_to_z),
            "fleursTrainBestInDevSix": _q(tr_to_dev),
            "shareAboveThreshold": {"zerothSameSpeaker": round(float((z_self_same > Tz).mean()), 4), "fleursTrain": round(float((tr_to_z > Tz).mean()), 4),
                                    "fleursTest": round(float((te_to_z > Tz).mean()), 4), "fleursValidation": round(float((dv_to_z > Tz).mean()), 4),
                                    "fleursTrainVsDevSix": round(float((tr_to_dev > Tz).mean()), 4)},
        },
    }
    import json
    print(json.dumps(res, ensure_ascii=False, indent=1))
    stats._write(out, res)
