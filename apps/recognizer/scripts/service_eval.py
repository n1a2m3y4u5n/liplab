"""SPKREC2: 서비스 코드(recognize_wav + FasterWhisperEngine) 그대로로 '짧은 대답 + 헷갈리는 후보 묶음'을 재고, GPU 에서 지연을 잰다(desk 에서 돌림).

  python service_eval.py --src C:\\liplab-server\\asr\\recognizer\\src --data C:\\liplab-server\\asr\\data --out out\\short_service.json [--zeroth 150] [--load http://127.0.0.1:8200]

짧은 대답 자료: Windows 한국어 합성 음성(Heami, 기계 생성 음성) 35문장 × 말속도 3(−2·0·+2), 앞 0.5초·뒤 0.6초 무음 + 바닥 잡음.
후보 묶음(정답이 든 묶음 'in', 정답을 뺀 같은 묶음 'rest', 다른 묶음 'other')마다 판정을 낸다. --load 를 주면 판정하는 동안
옆에서 TTS 서버(Ming, 포트 8200)가 계속 합성하게 해 GPU 를 같이 쓸 때의 지연을 잰다.
"""
from __future__ import annotations

import argparse
import json
import statistics as st
import sys
import threading
import time
import urllib.request
import wave
from pathlib import Path

GROUPS = [
    ["네", "아니요"], ["좋아요", "싫어요"], ["있어요", "없어요"], ["머리가 아파요", "배가 아파요", "다리가 아파요"],
    ["약 주세요", "물 주세요"], ["카드로 할게요", "현금이에요"], ["안녕하세요", "감사합니다", "죄송합니다"],
    ["맞아요", "괜찮아요", "알겠어요"], ["내일 올게요", "오늘은 안 돼요"], ["두 개 주세요", "여기요", "잠깐만요"],
    ["병원에 가요", "예약했어요"], ["이름은 영수예요", "얼마예요", "화장실이 어디예요"],
    ["천천히 말해 주세요", "다시 말해 주세요", "도와주세요"], ["조금요", "많이 아파요", "잘 모르겠어요"],
]


def pct(v: list[float], q: float) -> int:
    return int(sorted(v)[min(len(v) - 1, int(q * len(v)))]) if v else -1


def read_wav(p: Path) -> bytes:
    return p.read_bytes()


