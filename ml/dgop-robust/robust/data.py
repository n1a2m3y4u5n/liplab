"""Read the two public Korean read-speech corpora (both CC BY 4.0) from their downloaded parquet files.

- Zeroth-Korean (kresnik/zeroth_korean on the Hugging Face Hub; openslr SLR40): train 22,263 utterances / 105
  speakers, test 457 / 10 speakers. The D-GOP models were trained on its train split; the test speakers are unseen.
- FLEURS ko_kr (google/fleurs): read Wikipedia sentences, many speakers and home microphones, no speaker ids.

The parquet files are untrusted input: only pyarrow and libsndfile touch them, run under ``python -I``.
Decoded train audio is cached once as one int16 array (about 6 GB) outside the repository.
"""
from __future__ import annotations

import io
import json
import re

import numpy as np
import pyarrow.parquet as pq
import soundfile as sf

from liplab_scorer import jamo

from . import paths

SR = 16000
_HANGUL_ONLY = re.compile(r"[가-힣\s.,?!]+")


def usable_text(text: str) -> bool:
    """Hangul sentences the scorer accepts (no digits or Latin letters, which it refuses)."""
    return bool(_HANGUL_ONLY.fullmatch(text or "")) and not jamo.unsupported_chars(text) and bool(jamo.text_to_tokens(text))


def _decode(blob: dict) -> np.ndarray:
    y, sr = sf.read(io.BytesIO(blob["bytes"]), dtype="float32", always_2d=False)
    if y.ndim > 1:
        y = y.mean(axis=1)
    if sr != SR:
        raise ValueError(f"expected {SR} Hz, got {sr}")
    return y.astype(np.float32)


def zeroth(split: str):
    """→ list of {id, spk, text, wav(float32)} for 'test' (all rows). For 'train' use :func:`zeroth_train`."""
    rows = []
    for f in sorted(paths.data("zeroth").glob(f"{split}-*.parquet")):
        t = pq.read_table(f)
        for r in t.to_pylist():
            rows.append({"id": r["id"], "spk": f"z{r['speaker_id']}", "text": r["text"], "wav": _decode(r["audio"])})
    return rows


def fleurs(split: str):
    """split 'test', 'validation' or 'train' → list of {id, spk, text, wav}. FLEURS has no speaker id: ``spk`` is the
    sentence id (each sentence is read by one to three people), so clusters are sentences, not people."""
    rows = []
    for f in sorted(paths.data("fleurs").glob(f"{split}-*.parquet")):
        for r in pq.read_table(f).to_pylist():
            rows.append({"id": f"f{r['id']}-{len(rows)}", "spk": f"s{r['id']}", "text": r["transcription"], "wav": _decode(r["audio"])})
    return rows


class ZerothTrain:
    """All train utterances decoded once into ``cache/zeroth_train.i16`` (+ index json); memory-mapped afterwards."""

    def __init__(self):
        self.bin = paths.cache("zeroth_train.i16")
        self.idx = paths.cache("zeroth_train.json")
        if not self.idx.exists():
            self._build()
        meta = json.loads(self.idx.read_text(encoding="utf-8"))
        self.items = meta["items"]  # {id, spk, text, off, n}
        self.audio = np.memmap(self.bin, dtype=np.int16, mode="r")

    def _build(self) -> None:
        items, off = [], 0
        with open(self.bin, "wb") as out:
            for f in sorted(paths.data("zeroth").glob("train-*.parquet")):
                pf = pq.ParquetFile(f)
                for g in range(pf.num_row_groups):
                    for r in pf.read_row_group(g).to_pylist():
                        y = _decode(r["audio"])
                        q = np.clip(np.round(y * 32767.0), -32768, 32767).astype(np.int16)
                        out.write(q.tobytes())
                        items.append({"id": r["id"], "spk": f"z{r['speaker_id']}", "text": r["text"], "off": off, "n": int(len(q))})
                        off += len(q)
        self.idx.write_text(json.dumps({"items": items}, ensure_ascii=False), encoding="utf-8")

    def wav(self, i: int) -> np.ndarray:
        it = self.items[i]
        return np.asarray(self.audio[it["off"] : it["off"] + it["n"]], dtype=np.float32) / 32768.0
