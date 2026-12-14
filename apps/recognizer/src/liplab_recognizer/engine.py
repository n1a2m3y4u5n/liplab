"""faster-whisper on the GPU (CTranslate2, int8_float16). Imported only when the process really starts the model, so the
rest of the package (and its tests) needs neither CUDA nor the model files.

Licenses: faster-whisper MIT, CTranslate2 MIT, Whisper weights MIT: commercial use is allowed.
"""
from __future__ import annotations

import os
import site
from pathlib import Path

import numpy as np

from .service import Transcript


def add_cuda_dlls() -> None:
    """Windows: pip's nvidia-cublas/cudnn wheels keep their DLLs in site-packages/nvidia/*/bin; make them findable."""
    for base in site.getsitepackages():
        nv = Path(base) / "nvidia"
        if nv.is_dir():
            for d in nv.glob("*/bin"):
                if hasattr(os, "add_dll_directory"):
                    os.add_dll_directory(str(d))
                os.environ["PATH"] = str(d) + os.pathsep + os.environ.get("PATH", "")


class FasterWhisperEngine:
    name = "whisper"

    def __init__(self, model: str = "large-v3-turbo", compute: str = "int8_float16", models_dir: str | None = None,
                 device: str = "cuda", beam: int = 1):
        add_cuda_dlls()
        from faster_whisper import WhisperModel

        self.model_name, self.compute, self.beam = model, compute, beam
        self._model = WhisperModel(model, device=device, compute_type=compute, download_root=models_dir)

    def transcribe(self, samples: np.ndarray, prompt: str | None = None) -> Transcript:
        segs, _info = self._model.transcribe(
            samples.astype(np.float32), language="ko", beam_size=self.beam, temperature=0.0, condition_on_previous_text=False,
            without_timestamps=True, vad_filter=False, initial_prompt=prompt,
        )
        segs = list(segs)
        if not segs:
            return Transcript("")
        return Transcript(
            "".join(s.text for s in segs).strip(),
            no_speech_prob=max(s.no_speech_prob for s in segs),
            avg_logprob=min(s.avg_logprob for s in segs),
            compression_ratio=max(s.compression_ratio for s in segs),
        )
