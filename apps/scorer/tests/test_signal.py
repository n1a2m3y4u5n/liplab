"""Decoding, trimming (old test_dgop_tail_trim.py) and the SNR estimate."""
import numpy as np
import pytest

from conftest import SR, speech_like, wav_bytes
from liplab_scorer import signal as S


def _speech_then_noise(speech_s=0.5, tail_s=1.0, lead_s=0.2, seed=0):
    rng = np.random.default_rng(seed)
    lead = rng.standard_normal(int(SR * lead_s)) * 1e-4
    t = np.arange(int(SR * speech_s)) / SR
    tone = 0.3 * np.sin(2 * np.pi * 220 * t)
    tail = rng.standard_normal(int(SR * tail_s)) * 1e-4
    return np.concatenate([lead, tone, tail]).astype(np.float32)


def test_speech_end_and_start():
    y = _speech_then_noise()
    assert abs(S.speech_end_seconds(y, SR) - 0.7) <= 0.011
    assert abs(S.speech_start_seconds(y, SR) - 0.2) <= 0.011
    assert S.speech_end_seconds(None, SR) is None
    assert S.speech_end_seconds(np.zeros(200, np.float32), SR) is None


def test_tail_only_when_lead_is_short():
    y = _speech_then_noise(lead_s=0.2)
    out, offset = S.trim(y)
    assert offset == 0 and np.array_equal(out, y[: len(out)])  # ≤ 0.5 s lead: the validated tail-only path
    assert len(out) == int(round((S.speech_end_seconds(y, SR) + S.TAIL_MARGIN_S) * SR))


def test_long_lead_is_capped():
    y = _speech_then_noise(lead_s=2.0)
    out, offset = S.trim(y)
    assert offset == int(round((2.0 - S.LEAD_MARGIN_S) * SR))
    assert np.array_equal(out, y[offset : offset + len(out)])
    out_tail_only, off0 = S.trim(y, lead_s=None)
    assert off0 == 0 and len(out_tail_only) > len(out)


def test_trim_never_below_minimum():
    y = np.concatenate([np.full(320, 0.5, np.float32), np.zeros(SR, np.float32)])
    out, _ = S.trim(y, tail_s=0.0)
    assert len(out) == int(0.1 * SR)


@pytest.mark.parametrize("snr", [30.0, 15.0, 10.0, 5.0])
def test_snr_estimate_tracks_added_noise(snr):
    clean = speech_like(seconds=1.5, lead=0.5, tail=0.5, noise_db=-120)
    speech = clean[np.abs(clean) > 1e-4]
    p = float(np.mean(speech**2))
    rng = np.random.default_rng(1)
    noisy = clean + rng.standard_normal(len(clean)) * np.sqrt(p / 10 ** (snr / 10))
    est, active = S.estimate_snr_db(noisy.astype(np.float32), SR)
    assert est is not None and abs(est - snr) < 3.5, (snr, est)
    assert active > 0.3


def test_silence_and_noise_have_no_speech():
    rng = np.random.default_rng(2)
    for y in (rng.standard_normal(2 * SR) * 1e-3, rng.standard_normal(2 * SR) * 0.05):
        snr, active = S.estimate_snr_db(y.astype(np.float32), SR)
        assert snr is None or active < 0.1


def test_decode_wav_accepts_only_16k_mono_pcm():
    y = speech_like()
    out = S.decode_wav(wav_bytes(y))
    assert len(out) == len(y) and np.max(np.abs(out - y)) < 1e-4
    for bad in (b"nope" * 20, wav_bytes(y)[:40]):
        with pytest.raises(S.AudioError):
            S.decode_wav(bad)


def test_normalize_matches_hf_feature_extractor():
    transformers = pytest.importorskip("transformers")
    fe = transformers.Wav2Vec2FeatureExtractor(feature_size=1, sampling_rate=16000, padding_value=0.0, do_normalize=True,
                                               return_attention_mask=True)
    y = speech_like(seed=3)
    ref = fe(y, sampling_rate=16000, return_tensors="np").input_values[0]
    assert np.allclose(S.normalize(y), ref, atol=1e-6)
