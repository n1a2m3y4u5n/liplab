"""Latency, abstention and trim checks on recordings (in-process, no HTTP).

    .venv/Scripts/python scripts/bench.py --recordings var/recordings --sentences var/sentences.txt [--threads 4 8 16]

Recordings are files named ``<anything>_<sentenceId>_<anything>.wav`` (16 kHz mono 16-bit); the sentence list is
``id<TAB>text`` per line. scripts/make_tts.ps1 makes SYNTHETIC (TTS) ones — label results as TTS, not human speech.
Each recording is turned into an app-like take (0.5 s lead, 0.6 s tail, −55 dBFS noise floor) and probes:
noisy (15 dB, 5 dB SNR), every other sentence, silence, noise only, too long. Writes var/bench.json.
"""
from __future__ import annotations

import argparse
import io
import json
import os
import statistics
import sys
import time
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from liplab_scorer import signal  # noqa: E402
from liplab_scorer.__main__ import rss_mb  # noqa: E402
from liplab_scorer.service import score_wav  # noqa: E402

SR = 16000
RNG = np.random.default_rng(7)


def to_wav(y: np.ndarray) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def noise(n: int, dbfs: float) -> np.ndarray:
    return (RNG.standard_normal(n) * 10 ** (dbfs / 20)).astype(np.float32)


def app_take(speech: np.ndarray, lead: float = 0.5, tail: float = 0.6, floor_db: float = -55.0) -> np.ndarray:
    y = np.concatenate([np.zeros(int(lead * SR), np.float32), speech, np.zeros(int(tail * SR), np.float32)])
    return y + noise(len(y), floor_db)


def at_snr(take: np.ndarray, speech: np.ndarray, snr_db: float) -> np.ndarray:
    active = speech[np.abs(speech) > 1e-3]
    p = float(np.mean(active**2)) if len(active) else 1e-6
    return take + noise(len(take), 10 * np.log10(p) - snr_db)


