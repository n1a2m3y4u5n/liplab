"""'이렇게 들렸어요' 측정: 정렬기의 자유 해독(heard)이 얼마나 맞고 얼마나 걸리는가.

  python scripts/bench_heard.py --items D:/work/liplab-data/cache/items/zeroth-test.pkl --stride 2 --threads 4 --out var/bench_heard.json

- 자료: Zeroth-Korean test 조각(사람이 읽은 말, 10명, 모델이 학습에서 본 적 없는 화자; 캐시 pkl 은 저장소 밖) + 합성 음성(gate/tts, 기계 생성 음성).
- 정답: 받아쓴 글을 '소리 나는 대로'(표준 발음 규칙, 정렬기 라벨과 같은 규칙) 적은 것. heard 도 소리 나는 대로 적혀 나오므로 이 기준이 공정하다.
  맞춤법 글자와 견주는 값(철자 일치)도 따로 적는다(화면에 그대로 보였을 때 사용자가 느낄 차이).
- 조건: clean(앱 녹음처럼 앞 0.5초·뒤 0.6초 무음 + −55 dBFS 바닥잡음), 분홍 잡음 SNR 20·10 dB.
- 지연: score_wav(목표 문장 있음)·recognize_wav(없음) 각각 한 조각당 시간(모델 읽기 제외, CPU int8, 스레드 수는 --threads).
- 사람 목소리는 건청인 낭독이다. 청각장애 화자·휴대폰 마이크·대화체(자유 발화)는 재지 않았다.
"""
from __future__ import annotations

import argparse
import csv
import json
import pickle
import statistics as st
import sys
import time
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from liplab_scorer import jamo, model, scoring, service, signal  # noqa: E402

SR = 16000


def wav_bytes(y: np.ndarray) -> bytes:
    import io

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def app_like(y: np.ndarray, rng: np.random.Generator, noise_db: float = -55.0) -> np.ndarray:
    """앱 녹음처럼: 말소리를 −23 dBFS(활성 구간 RMS) 근처로 맞추고 앞 0.5초·뒤 0.6초 + 바닥 잡음."""
    rms = float(np.sqrt(np.mean(y.astype(np.float64) ** 2))) or 1e-6
    y = y * (10 ** (-23 / 20) / rms)
    y = np.clip(y, -0.98, 0.98)
    pad = lambda s: rng.standard_normal(int(s * SR)) * 10 ** (noise_db / 20)  # noqa: E731
    return np.concatenate([pad(0.5), y, pad(0.6)]).astype(np.float32) + (rng.standard_normal(len(y) + int(1.1 * SR)) * 10 ** (noise_db / 20)).astype(np.float32)


def pink(n: int, rng: np.random.Generator) -> np.ndarray:
    f = np.fft.rfft(rng.standard_normal(n))
    f /= np.sqrt(np.maximum(np.arange(len(f)), 1))
    x = np.fft.irfft(f, n)
    return (x / (np.std(x) or 1)).astype(np.float32)


def add_noise(y: np.ndarray, snr_db: float, speech: slice, rng: np.random.Generator) -> np.ndarray:
    sp = y[speech]
    p = float(np.sqrt(np.mean(sp.astype(np.float64) ** 2))) or 1e-6
    return (y + pink(len(y), rng) * p * 10 ** (-snr_db / 20)).astype(np.float32)


def pronounced(text: str) -> str:
    return "".join(
        "".join(__import__("liplab_scorer.heard", fromlist=["compose"]).compose(o, n, c) for o, n, c in jamo.pronounced_syllables(w))
        for w in text.split()
    )


def lev(a: list, b: list) -> int:
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, y in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y))
        prev = cur
    return prev[-1]


def jamos(s: str) -> list[str]:
    out: list[str] = []
    for ch in s:
        if "가" <= ch <= "힣":
            o, n, c = jamo.decompose(ch)
            out += [f"o{o}", f"n{n}"] + ([f"c{c}"] if c else [])
    return out


def spelled(text: str) -> str:
    return "".join(ch for ch in text if "가" <= ch <= "힣")


def summarize(rows: list[dict]) -> dict:
    if not rows:
        return {"n": 0}
    ser = [r["ser"] for r in rows]
    jer = [r["jer"] for r in rows]
    n = len(rows)
    by_len: dict[str, list[float]] = {}
    for r in rows:
        k = "4-6" if r["syl"] <= 6 else "7-9" if r["syl"] <= 9 else "10+"
        by_len.setdefault(k, []).append(r["ser"])
    return {
        "n": n,
        "heardEmpty": round(sum(r["empty"] for r in rows) / n, 4),
        "serMean": round(sum(ser) / n, 4), "serMedian": round(st.median(ser), 4),
        "jerMean": round(sum(jer) / n, 4),
        "exact": round(sum(s == 0 for s in ser) / n, 4),
        "serLe15": round(sum(s <= 0.15 for s in ser) / n, 4),
        "serLe30": round(sum(s <= 0.30 for s in ser) / n, 4),
        "serGt50": round(sum(s > 0.5 for s in ser) / n, 4),
        "spellingExact": round(sum(r["spell_exact"] for r in rows) / n, 4),
        "spellingCerMean": round(sum(r["spell_cer"] for r in rows) / n, 4),
        "bySyllables": {k: {"n": len(v), "serMean": round(sum(v) / len(v), 4)} for k, v in sorted(by_len.items())},
        "abstainRate": round(sum(r["status"] != "scored" for r in rows) / n, 4),
        "mismatchAbstain": round(sum(r.get("abstain") == "mismatch" for r in rows) / n, 4),
        "confidenceMean": round(st.mean([r["conf"] for r in rows if r["conf"] is not None] or [0]), 3),
        "confidenceWhenExact": round(st.mean([r["conf"] for r in rows if r["conf"] is not None and r["ser"] == 0] or [0]), 3),
        "confidenceWhenGt50": round(st.mean([r["conf"] for r in rows if r["conf"] is not None and r["ser"] > 0.5] or [0]), 3),
    }


