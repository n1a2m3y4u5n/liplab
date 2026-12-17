"""빠진 문장 일괄 음원 생성 (TTS 서버가 켜져 있는 기계에서). 같은 목소리·같은 후처리(앞 숨 자르기·-16 LUFS)·m4a(AAC 128k)+ogg(Opus).
사용: python gen_batch.py <lines.json> <out_dir> [--voice F|M] [--url http://127.0.0.1:8201/synthesize] [--shard i/n] [--name 이름]
입력: [{key, text, game}] (apps/app/tools/tts/collect-all-lines.mjs --json 또는 --json-all).
  --shard i/n: 목록의 i번째(0부터) 몫만 처리(서버를 여러 개 띄워 나눌 때). --name: 목록 파일 이름(gen-manifest-<name>.jsonl).
  --seed N --redo: 어긋난 문장을 다른 씨앗으로 다시 만든다(같은 키 파일을 덮어씀, 목록에는 한 줄 더 붙음).
  이미 만든 키는 모든 gen-manifest*.jsonl 에서 찾아 건너뛴다(이어하기).
  --voice M: 남자 목소리. 앱 쪽 키는 sha1("M" + 줄바꿈 + 문장) 앞 16자라서 입력 key 를 무시하고 다시 계산한다. F 는 입력 key 그대로.
결과: <out_dir>/<key>.m4a|ogg, gen-manifest*.jsonl (key, text, dur_s, game, voice). 문장 원문은 이 목록에만 남고 서버 로그에는 길이만 남는다."""
from __future__ import annotations

import hashlib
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


def synth(text: str, voice: str, url: str = URL, seed: int = 42) -> bytes:
    req = urllib.request.Request(url, data=json.dumps({"text": text, "voice": voice, "seed": seed, "format": "wav"}).encode("utf-8"), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read()


def arg(name: str, default: str = "") -> str:
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def key_for(text: str, voice: str, given: str) -> str:
    return given if voice == "F" else hashlib.sha1((voice + chr(10) + text).encode("utf-8")).hexdigest()[:16]


def main() -> None:
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    voice, url, name = arg("--voice", "F"), arg("--url", URL), arg("--name", "")
    seed = int(arg("--seed", "42"))
    redo = "--redo" in sys.argv  # 이미 있는 키도 다시 만든다(받아쓰기 대조에서 어긋난 것)
    si, sn = (int(x) for x in arg("--shard", "0/1").split("/"))
    out.mkdir(parents=True, exist_ok=True)
    items = [it for n, it in enumerate(json.loads(src.read_text(encoding="utf-8"))) if n % sn == si]
    man = out / (f"gen-manifest-{name}.jsonl" if name else "gen-manifest.jsonl")
    done: set[str] = set()
    for f in out.glob("gen-manifest*.jsonl"):
        done |= {json.loads(l)["key"] for l in f.read_text(encoding="utf-8").splitlines() if l.strip()}
    t0 = time.time()
    n = 0
    for it in items:
        k = key_for(it["text"], voice, it["key"])
        if k in done and not redo:
            continue
        text = it["text"]
        try:
            wav = synth(text[:200], voice, url, seed)
            x, sr = sf.read(io.BytesIO(wav), dtype="float32")
            if x.ndim > 1:
                x = x.mean(axis=1)
            (out / f"{k}.m4a").write_bytes(enc(x, sr, "m4a"))
            (out / f"{k}.ogg").write_bytes(enc(x, sr, "ogg"))
            rec = {"key": k, "text": text, "dur_s": round(len(x) / sr, 3), "game": it.get("game", ""), "voice": voice}
            with man.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + chr(10))
            n += 1
            if n % 20 == 0:
                print(f"{n} done, {time.time() - t0:.0f}s", flush=True)
        except Exception as e:  # noqa: BLE001 - 한 문장이 실패해도 계속
            print("FAIL", k, type(e).__name__, flush=True)
    print("finished", n, "new", flush=True)


if __name__ == "__main__":
    main()
