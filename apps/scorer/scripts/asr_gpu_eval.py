"""SPKREC2: faster-whisper 로 '기대 문장 맞음 판정'을 재는 GPU 평가(desk 에서 돌린다). 원자료(JSONL)만 만들고 분석은 asr_gpu_analyze.py.

  python asr_gpu_eval.py --model large-v3-turbo --compute int8_float16 --data C:\\liplab-server\\asr\\data --out C:\\liplab-server\\asr\\out\\turbo.jsonl

조각마다 같은 소리를 여러 방식으로 받아쓴다:
  free        : 기대 문장 없이
  ip_true     : initial_prompt = 정답 문장            (맞게 말한 경우에 기대 문장을 알려 줌)
  ip_other    : initial_prompt = 다른 문장            (기대 문장이 틀렸을 때 문장 쪽으로 끌려가는지)
  ip_pair     : initial_prompt = 한 소리만 다른 문장
  ip_word     : initial_prompt = 마지막 낱말만 다른 문장
  hw_*        : 같은 문장을 hotwords 로
시간은 조각 하나당 transcribe 호출 시간(ms). 모델 읽기·VRAM 은 별도 기록.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import site
import subprocess
import sys
import threading
import time
import wave
from pathlib import Path

import numpy as np


def add_cuda_dlls() -> None:
    """pip 로 받은 nvidia-cublas/cudnn DLL 폴더를 찾아 등록(Windows)."""
    for base in site.getsitepackages():
        nv = Path(base) / "nvidia"
        if nv.is_dir():
            for d in nv.glob("*/bin"):
                os.add_dll_directory(str(d))
                os.environ["PATH"] = str(d) + os.pathsep + os.environ.get("PATH", "")


def vram_mb() -> int:
    try:
        out = subprocess.check_output(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"], text=True)
        return int(out.strip().splitlines()[0])
    except Exception:  # noqa: BLE001
        return -1


ONSET_PAIR = {"ㄱ": "ㅋ", "ㅋ": "ㄱ", "ㄷ": "ㅌ", "ㅌ": "ㄷ", "ㅂ": "ㅍ", "ㅍ": "ㅂ", "ㅈ": "ㅊ", "ㅊ": "ㅈ", "ㅅ": "ㅆ", "ㅆ": "ㅅ", "ㄴ": "ㄹ", "ㄹ": "ㄴ", "ㅁ": "ㅂ"}
VOWEL_PAIR = {"ㅏ": "ㅓ", "ㅓ": "ㅏ", "ㅗ": "ㅜ", "ㅜ": "ㅗ", "ㅣ": "ㅡ", "ㅡ": "ㅣ", "ㅐ": "ㅔ", "ㅔ": "ㅐ"}
INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
MEDIALS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"


def minimal_pair(text: str, rng: random.Random) -> str:
    """한 음절의 첫소리(예사↔거센 등)나 모음을 가까운 소리로 바꾼다. 바꿀 수 없으면 원문."""
    idx = [i for i, c in enumerate(text) if "가" <= c <= "힣"]
    rng.shuffle(idx)
    for i in idx:
        code = ord(text[i]) - 0xAC00
        ini, med, fin = code // 588, (code % 588) // 28, code % 28
        opts = []
        if INITIALS[ini] in ONSET_PAIR and ONSET_PAIR[INITIALS[ini]] in INITIALS:
            opts.append((INITIALS.index(ONSET_PAIR[INITIALS[ini]]), med))
        if MEDIALS[med] in VOWEL_PAIR:
            opts.append((ini, MEDIALS.index(VOWEL_PAIR[MEDIALS[med]])))
        if opts:
            ni, nm = rng.choice(opts)
            return text[:i] + chr(0xAC00 + (ni * 21 + nm) * 28 + fin) + text[i + 1:]
    return text


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768.0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="large-v3-turbo")
    ap.add_argument("--compute", default="int8_float16")
    ap.add_argument("--data", default=r"C:\liplab-server\asr\data")
    ap.add_argument("--models-dir", default=r"C:\liplab-server\asr\models")
    ap.add_argument("--out", required=True)
    ap.add_argument("--short-stride", type=int, default=1)
    ap.add_argument("--long-stride", type=int, default=3)
    ap.add_argument("--beam", type=int, default=1)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--no-hotwords", action="store_true")
    ap.add_argument("--multi", action="store_true", help="후보 3개를 한 프롬프트에 넣는 시험(정답 포함 / 정답 없음)만 돌린다")
    a = ap.parse_args()
    add_cuda_dlls()
    from faster_whisper import WhisperModel

    base_vram = vram_mb()
    t0 = time.perf_counter()
    model = WhisperModel(a.model, device="cuda", compute_type=a.compute, download_root=a.models_dir)
    load_s = time.perf_counter() - t0
    peak = {"v": vram_mb()}
    stop = threading.Event()

    def poll() -> None:
        while not stop.is_set():
            peak["v"] = max(peak["v"], vram_mb())
            time.sleep(0.5)

    threading.Thread(target=poll, daemon=True).start()

    data = Path(a.data)
    man = json.loads((data / "zeroth_manifest.json").read_text(encoding="utf-8"))
    rng = random.Random(20261214)
    sel = [m for i, m in enumerate(man) if (m["syl"] <= 6 and i % a.short_stride == 0) or (m["syl"] > 6 and i % a.long_stride == 0)]
    if a.limit:
        sel = sel[: a.limit]
    texts = [m["text"] for m in man]

    def other_text(m: dict) -> str:
        # 비슷한 길이의 다른 문장
        cands = [t for t in texts if t != m["text"] and abs(len(t.replace(" ", "")) - len(m["text"].replace(" ", ""))) <= 2]
        return rng.choice(cands or texts)

    def last_word_swap(m: dict) -> str:
        words = m["text"].split()
        if len(words) < 2:
            return other_text(m)
        donor = rng.choice([t.split()[-1] for t in texts if t.split()[-1] != words[-1]])
        return " ".join(words[:-1] + [donor])

    def tx(audio: np.ndarray, prompt: str | None = None, hot: str | None = None) -> tuple[str, int]:
        t = time.perf_counter()
        segs, _ = model.transcribe(audio, language="ko", beam_size=a.beam, temperature=0.0, condition_on_previous_text=False,
                                   without_timestamps=True, vad_filter=False, initial_prompt=prompt, hotwords=hot)
        text = "".join(s.text for s in segs).strip()
        return text, int((time.perf_counter() - t) * 1000)

    # 데우기
    w0 = read_wav(data / "zeroth" / sel[0]["file"])
    for _ in range(3):
        tx(w0)
    out = open(a.out, "w", encoding="utf-8")
    if a.multi:
        for k, m in enumerate(sel):
            audio = read_wav(data / "zeroth" / m["file"])
            others = [other_text(m) for _ in range(5)]
            cin = [m["text"], others[0], others[1]]
            rng.shuffle(cin)
            cout = others[2:5]
            rec = {"file": m["file"], "text": m["text"], "syl": m["syl"], "cands_in": cin, "cands_out": cout}
            rec["free"], rec["ms_free"] = tx(audio)
            rec["mp_in"], rec["ms_mp_in"] = tx(audio, prompt=" ".join(cin))
            rec["mp_out"], rec["ms_mp_out"] = tx(audio, prompt=" ".join(cout))
            out.write(json.dumps(rec, ensure_ascii=False) + "\n")
            if (k + 1) % 100 == 0:
                out.flush()
                print(f"{k + 1}/{len(sel)}", flush=True)
        out.close()
        stop.set()
        Path(a.out + ".meta.json").write_text(json.dumps({"model": a.model, "compute": a.compute, "multi": True, "n": len(sel), "vramLoadedMb": peak["v"]}), encoding="utf-8")
        print("done multi", flush=True)
        return
    for k, m in enumerate(sel):
        audio = read_wav(data / "zeroth" / m["file"])
        pr = {"true": m["text"], "other": other_text(m), "pair": minimal_pair(m["text"], rng), "word": last_word_swap(m)}
        rec = {"file": m["file"], "spk": m["spk"], "text": m["text"], "syl": m["syl"], "dur": m["dur"], "prompts": pr}
        rec["free"], rec["ms_free"] = tx(audio)
        for kind, p in pr.items():
            rec[f"ip_{kind}"], rec[f"ms_ip_{kind}"] = tx(audio, prompt=p)
            if not a.no_hotwords:
                rec[f"hw_{kind}"], rec[f"ms_hw_{kind}"] = tx(audio, hot=p)
        out.write(json.dumps(rec, ensure_ascii=False) + "\n")
        if (k + 1) % 100 == 0:
            out.flush()
            print(f"{k + 1}/{len(sel)}", flush=True)
    out.close()
    stop.set()
    meta = {"model": a.model, "compute": a.compute, "beam": a.beam, "loadSeconds": round(load_s, 1), "vramBaseMb": base_vram,
            "vramLoadedMb": peak["v"], "n": len(sel)}
    Path(a.out + ".meta.json").write_text(json.dumps(meta), encoding="utf-8")
    print("done", meta, flush=True)


if __name__ == "__main__":
    main()