def tts_load(url: str, stop: threading.Event, counter: list[int]) -> None:
    """옆에서 계속 합성을 시킨다(요청 모양은 ming_server.py 의 SynthesizeRequest: text)."""
    while not stop.is_set():
        try:
            req = urllib.request.Request(url.rstrip("/") + "/synthesize", data=json.dumps({"text": "안녕하세요. 오늘 병원에 예약을 하고 왔어요."}).encode("utf-8"),
                                         headers={"Content-Type": "application/json"})
            urllib.request.urlopen(req, timeout=60).read()
            counter[0] += 1
        except Exception:  # noqa: BLE001
            counter[1] += 1
            time.sleep(1)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", default="large-v3-turbo")
    ap.add_argument("--models-dir", default=r"C:\liplab-server\asr\models")
    ap.add_argument("--zeroth", type=int, default=0, help="Zeroth 조각 몇 개로도 지연을 잰다(문장 길이가 다른 쪽)")
    ap.add_argument("--load", default="", help="TTS 서버 주소(있으면 판정 중 같이 합성)")
    a = ap.parse_args()
    sys.path.insert(0, a.src)
    from liplab_recognizer import match, service
    from liplab_recognizer.engine import FasterWhisperEngine
    from liplab_recognizer.__main__ import vram_mb

    base_vram = vram_mb()
    eng = FasterWhisperEngine(a.model, "int8_float16", a.models_dir)
    from liplab_recognizer.__main__ import warm_up

    warm_up(eng)
    man = json.loads((Path(a.data) / "short_manifest.json").read_text(encoding="utf-8"))
    group_of = {t: g for g in GROUPS for t in g}
    stop = threading.Event()
    counter = [0, 0]
    if a.load:
        threading.Thread(target=tts_load, args=(a.load, stop, counter), daemon=True).start()
        time.sleep(3)
    peak = [vram_mb()]

    def poll() -> None:
        while not stop.is_set():
            peak[0] = max(peak[0], vram_mb())
            time.sleep(0.5)

    threading.Thread(target=poll, daemon=True).start()

    rows = []
    for k, m in enumerate(man):
        data = read_wav(Path(a.data) / "short" / m["file"])
        grp = group_of[m["text"]]
        rest = [t for t in grp if t != m["text"]]
        other = GROUPS[(GROUPS.index(grp) + 3) % len(GROUPS)]
        sets = {"in": grp, "rest": rest, "other": other}
        rec = {"text": m["text"], "rate": m["rate"], "syl": len(match.norm(m["text"]))}
        for name, cands in sets.items():
            if not cands:
                continue
            t = time.perf_counter()
            r = service.recognize_wav(eng, data, cands)
            ms = int((time.perf_counter() - t) * 1000)
            rec[name] = {"status": r["status"], "abstain": r.get("abstain"), "heard": (r.get("heard") or {}).get("text"),
                         "verdict": (r.get("expected") or {}).get("verdict"), "best": (r.get("expected") or {}).get("best"),
                         "bestText": cands[r["expected"]["best"]] if r.get("expected") and r["expected"]["best"] is not None else None,
                         "ms": ms, "passes": r["timing"]["passes"]}
        rows.append(rec)
    # 비교용: 후보 없이(자유 받아쓰기)도 한 번
    free_ok = free_n = 0
    for k, m in enumerate(man):
        r = service.recognize_wav(eng, read_wav(Path(a.data) / "short" / m["file"]), None)
        if r["status"] == "heard":
            free_n += 1
            free_ok += match.norm(r["heard"]["text"]) == match.norm(m["text"])
    # 긴 쪽 지연(Zeroth 조각)
    zl = []
    if a.zeroth:
        zm = json.loads((Path(a.data) / "zeroth_manifest.json").read_text(encoding="utf-8"))
        for i, m in enumerate(zm[:: max(1, len(zm) // a.zeroth)][: a.zeroth]):
            d = read_wav(Path(a.data) / "zeroth" / m["file"])
            t = time.perf_counter()
            service.recognize_wav(eng, d, [m["text"], zm[(i * 7 + 3) % len(zm)]["text"]])
            zl.append((time.perf_counter() - t) * 1000)
    stop.set()

    def tally(name: str) -> dict:
        sel = [r[name] | {"truth": r["text"], "syl": r["syl"]} for r in rows if name in r]
        n = len(sel)
        c = {v: sum(1 for s in sel if s["verdict"] == v) for v in ("match", "unsure", "differ")}
        out = {"n": n, "match": c["match"] / n, "unsure": c["unsure"] / n, "differ": c["differ"] / n,
               "abstain": sum(1 for s in sel if s["status"] != "heard") / n}
        if name == "in":
            out["matchedRightOne"] = sum(1 for s in sel if s["verdict"] == "match" and s["bestText"] == s["truth"]) / n
            out["matchedWrongOne"] = sum(1 for s in sel if s["verdict"] == "match" and s["bestText"] != s["truth"]) / n
        return out

    allms = [r[k]["ms"] for r in rows for k in ("in", "rest", "other") if k in r]
    summary = {
        "model": a.model, "n": len(rows), "load": bool(a.load), "ttsRequestsDuring": counter[0], "ttsErrors": counter[1],
        "vramBaseMb": base_vram, "vramPeakMb": peak[0],
        "in": tally("in"), "rest": tally("rest"), "other": tally("other"),
        "freeReadingExactSpelling": round(free_ok / max(1, free_n), 4),
        "latencyMs": {"p50": pct(allms, 0.5), "p95": pct(allms, 0.95), "max": max(allms), "n": len(allms), "mean": round(st.mean(allms))},
        "zerothLatencyMs": {"p50": pct(zl, 0.5), "p95": pct(zl, 0.95), "n": len(zl)} if zl else None,
        "wrongRows": [r for r in rows if (r["in"]["verdict"] != "match" or r["in"]["bestText"] != r["text"])][:25],
        "falseAcceptRows": [r for r in rows if any(k in r and r[k]["verdict"] == "match" for k in ("rest", "other"))][:25],
    }
    Path(a.out).write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k not in ("wrongRows", "falseAcceptRows")}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
