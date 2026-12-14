"""빠진 문장 일괄 음원 생성 (desk에서, TTS 서버가 켜져 있을 때). 같은 목소리(F)·같은 후처리(앞 숨 자르기·-16 LUFS)·m4a(AAC 128k)+ogg(Opus).
사용: python gen_batch.py <missing.json> <out_dir> [--voice F]
입력: [{key, text, game}] (apps/app/tools/tts/collect-all-lines.mjs --json). 이미 만든 키는 건너뛴다(이어하기). 결과: <out_dir>/<key>.m4a|ogg, <out_dir>/gen-manifest.jsonl(key,text,dur_s,game).
문장 원문은 이 파일(음원 목록)에만 남는다. 서버 쪽 로그에는 길이만 남는다."""
from __future__ import annotations

import io
import json
import sys
import time
import urllib.request
from pathlib import Path

import av
import numpy as np
import soundfile as sf

URL = "http://127.0.0.1:8200/synthesize"


def enc(x: np.ndarray, sr: int, ext: str) -> bytes:
    fmt, codec, rate = ("mp4", "aac", 44100) if ext == "m4a" else ("ogg", "libopus", 48000)
    if sr != rate:
        fr = av.AudioFrame.from_ndarray(x.astype(np.float32)[None, :], format="flt", layout="mono")
        fr.sample_rate = sr
        rs = av.AudioResampler(format="flt", layout="mono", rate=rate)
        x = np.concatenate([f.to_ndarray().reshape(-1) for f in rs.resample(fr)] + [f.to_ndarray().reshape(-1) for f in rs.resample(None)])
    buf = io.BytesIO()
    with av.open(buf, "w", format=fmt) as c:
        st = c.add_stream(codec, rate=rate)
        st.layout = "mono"
        if ext == "m4a":
            st.bit_rate = 128000
        fr = av.AudioFrame.from_ndarray(np.clip(x, -1, 1).astype(np.float32)[None, :], format="flt", layout="mono")
        fr.sample_rate = rate
        for p in st.encode(fr):
            c.mux(p)
        for p in st.encode(None):
            c.mux(p)
    return buf.getvalue()


def synth(text: str, voice: str) -> bytes:
    req = urllib.request.Request(URL, data=json.dumps({"text": text, "voice": voice, "format": "wav"}).encode("utf-8"), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    voice = sys.argv[sys.argv.index("--voice") + 1] if "--voice" in sys.argv else "F"
    out.mkdir(parents=True, exist_ok=True)
    items = json.loads(src.read_text(encoding="utf-8"))
    man = out / "gen-manifest.jsonl"
    done = {json.loads(l)["key"] for l in man.read_text(encoding="utf-8").splitlines() if l.strip()} if man.exists() else set()
    t0 = time.time()
    n = 0
    for it in items:
        if it["key"] in done:
            continue
        text = it["text"]
        try:
            wav = synth(text[:200], voice)
            x, sr = sf.read(io.BytesIO(wav), dtype="float32")
            if x.ndim > 1:
                x = x.mean(axis=1)
            (out / f"{it['key']}.m4a").write_bytes(enc(x, sr, "m4a"))
            (out / f"{it['key']}.ogg").write_bytes(enc(x, sr, "ogg"))
            rec = {"key": it["key"], "text": text, "dur_s": round(len(x) / sr, 3), "game": it.get("game", "")}
            with man.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n += 1
            if n % 20 == 0:
                print(f"{n} done, {time.time() - t0:.0f}s", flush=True)
        except Exception as e:  # noqa: BLE001 - 한 문장이 실패해도 계속
            print("FAIL", it["key"], type(e).__name__, flush=True)
    print("finished", n, "new", flush=True)


if __name__ == "__main__":
    main()
