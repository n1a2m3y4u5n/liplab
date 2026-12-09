"""Measurement runs over the dev library. Per-clip rows go to the cache outside the repo (they name clips and hold
per-clip numbers); only the summaries in ``out/`` are committed.

  dev     every manifest clip, untouched                                   → rows/dev.jsonl
  faults  a stratified sample, each clip untouched + every fault in faults.ALL → rows/faults.jsonl
  concat  two clips joined with a known boundary (syllable timing ground truth) → rows/concat.jsonl
"""
from __future__ import annotations

import json
import random
import time
from pathlib import Path

import numpy as np

from liplab_scorer import signal as S

from . import align, audio, faults, library, measure, text as T

ROWS = audio.CACHE / "rows"
SEED = 20261209
SR = 16000


def _clean(r: dict) -> dict:
    return {k: (float(v) if isinstance(v, np.floating) else v) for k, v in r.items() if not k.startswith("_")}


def _writer(name: str):
    audio._guard(ROWS)
    ROWS.mkdir(parents=True, exist_ok=True)
    return (ROWS / f"{name}.jsonl").open("w", encoding="utf-8")


def rows(name: str) -> list[dict]:
    p = ROWS / f"{name}.jsonl"
    return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]


def run_dev(models, limit: int = 0) -> int:
    cs = library.clips()
    if limit:
        cs = cs[:: max(1, len(cs) // limit)][:limit]
    t0 = time.time()
    with _writer("dev") as f:
        for i, c in enumerate(cs):
            r = measure.measure(audio.load_cached(c.path), c.text, models)
            f.write(json.dumps({"id": c.id, "voice": c.voice, "text": c.text, "bucket": c.bucket, "half": c.half,
                                "oldSyl": c.old_syl, **_clean(r)}, ensure_ascii=False) + "\n")
            if i % 500 == 0:
                print(f"dev {i}/{len(cs)} {time.time() - t0:.0f}s", flush=True)
    return len(cs)


def sample(cs: list[library.Clip], per_stratum: int, seed: int = SEED) -> list[library.Clip]:
    rng = random.Random(seed)
    strata: dict[tuple, list] = {}
    for c in cs:
        if T.target(c.text):
            strata.setdefault((c.voice, c.bucket), []).append(c)
    out = []
    for k in sorted(strata):
        xs = strata[k]
        out += rng.sample(xs, min(per_stratum, len(xs)))
    return out


def run_faults(models, per_stratum: int = 30) -> int:
    cs = library.clips()
    pick = sample(cs, per_stratum)
    pool = faults.word_pool([c.text for c in cs])
    rng = random.Random(SEED)
    nrng = np.random.default_rng(SEED)
    t0 = time.time()
    n = 0
    with _writer("faults") as f:
        for i, c in enumerate(pick):
            y = audio.load_cached(c.path)
            tgt = T.target(c.text)
            base = {"id": c.id, "voice": c.voice, "text": c.text, "bucket": c.bucket, "half": c.half}
            ac = measure.acoustic(y, models)
            f.write(json.dumps({**base, "fault": "none", **_clean({**ac.stats, **measure.readback(ac, tgt)})},
                               ensure_ascii=False) + "\n")
            for kind in faults.TEXT:
                new = faults.text_fault(kind, c.text, rng, pool)
                if new is None:
                    continue
                r = measure.readback(ac, T.target(new))
                f.write(json.dumps({**base, "fault": kind, "faultText": new, **_clean({**ac.stats, **r})},
                                   ensure_ascii=False) + "\n")
            others = [audio.load_cached(o.path) for o in rng.sample([o for o in cs if o.text != c.text], 4)]
            for kind in faults.SIGNAL:
                yf = faults.apply_signal(kind, y, nrng, others)
                r = measure.measure(yf, c.text, models)
                f.write(json.dumps({**base, "fault": kind, **_clean(r)}, ensure_ascii=False) + "\n")
            n += 1
            if i % 50 == 0:
                print(f"faults {i}/{len(pick)} {time.time() - t0:.0f}s", flush=True)
    return n


def _join(a: np.ndarray, b: np.ndarray, gap_ms: int) -> tuple[np.ndarray, int, int] | None:
    """A up to its speech end + gap/2, then B from its speech start − gap/2. → (wave, A's speech end, B's speech
    start) in samples of the joined wave."""
    ba, bb = faults.speech_bounds(a), faults.speech_bounds(b)
    if not ba or not bb:
        return None
    h = int(gap_ms / 2 * SR / 1000)
    pa = a[: min(len(a), ba[1] + h)]
    pb = b[max(0, bb[0] - h):]
    return np.concatenate([pa, pb]).astype(np.float32), ba[1], len(pa) + (bb[0] - max(0, bb[0] - h))


def run_concat(models, n_pairs: int = 300) -> int:
    """Pairs (same voice) of word/sentence clips joined tight (40 ms between the two speech edges) or with a pause
    (300 ms); chains of three one-syllable clips joined tight. The boundary is known: B's speech start."""
    cs = [c for c in library.clips() if T.target(c.text)]
    rng = random.Random(SEED + 1)
    by_voice: dict[str, dict[str, list]] = {}
    for c in cs:
        by_voice.setdefault(c.voice, {}).setdefault("1" if c.bucket == "1" else "multi", []).append(c)
    jobs = []
    voices = sorted(by_voice)
    for i in range(n_pairs):
        v = voices[i % len(voices)]
        a, b = rng.sample(by_voice[v]["multi"], 2)
        jobs.append(("tight" if i % 2 == 0 else "pause", [a, b]))
    for i in range(n_pairs // 2):
        v = voices[i % len(voices)]
        jobs.append(("chain", rng.sample(by_voice[v]["1"], 3)))
    t0 = time.time()
    with _writer("concat") as f:
        for j, (kind, parts) in enumerate(jobs):
            gap = 300 if kind == "pause" else 40
            y = audio.load_cached(parts[0].path)
            truths = []  # (index of the first syllable after the join, B start ms, A end ms)
            n_syl = T.syllable_count(parts[0].text)
            ok = True
            for p in parts[1:]:
                got = _join(y, audio.load_cached(p.path), gap)
                if got is None:
                    ok = False
                    break
                y, a_end, b_start = got
                truths.append((n_syl, b_start / SR * 1000, a_end / SR * 1000))
                n_syl += T.syllable_count(p.text)
            if not ok:
                continue
            text = " ".join(p.text for p in parts)
            tgt = T.target(text)
            if tgt is None:
                continue
            ac = measure.acoustic(y, models)
            r = measure.readback(ac, tgt, keep_spans=True)
            if not r.get("syl"):
                f.write(json.dumps({"kind": kind, "voice": parts[0].voice, "text": text, "ok": False}, ensure_ascii=False) + "\n")
                continue
            # the old app's mapping, for comparison: ms per frame = trimmed duration / frames (≈ 20.3 ms, not 20)
            trimmed, _ = S.trim(y, lead_s=S.LEAD_MARGIN_S)
            ratio_ms = len(trimmed) / SR * 1000 / ac.a_lp.shape[0]
            old = align.syllable_times(r["_spans"], tgt.groups, ac.offset_ms, ac.stats["durMs"], frame_ms=ratio_ms)
            for k, b_ms, a_ms in truths:
                f.write(json.dumps({
                    "kind": kind, "voice": parts[0].voice, "text": text, "ok": True, "half": library.half(text),
                    "k": k, "nSyl": len(tgt.groups), "truthStart": round(b_ms, 1), "truthEnd": round(a_ms, 1),
                    "predStart": r["syl"][k][0], "predPrevStart": r["syl"][k - 1][0],
                    "oldMapStart": old[k][0] if old else None,
                    "firstStart": r["syl"][0][0], "leadMs": ac.stats.get("leadMs"),
                    "lastEnd": r["syl"][-1][1], "speechEndMs": ac.stats.get("speechEndMs"),
                }, ensure_ascii=False) + "\n")
            if j % 50 == 0:
                print(f"concat {j}/{len(jobs)} {time.time() - t0:.0f}s", flush=True)
    return len(jobs)
