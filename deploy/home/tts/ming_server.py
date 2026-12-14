"""Ming-3.0 TTS server for the home server (desk): 127.0.0.1 only, one worker, no text storage/logging.
Used by the API (POST /api/v1/tts) for sentences that have no pre-generated audio. Paths come from LIPLAB_TTS_ROOT (default C:\liplab-server\tts)."""

from __future__ import annotations

import argparse
import logging
import os
import sys
import threading
import time
from contextlib import asynccontextmanager
from typing import Literal

ROOT = os.environ.get("LIPLAB_TTS_ROOT", "C:/liplab-server/tts")
os.environ["HF_HOME"] = f"{ROOT}/hf"
os.environ.setdefault("HF_HUB_OFFLINE", "1")
sys.path.insert(0, f"{ROOT}/Ming-3.0-tts-main")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import torch
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from ming_audio import encode_mp3_bytes, trim_and_normalize
from ming_tts import MingTTS

REF_TXT = "안녕하세요. 오늘은 날씨가 맑고 바람이 시원해서 산책하기 좋은 날이에요. 천천히 또박또박 말해 볼게요."
REFS = {
    "F": f"{ROOT}/refs/ref_F_trim.wav",
    "M": f"{ROOT}/refs/ref_M_trim.wav",
}
MAX_TEXT_LEN = 200

logger = logging.getLogger("ming_server")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")

_state: dict = {"model": None, "lock": threading.Lock(), "device": "cuda:0"}


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LEN)
    voice: Literal["F", "M"] = "F"
    seed: int = Field(42, ge=0, le=100000)  # 다시 만들 때 바꾼다(받아쓰기 대조에서 어긋난 문장)
    format: Literal["mp3", "wav"] = "mp3"  # wav: 음원 일괄 생성 도구용(손실 압축을 두 번 하지 않으려고)


@asynccontextmanager
async def lifespan(app: FastAPI):
    dev = _state["device"]
    _state["model"] = MingTTS(
        "inclusionAI/Ming-3.0-tts-0.5B",
        device=dev,
        text_normalization=False,
        cache_prompts=True,
    )
    if dev.startswith("cuda"):
        torch.cuda.reset_peak_memory_stats()
    logger.info("model_loaded device=%s", dev)
    yield
    _state["model"] = None


app = FastAPI(title="Ming-3.0 Local TTS Server", lifespan=lifespan)


@app.get("/health")
def health() -> dict:
    dev = _state["device"]
    cuda = dev.startswith("cuda") and torch.cuda.is_available()
    return {
        "status": "ok" if _state["model"] is not None else "loading",
        "model": "inclusionAI/Ming-3.0-tts-0.5B",
        "vram_allocated_mb": round(torch.cuda.memory_allocated() / 1e6, 1) if cuda else None,
        "vram_peak_mb": round(torch.cuda.max_memory_allocated() / 1e6, 1) if cuda else None,
    }


@app.post("/synthesize")
def synthesize(req: SynthesizeRequest) -> Response:
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="빈 문장은 합성할 수 없습니다.")
    if len(text) > MAX_TEXT_LEN:
        raise HTTPException(status_code=422, detail=f"문장은 {MAX_TEXT_LEN}자 이하만 가능합니다.")
    model: MingTTS | None = _state["model"]
    if model is None:
        raise HTTPException(status_code=503, detail="모델을 불러오는 중입니다.")

    dev = _state["device"]
    t_start = time.perf_counter()
    with _state["lock"]:
        torch.manual_seed(req.seed)
        t_gen0 = time.perf_counter()
        wav = model.synthesize(
            task="TTS",
            language_id="Korean",
            text=text,
            prompt_wav_path=REFS[req.voice],
            prompt_text=REF_TXT,
            use_spk_emb=True,
            raw_text=True,
        )
        if dev.startswith("cuda"):
            torch.cuda.synchronize()
        gen_ms = (time.perf_counter() - t_gen0) * 1000.0

    raw_np = wav.squeeze().float().cpu().numpy()
    trimmed, metrics = trim_and_normalize(raw_np, sr=model.sample_rate)
    if req.format == "wav":
        import io

        import soundfile as sf

        buf = io.BytesIO()
        sf.write(buf, trimmed, model.sample_rate, format="WAV", subtype="PCM_16")
        mp3_bytes = buf.getvalue()
    else:
        mp3_bytes = encode_mp3_bytes(trimmed, sr=model.sample_rate)
    total_ms = (time.perf_counter() - t_start) * 1000.0
    vram_peak_mb = (
        round(torch.cuda.max_memory_allocated() / 1e6, 1)
        if dev.startswith("cuda") and torch.cuda.is_available()
        else None
    )

    # Privacy rule: never log or store the input text; log length and timing only.
    logger.info(
        "synth voice=%s text_len=%d dur_s=%.3f gen_ms=%.1f total_ms=%.1f vram_peak_mb=%s",
        req.voice,
        len(text),
        metrics["dur_s"],
        gen_ms,
        total_ms,
        vram_peak_mb,
    )

    headers = {
        "X-Duration-Sec": str(metrics["dur_s"]),
        "X-Gen-Ms": f"{gen_ms:.1f}",
        "X-Total-Ms": f"{total_ms:.1f}",
        "X-VRAM-Peak-MB": str(vram_peak_mb or ""),
    }
    return Response(content=bytes(mp3_bytes), media_type="audio/wav" if req.format == "wav" else "audio/mpeg", headers=headers)


def main() -> None:
    parser = argparse.ArgumentParser(description="Ming-3.0 local test server (127.0.0.1 only)")
    parser.add_argument("--port", type=int, default=8200)
    parser.add_argument("--device", default="cuda:0")
    args = parser.parse_args()
    _state["device"] = args.device
    # Security rule: bind strictly to 127.0.0.1, never 0.0.0.0.
    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning", access_log=False)


if __name__ == "__main__":
    main()
