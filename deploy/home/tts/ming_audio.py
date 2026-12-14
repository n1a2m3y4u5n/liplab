"""Audio post-processing for Ming-3.0 TTS: onset/offset trimming, LUFS normalization, wav/mp3 export."""

from __future__ import annotations

import numpy as np
import pyloudnorm as pyln
import soundfile as sf


def trim_and_normalize(
    wav: np.ndarray,
    sr: int = 44100,
    pre_ms: float = 15.0,
    fade_in_ms: float = 5.0,
    tail_ms: float = 150.0,
    target_lufs: float = -16.0,
) -> tuple[np.ndarray, dict]:
    """Trim leading breath/noise and trailing silence, apply fade-in, and normalize to target LUFS.

    Returns (processed_audio, metrics_dict).
    """
    w = np.asarray(wav, dtype=np.float32)
    if w.ndim > 1:
        w = w.mean(axis=1)
    orig_samples = len(w)
    if orig_samples == 0:
        return w, {"orig_dur_s": 0.0, "dur_s": 0.0, "cut_head_ms": 0.0, "cut_tail_ms": 0.0, "lufs": None}

    hop = max(1, int(0.005 * sr))
    win = max(1, int(0.010 * sr))
    if orig_samples < win:
        rms_db = np.array([20.0 * np.log10(max(1e-9, float(np.sqrt(np.mean(w * w)))))], dtype=np.float32)
        zcr = np.array([float(np.mean(np.abs(np.diff(np.signbit(w)))))], dtype=np.float32)
    else:
        n_frames = (orig_samples - win) // hop + 1
        rms_db = np.empty(n_frames, dtype=np.float32)
        zcr = np.empty(n_frames, dtype=np.float32)
        for i in range(n_frames):
            seg = w[i * hop : i * hop + win]
            rms_db[i] = 20.0 * np.log10(max(1e-9, float(np.sqrt(np.mean(seg * seg)))))
            zcr[i] = float(np.mean(np.abs(np.diff(np.signbit(seg)))))

    peak_db = float(np.percentile(rms_db, 98))
    noise_db = float(np.percentile(rms_db, 15))
    speech_thr = max(noise_db + 18.0, peak_db - 26.0, -47.0)

    # Anchor on 2 consecutive frames (10ms) above speech threshold to skip pre-speech breath/pops.
    above = rms_db > speech_thr
    anchor = None
    for i in range(len(above) - 1):
        if above[i] and above[i + 1]:
            anchor = i
            break
    if anchor is None:
        anchor = int(np.argmax(rms_db > speech_thr)) if np.any(above) else 0

    # Walk backward up to 80ms (16 frames) to preserve weak aspirated/fricative onsets (ㅅ, ㅎ, ㅍ, etc.).
    weak_thr = max(noise_db + 8.0, peak_db - 36.0)
    onset = anchor
    for i in range(anchor - 1, max(-1, anchor - 17), -1):
        if rms_db[i] > weak_thr and (rms_db[i] > -48.0 or zcr[i] >= 0.18):
            onset = i
        else:
            break

    start_sample = max(0, onset * hop - int(pre_ms * 0.001 * sr))

    tail_thr = max(noise_db + 10.0, peak_db - 35.0, -55.0)
    active = np.where(rms_db > tail_thr)[0]
    if len(active) > 0:
        end_sample = min(orig_samples, (int(active[-1]) * hop + win) + int(tail_ms * 0.001 * sr))
    else:
        end_sample = orig_samples

    if end_sample <= start_sample:
        start_sample, end_sample = 0, orig_samples

    out = w[start_sample:end_sample].copy()

    # 5ms fade-in and 5ms fade-out to avoid clicks.
    fi = min(len(out), int(fade_in_ms * 0.001 * sr))
    if fi > 1:
        out[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)
    fo = min(len(out), int(0.005 * sr))
    if fo > 1:
        out[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)

    # ITU-R BS.1770-4 integrated loudness normalization (-16 LUFS).
    meter = pyln.Meter(sr)
    meas = out if len(out) >= int(0.45 * sr) else np.tile(out, int(np.ceil(0.5 * sr / max(1, len(out)))))
    lufs = float(meter.integrated_loudness(meas))
    if np.isfinite(lufs):
        gain = 10.0 ** ((target_lufs - lufs) / 20.0)
        pk = float(np.max(np.abs(out)))
        if pk * gain > 0.98:
            gain = 0.98 / max(1e-9, pk)
        out = out * gain
        final_lufs = float(
            meter.integrated_loudness(
                out if len(out) >= int(0.45 * sr) else np.tile(out, int(np.ceil(0.5 * sr / max(1, len(out)))))
            )
        )
    else:
        final_lufs = None

    metrics = {
        "orig_dur_s": round(orig_samples / sr, 4),
        "dur_s": round(len(out) / sr, 4),
        "cut_head_ms": round(start_sample / sr * 1000.0, 1),
        "cut_tail_ms": round((orig_samples - end_sample) / sr * 1000.0, 1),
        "lufs": round(final_lufs, 2) if final_lufs is not None and np.isfinite(final_lufs) else None,
    }
    return out, metrics


def encode_mp3_bytes(wav: np.ndarray, sr: int = 44100, bitrate: int = 96) -> bytes:
    """Encode float32 mono waveform to MP3 bytes at the given sample rate."""
    import lameenc

    pcm = np.clip(wav, -1.0, 1.0)
    pcm16 = (pcm * 32767.0).astype(np.int16)
    enc = lameenc.Encoder()
    enc.set_bit_rate(bitrate)
    enc.set_in_sample_rate(sr)
    enc.set_channels(1)
    enc.set_quality(2)
    return bytes(enc.encode(pcm16.tobytes()) + enc.flush())


def save_wav_and_mp3(wav: np.ndarray, wav_path: str, mp3_path: str, sr: int = 44100) -> None:
    """Save 44.1kHz WAV and MP3 files."""
    sf.write(wav_path, wav, sr, subtype="PCM_16")
    with open(mp3_path, "wb") as f:
        f.write(encode_mp3_bytes(wav, sr=sr))
