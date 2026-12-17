"""SCORER2·3(2026-12-17): '다시 들어 볼 소리' 보강용 세 번째 음소 모델(w2v-BERT 2.0, MIT, Zeroth CC BY 4.0 으로 이어 학습).
점수·칸·heard 는 그대로 두 모델(D-GOP)이 내고, 이 모델은 후보 LLR 하나(llr_n)만 더한다(recheck v2, docs/03-eval/scorer3-*.md).
- 자리: LIPLAB_W2VBERT_DIR(없으면 LIPLAB_DGOP_DIR/w2vbert). 폴더가 없거나 sha256 이 다르면 None → recheck 는 v1 로 돈다.
- 장치: 채점기와 같은 장치. CPU 는 int8 동적 양자화(Linear), GPU 는 fp32(평가와 같은 수).
- 입력: 채점기와 같은 trim·normalize 를 거친 16 kHz 파형(평가 zref_rows.py 와 같음). 가중치는 git 밖."""
from __future__ import annotations

import hashlib
import logging
import os
import time
from pathlib import Path

import numpy as np
import torch

from . import jamo

log = logging.getLogger("liplab.scorer.w2vbert")
PINNED_SHA256 = "ab562d53ee11e9c88ddff6ec80583b00526bd0064bbbffc0ba8ab89b13fa9d66"  # out/v1/step6000 (lab-black 학습 12-17)


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""):
            h.update(b)
    return h.hexdigest()


class W2vBert:
    def __init__(self, model_dir: Path, device: torch.device, verify: bool = True):
        from transformers import AutoFeatureExtractor, Wav2Vec2BertForCTC

        t0 = time.perf_counter()
        st = model_dir / "model.safetensors"
        self.sha256 = _sha256(st)
        if verify and self.sha256 != PINNED_SHA256:
            raise RuntimeError(f"w2vbert sha256 {self.sha256[:12]} != pinned {PINNED_SHA256[:12]}")
        self.fe = AutoFeatureExtractor.from_pretrained(str(model_dir))
        m = Wav2Vec2BertForCTC.from_pretrained(str(model_dir), dtype=torch.float32).eval()
        if m.config.vocab_size != jamo.VOCAB_SIZE:
            raise RuntimeError(f"w2vbert vocab {m.config.vocab_size} != {jamo.VOCAB_SIZE}")
        self.device = device
        if device.type == "cpu":
            m = torch.ao.quantization.quantize_dynamic(m, {torch.nn.Linear}, dtype=torch.qint8)
            self.precision = "int8"
        else:
            m = m.to(device)
            self.precision = "fp32"
        self.model = m
        self.load_seconds = round(time.perf_counter() - t0, 2)

    @torch.inference_mode()
    def log_probs(self, normalized: np.ndarray) -> torch.Tensor:
        f = self.fe([np.asarray(normalized, np.float32)], sampling_rate=16000, return_tensors="pt")
        logits = self.model(input_features=f["input_features"].to(self.device)).logits[0]
        return torch.log_softmax(logits.float(), -1).cpu()


def load(default_dir: Path, device: torch.device) -> W2vBert | None:
    """→ 모델 또는 None(끔·없음·검증 실패). 실패해도 채점기는 뜬다(recheck v1)."""
    if os.environ.get("LIPLAB_RECHECK_V2", "1") == "0":
        return None
    if device.type == "cpu" and os.environ.get("LIPLAB_W2VBERT_CPU", "0") != "1":
        # desk 측정(12-18): CPU int8 은 3초 음성 p95 0.96초로 빠르기는 되지만 프로세스 메모리가 +3.4GB 라
        # 채점기 감시 상한(run-scorer.ps1 MaxMB)을 넘는다. GPU 가 없어 CPU 로 떨어진 채점기는 v1 로 돈다.
        log.info("w2vbert: CPU 장치라 끔(LIPLAB_W2VBERT_CPU=1 로 켬) → recheck v1")
        return None
    d = Path(os.environ.get("LIPLAB_W2VBERT_DIR") or default_dir)
    if not (d / "model.safetensors").exists():
        log.info("w2vbert: %s 없음 → recheck v1", d)
        return None
    try:
        m = W2vBert(d, device)
    except Exception as e:  # noqa: BLE001
        log.warning("w2vbert 읽기 실패(%s) → recheck v1", e)
        return None
    log.info("w2vbert: %s %s %.1fs sha %s", d, m.precision, m.load_seconds, m.sha256[:8])
    return m
