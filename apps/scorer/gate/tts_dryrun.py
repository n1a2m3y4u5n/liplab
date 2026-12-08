"""Build a dry-run gate set from the SYNTHETIC TTS recordings in var/recordings (scripts/make_tts.ps1).

    .venv/Scripts/python -m gate.tts_dryrun            → var/gate/tts/{manifest.csv, audio/*.wav}

Each recording becomes an app-like take (0.5 s lead, 0.6 s tail, −55 dBFS floor; as scripts/bench.py) in condition
'quiet', and the same take with white noise at ~15 dB SNR in condition 'noise'. One TTS voice = one 'speaker', so no
interval can be formed and every criterion is '판정 불가' by design: this checks the plumbing and gives point
estimates on synthetic speech, nothing more. source=tts forces run_gate --dry-run.
"""
from __future__ import annotations

import argparse
import csv
import io
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SR = 16000


def _read(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768


def _wav(y: np.ndarray) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    return buf.getvalue()


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--recordings", type=Path, default=ROOT / "var" / "recordings")
    ap.add_argument("--sentences", type=Path, default=ROOT / "var" / "sentences.txt")
    ap.add_argument("--out", type=Path, default=ROOT / "var" / "gate" / "tts")
    ap.add_argument("--snr", type=float, default=15.0)
    a = ap.parse_args(argv)
    rng = np.random.default_rng(7)
    sents = dict(l.split("\t", 1) for l in a.sentences.read_text(encoding="utf-8").splitlines() if l.strip())
    (a.out / "audio").mkdir(parents=True, exist_ok=True)
    rows = []
    for f in sorted(a.recordings.glob("tts_*.wav")):
        sid = f.stem.split("_")[1]
        if sid not in sents:
            continue
        speech = _read(f)
        take = np.concatenate([np.zeros(int(0.5 * SR), np.float32), speech, np.zeros(int(0.6 * SR), np.float32)])
        take = take + (rng.standard_normal(take.size) * 10 ** (-55 / 20)).astype(np.float32)
        active = speech[np.abs(speech) > 1e-3]
        p = float(np.mean(active**2)) if active.size else 1e-6
        noisy = take + (rng.standard_normal(take.size) * np.sqrt(p / 10 ** (a.snr / 10))).astype(np.float32)
        for cond, y in (("quiet", take), ("noise", noisy)):
            name = f"{f.stem}_{cond}.wav"
            (a.out / "audio" / name).write_bytes(_wav(y))
            rows.append([name, "tts-heami", "general", "", "windows-tts", cond, sents[sid], "true", "tts"])
    with (a.out / "manifest.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["file", "speaker_id", "group", "onset", "device", "condition", "target_text", "read_text_matches", "source"])
        w.writerows(rows)
    print(f"{len(rows)} takes (SYNTHETIC TTS, one voice) → {a.out}")


if __name__ == "__main__":
    main()
