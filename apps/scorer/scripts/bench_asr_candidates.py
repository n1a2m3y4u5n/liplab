"""'이렇게 들렸어요'용 인식기 후보 비교(우리 채점기의 자유 해독과 같은 조각·같은 앱 녹음 모양으로).

  python scripts/bench_asr_candidates.py --stride 11 --threads 4 --out var/bench_asr_candidates.json

후보: openai/whisper-small(MIT), kresnik/wav2vec2-large-xlsr-korean(Apache-2.0, Zeroth 으로 학습). 모델 파일은 저장소 밖
(--cache, 기본 D:/work/models/asr-candidates)에 받는다. 정답은 받아쓴 글 그대로(철자), 공백 뺀 글자 오류율(CER).
조각은 Zeroth test(건청인 낭독, 모델 학습에서 안 본 화자). 청각장애 화자·대화체·휴대폰 마이크는 재지 않았다.
"""
from __future__ import annotations

import argparse
import json
import pickle
import statistics as st
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bench_heard as B  # noqa: E402


def spelled(s: str) -> str:
    return "".join(ch for ch in s if "가" <= ch <= "힣")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--items", default="D:/work/liplab-data/cache/items/zeroth-test.pkl")
    ap.add_argument("--stride", type=int, default=11)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--cache", default="D:/work/models/asr-candidates")
    ap.add_argument("--out", default="var/bench_asr_candidates.json")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    import torch
    from huggingface_hub import snapshot_download
    from transformers import AutoModelForCTC, AutoProcessor, WhisperForConditionalGeneration, WhisperProcessor

    torch.set_num_threads(a.threads)
    items = pickle.load(open(a.items, "rb"))[:: a.stride]
    rng = np.random.default_rng(1)
    clips = [(B.app_like(it["words"], rng), spelled(it["text"])) for it in items]
    out: dict = {"n": len(clips), "threads": a.threads, "models": {}}

    def evaluate(name: str, transcribe) -> None:
        for y, _ in clips[:2]:
            transcribe(y)  # warm
        cer, ms, empty, rows = [], [], 0, []
        for y, ref in clips:
            t = time.perf_counter()
            hyp = spelled(transcribe(y))
            ms.append((time.perf_counter() - t) * 1000)
            empty += not hyp
            cer.append(B.lev(list(hyp), list(ref)) / max(1, len(ref)))
            rows.append((cer[-1], hyp, ref))
        rows.sort(key=lambda r: -r[0])
        pct = lambda v, q: round(sorted(v)[min(len(v) - 1, int(q * len(v)))])  # noqa: E731
        out["models"][name] = {
            "cerMean": round(sum(cer) / len(cer), 4), "cerMedian": round(st.median(cer), 4),
            "exact": round(sum(c == 0 for c in cer) / len(cer), 4), "cerLe15": round(sum(c <= 0.15 for c in cer) / len(cer), 4),
            "cerGt50": round(sum(c > 0.5 for c in cer) / len(cer), 4), "empty": round(empty / len(cer), 4),
            "latencyMs": {"p50": pct(ms, 0.5), "p95": pct(ms, 0.95)},
            "worst": [{"cer": round(c, 2), "heard": h, "ref": r} for c, h, r in rows[:5]],
        }
        print(name, json.dumps({k: v for k, v in out["models"][name].items() if k != "worst"}, ensure_ascii=False), flush=True)

    if a.only in ("", "kresnik"):
        d = snapshot_download("kresnik/wav2vec2-large-xlsr-korean", cache_dir=a.cache, allow_patterns=["*.json", "*.safetensors", "*.txt", "*.model"])
        proc, m = AutoProcessor.from_pretrained(d), AutoModelForCTC.from_pretrained(d).eval()

        @torch.inference_mode()
        def kres(y: np.ndarray) -> str:
            x = proc(y, sampling_rate=16000, return_tensors="pt")
            return proc.batch_decode(m(**x).logits.argmax(-1))[0]

        evaluate("kresnik/wav2vec2-large-xlsr-korean (fp32)", kres)
    if a.only in ("", "whisper"):
        d = snapshot_download("openai/whisper-small", cache_dir=a.cache, allow_patterns=["*.json", "*.safetensors", "*.txt"])
        proc, m = WhisperProcessor.from_pretrained(d), WhisperForConditionalGeneration.from_pretrained(d).eval()

        @torch.inference_mode()
        def whis(y: np.ndarray) -> str:
            x = proc(y, sampling_rate=16000, return_tensors="pt")
            ids = m.generate(x.input_features, language="ko", task="transcribe", num_beams=1, max_new_tokens=64)
            return proc.batch_decode(ids, skip_special_tokens=True)[0]

        evaluate("openai/whisper-small (fp32, greedy)", whis)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("saved", a.out)


if __name__ == "__main__":
    main()