def judge(res: dict, text: str, syl: int) -> dict:
    h = (res.get("heard") or {}).get("text", "")
    hs = h.replace(" ", "")
    ref = pronounced(text)
    ser = lev(list(hs), list(ref)) / max(1, len(ref))
    jer = lev(jamos(hs), jamos(ref)) / max(1, len(jamos(ref)))
    sp = spelled(text)
    return {"ser": ser, "jer": jer, "empty": not hs, "syl": syl, "status": res["status"], "abstain": res.get("abstain"),
            "spell_exact": hs == sp, "spell_cer": lev(list(hs), list(sp)) / max(1, len(sp)),
            "conf": (res.get("heard") or {}).get("confidence"), "heard": h, "ref": ref}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--items", default="D:/work/liplab-data/cache/items/zeroth-test.pkl")
    ap.add_argument("--tts-dir", default="D:/work/liplab-next/apps/scorer/var/gate/tts")
    ap.add_argument("--model-dir", default=r"D:\work\models\dgop_ours")
    ap.add_argument("--stride", type=int, default=2)
    ap.add_argument("--noise-stride", type=int, default=6)
    ap.add_argument("--latency-n", type=int, default=60)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--out", default="var/bench_heard.json")
    a = ap.parse_args()
    rng = np.random.default_rng(20261214)
    md = Path(a.model_dir)
    t0 = time.perf_counter()
    eng = model.Engine(md / "aligner", md / "scorer", threads=a.threads)
    print(f"models loaded {time.perf_counter() - t0:.1f}s threads={a.threads}", flush=True)
    items = pickle.load(open(a.items, "rb"))
    for i in range(3):  # warm
        y = app_like(items[i]["words"], rng)
        service.score_wav(eng, wav_bytes(y), items[i]["text"])
    out: dict = {"threads": a.threads, "items": a.items.split("/")[-1], "stride": a.stride, "conditions": {}, "samples": {}}

    def run(label: str, sel: list[dict], make) -> None:
        rows = []
        for k, it in enumerate(sel):
            y = make(it)
            res = service.score_wav(eng, wav_bytes(y), it["text"])
            rows.append(judge(res, it["text"], it["syl"]))
            if (k + 1) % 50 == 0:
                print(f"  {label} {k + 1}/{len(sel)}", flush=True)
        out["conditions"][label] = summarize(rows)
        out["samples"][label] = sorted(rows, key=lambda r: -r["ser"])[:6] + rows[:4]
        print(label, json.dumps(out["conditions"][label], ensure_ascii=False), flush=True)

    sel = items[:: a.stride]
    run("zeroth-clean", sel, lambda it: app_like(it["words"], rng))
    nsel = items[1 :: a.noise_stride]
    for snr in (20, 10):
        def noisy(it, snr=snr):
            y = app_like(it["words"], rng)
            return add_noise(y, snr, slice(int(0.5 * SR), len(y) - int(0.6 * SR)), rng)
        run(f"zeroth-pink{snr}dB", nsel, noisy)

    # 합성 음성(기계 생성 음성): 읽은 글이 목표와 같은 것만
    tts = []
    for r in csv.DictReader(open(Path(a.tts_dir) / "manifest.csv", encoding="utf-8")):
        if r["read_text_matches"] == "true":
            with wave.open(str(Path(a.tts_dir) / "audio" / r["file"]), "rb") as w:
                y = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768
            tts.append({"words": y, "text": r["target_text"].rstrip(".?!"), "syl": len(spelled(r["target_text"])), "cond": r["condition"]})
    run("tts-heami", tts, lambda it: it["words"])

    # 지연: 같은 조각을 목표 있이(score_wav)·없이(recognize_wav). 앞뒤 무음을 붙인 앱 녹음 모양.
    lat = {"score": [], "recognize": [], "infer_score": [], "infer_recognize": [], "dur": []}
    same = 0
    for it in items[:: max(1, len(items) // a.latency_n)][: a.latency_n]:
        data = wav_bytes(app_like(it["words"], rng))
        t = time.perf_counter(); r1 = service.score_wav(eng, data, it["text"]); lat["score"].append((time.perf_counter() - t) * 1000)
        t = time.perf_counter(); r2 = service.recognize_wav(eng, data); lat["recognize"].append((time.perf_counter() - t) * 1000)
        lat["infer_score"].append(r1["timing"]["inferMs"] or 0); lat["infer_recognize"].append(r2["timing"]["inferMs"] or 0)
        lat["dur"].append(len(data) / 32000)
        same += (r1.get("heard") or {}).get("text") == (r2.get("heard") or {}).get("text")
    pct = lambda v, q: round(sorted(v)[min(len(v) - 1, int(q * len(v)))], 0)  # noqa: E731
    out["latencyMs"] = {k: {"p50": pct(v, 0.5), "p95": pct(v, 0.95)} for k, v in lat.items() if k != "dur"}
    out["latencyMs"]["n"] = len(lat["dur"])
    out["latencyMs"]["audioSecondsMedian"] = round(st.median(lat["dur"]), 2)
    out["latencyMs"]["recognizeEqualsScoreHeard"] = f"{same}/{len(lat['dur'])}"
    print("latency", json.dumps(out["latencyMs"]), flush=True)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("saved", a.out)


if __name__ == "__main__":
    main()
