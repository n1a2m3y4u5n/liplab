"""만든 음원을 Whisper(large-v3)로 받아써서 문장과 견준다(어긋난 것은 다시 만들 목록으로).
사용: python whisper_verify.py <gen_dir> <out.json> [--bad bad.json] [--max-cer 0.12]
  gen_dir 의 gen-manifest*.jsonl 에 있는 항목의 m4a 를 읽어 16 kHz 로 바꿔 한국어로 받아쓴다.
  글자 비교는 한글·숫자만 남기고(띄어쓰기·문장부호 무시) 한다. ok = CER <= max-cer. 숫자·외래어 표기 차이로 거짓 어긋남이 조금 생길 수 있다.
  out.json: {key: {ok, cer, ref, hyp}}   bad.json: 어긋난 항목 [{key, text, game, voice, cer, hyp}] (gen_batch.py 입력 모양 + 결과)
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import av
import jiwer
import numpy as np
import torch
from transformers import pipeline


def arg(name: str, default: str = "") -> str:
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default


def norm(t: str) -> str:
    return re.sub(r"[^0-9가-힣]", "", t)


def load16k(path: Path) -> np.ndarray:
    out = []
    with av.open(str(path)) as c:
        rs = av.AudioResampler(format="flt", layout="mono", rate=16000)
        for fr in c.decode(audio=0):
            for r in rs.resample(fr):
                out.append(r.to_ndarray().reshape(-1))
        for r in rs.resample(None):
            out.append(r.to_ndarray().reshape(-1))
    return np.concatenate(out).astype("float32")


def main() -> None:
    gen, out = Path(sys.argv[1]), Path(sys.argv[2])
    max_cer = float(arg("--max-cer", "0.12"))
    rows = []
    for f in sorted(gen.glob("gen-manifest*.jsonl")):
        rows += [json.loads(l) for l in f.read_text(encoding="utf-8").splitlines() if l.strip()]
    prev = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    todo = [r for r in rows if r["key"] not in prev and (gen / f"{r['key']}.m4a").exists()]
    asr = pipeline("automatic-speech-recognition", model="openai/whisper-large-v3", torch_dtype=torch.float16, device="cuda:0")
    res = dict(prev)
    for i in range(0, len(todo), 8):
        batch = todo[i : i + 8]
        auds = [load16k(gen / f"{r['key']}.m4a") for r in batch]
        hyps = asr(auds, batch_size=8, generate_kwargs={"language": "ko", "task": "transcribe"})
        for r, h in zip(batch, hyps):
            ref, hyp = norm(r["text"]), norm(h["text"])
            cer = float(jiwer.cer(ref, hyp)) if hyp else 1.0
            res[r["key"]] = {"ok": cer <= max_cer, "cer": round(cer, 4), "ref": ref, "hyp": hyp}
        if (i // 8) % 10 == 0:
            out.write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
            print(f"{len(res)} checked", flush=True)
    out.write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
    bad = [{**r, "cer": res[r["key"]]["cer"], "hyp": res[r["key"]]["hyp"]} for r in rows if r["key"] in res and not res[r["key"]]["ok"]]
    if "--bad" in sys.argv:
        Path(arg("--bad")).write_text(json.dumps(bad, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"checked {len(res)}, bad {len(bad)}", flush=True)


if __name__ == "__main__":
    main()