def pct(xs: list[float], q: float) -> float:
    xs = sorted(xs)
    return round(xs[min(len(xs) - 1, int(q * len(xs)))], 1) if xs else float("nan")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--recordings", default="var/recordings")
    ap.add_argument("--sentences", default="var/sentences.txt")
    ap.add_argument("--model-dir", default=r"D:\work\models\dgop_ours")
    ap.add_argument("--threads", type=int, nargs="+", default=[os.cpu_count() or 8])
    ap.add_argument("--out", default="var/bench.json")
    a = ap.parse_args()
    sents = dict(line.split("\t", 1) for line in Path(a.sentences).read_text(encoding="utf-8").splitlines() if line.strip())
    recs = []
    for f in sorted(Path(a.recordings).glob("*.wav")):
        sid = f.stem.split("_")[1]
        if sid in sents:
            recs.append((f.name, sid, signal.decode_wav(f.read_bytes())))
    ids = sorted({sid for _, sid, _ in recs})

    rss0 = rss_mb()
    t0 = time.perf_counter()
    import torch

    from liplab_scorer.model import Engine

    import_s = time.perf_counter() - t0
    engine = Engine(Path(a.model_dir) / "aligner", Path(a.model_dir) / "scorer", threads=a.threads[0])
    engine.log_probs(np.zeros(SR, np.float32))
    report: dict = {"recordings": "SYNTHETIC TTS (Windows Microsoft Heami ko-KR), not human speech",
                    "n_recordings": len(recs), "importSeconds": round(import_s, 2), "load": vars(engine.info),
                    "rssMbBefore": rss0, "rssMbLoaded": rss_mb(), "cpuThreadsAvailable": torch.get_num_threads()}

    # 1) latency per thread setting (app-like takes, correct sentence)
    lat: dict = {}
    clean_results = []
    for th in a.threads:
        torch.set_num_threads(th)
        ms, infer = [], []
        for name, sid, y in recs:
            take = app_take(y)
            t = time.perf_counter()
            r = score_wav(engine, to_wav(take), sents[sid])
            ms.append((time.perf_counter() - t) * 1000)
            infer.append(r["timing"]["inferMs"] or 0)
            if th == a.threads[0]:
                clean_results.append((name, sid, len(take) / SR, r))
        lat[th] = {"p50": pct(ms, 0.5), "p95": pct(ms, 0.95), "max": round(max(ms), 1), "inferP50": pct(infer, 0.5),
                   "inferP95": pct(infer, 0.95)}
    torch.set_num_threads(a.threads[0])
    report["latencyMsByThreads"] = lat
    report["rssMbAfter"] = rss_mb()
    report["takeSeconds"] = {"min": round(min(d for _, _, d, _ in clean_results), 2),
                             "max": round(max(d for _, _, d, _ in clean_results), 2)}

    def summary(rows):
        out: dict = {"n": len(rows), "scored": 0, "bands": {}, "abstain": {}}
        raws = []
        for r in rows:
            if r["status"] == "scored":
                out["scored"] += 1
                out["bands"][r["band"]] = out["bands"].get(r["band"], 0) + 1
                raws.append(r["therapist"]["display"])
            else:
                out["abstain"][r["abstain"]] = out["abstain"].get(r["abstain"], 0) + 1
        if raws:
            out["display"] = {"min": min(raws), "median": statistics.median(raws), "max": max(raws)}
        return out

    report["clean"] = summary([r for *_, r in clean_results])
    report["clean_mismatch"] = sorted(r["quality"].get("mismatch", 0) for *_, r in clean_results)
    report["clean_detail"] = [{"file": n, "status": r["status"], "band": r.get("band"), "abstain": r.get("abstain"),
                               "display": (r.get("therapist") or {}).get("display"), "raw": (r.get("therapist") or {}).get("raw"),
                               "mismatch": r["quality"].get("mismatch"), "snrDb": r["quality"].get("snrDb")}
                              for n, _, _, r in clean_results]

    # 2) probes
    probes: dict = {k: [] for k in ("snr15", "snr5", "wrong_sentence", "silence", "noise_only", "too_long")}
    wrong_mm = []
    for i, (_, sid, y) in enumerate(recs):
        take = app_take(y)
        probes["snr15"].append(score_wav(engine, to_wav(at_snr(take, y, 15)), sents[sid]))
        probes["snr5"].append(score_wav(engine, to_wav(at_snr(take, y, 5)), sents[sid]))
    # every recording at the normal rate against every other sentence (all ordered pairs)
    pair_high = []
    for name, sid, y in recs:
        if not name.endswith("_r0.wav"):
            continue
        take = to_wav(app_take(y))
        for other in ids:
            if other == sid:
                continue
            r = score_wav(engine, take, sents[other])
            probes["wrong_sentence"].append(r)
            wrong_mm.append(r["quality"].get("mismatch"))
            if r.get("band") == "high":
                pair_high.append([sid, other, r["therapist"]["display"], r["quality"]["mismatch"]])
    report["wrong_sentence_high"] = pair_high
    for _ in range(5):
        probes["silence"].append(score_wav(engine, to_wav(noise(2 * SR, -70)), sents[ids[0]]))
        probes["noise_only"].append(score_wav(engine, to_wav(noise(2 * SR, -25)), sents[ids[0]]))
    # ≤ 10 s utterances: several readings back to back, scored against the joined sentences (latency target size)
    long_ms, long_infer, long_len, long_status = [], [], [], []
    for start in range(0, len(recs) - 4, 3):
        parts, texts, total = [], [], 0.0
        for _, sid, y in recs[start:]:
            if total + len(y) / SR > 10.0:
                break
            parts.append(y)
            texts.append(sents[sid])
            total += len(y) / SR
        take = app_take(np.concatenate(parts), lead=0.4, tail=0.4)
        t = time.perf_counter()
        r = score_wav(engine, to_wav(take), " ".join(texts))
        long_ms.append((time.perf_counter() - t) * 1000)
        long_infer.append(r["timing"]["inferMs"] or 0)
        long_len.append(round(len(take) / SR, 2))
        long_status.append(r.get("band") or r.get("abstain"))
    report["long"] = {"n": len(long_ms), "takeSeconds": [min(long_len), max(long_len)], "p50": pct(long_ms, 0.5),
                      "p95": pct(long_ms, 0.95), "max": round(max(long_ms), 1), "inferP95": pct(long_infer, 0.95),
                      "outcomes": long_status}
    long_y = np.concatenate([y for _, _, y in recs[:12]])[: 13 * SR]
    probes["too_long"].append(score_wav(engine, to_wav(app_take(long_y)), sents[ids[0]]))
    report["probes"] = {k: summary(v) for k, v in probes.items()}
    report["wrong_sentence_mismatch"] = sorted(m for m in wrong_mm if m is not None)
    report["probe_examples"] = {k: v[0] for k, v in probes.items() if v}

    # 3) lead-trim effect on the score (validated pipeline trimmed the tail only)
    diffs, ms_tail_only, ms_both = [], [], []
    for _, sid, y in recs:
        take = app_take(y, lead=1.0)
        t = time.perf_counter()
        r1 = score_wav(engine, to_wav(take), sents[sid], lead_trim=True)
        ms_both.append((time.perf_counter() - t) * 1000)
        t = time.perf_counter()
        r0 = score_wav(engine, to_wav(take), sents[sid], lead_trim=False)
        ms_tail_only.append((time.perf_counter() - t) * 1000)
        if r0["status"] == r1["status"] == "scored":
            diffs.append(r1["therapist"]["display"] - r0["therapist"]["display"])
    report["leadTrim"] = {"n": len(diffs), "displayDiffMedian": round(statistics.median(diffs), 2) if diffs else None,
                          "displayDiffMaxAbs": round(max(abs(d) for d in diffs), 2) if diffs else None,
                          "msP50TailOnly": pct(ms_tail_only, 0.5), "msP50LeadAndTail": pct(ms_both, 0.5)}
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    brief = {k: v for k, v in report.items() if k not in ("clean_detail", "probe_examples")}
    print(json.dumps(brief, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
