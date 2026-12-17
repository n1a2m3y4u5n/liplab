"""One request end to end with a fake engine, and the bounded pool."""
import threading

import numpy as np
import pytest

from conftest import FakeEngine, speech_like, wav_bytes
from liplab_scorer import jamo, service

TEXT = "머리가 아파요."


def test_scored_result_shape_has_no_text_or_audio():
    eng = FakeEngine(jamo.text_to_tokens(TEXT))
    r = service.score_wav(eng, wav_bytes(speech_like()), TEXT)
    assert r["status"] == "scored" and r["band"] in ("low", "mid", "high")
    assert set(r) == {"status", "band", "score", "therapist", "quality", "heard", "scorerVersion", "calibration", "timing"}
    # the target sentence is never echoed; "heard" is what the model read out of the audio (derived from speech, see heard.py)
    rest = str({k: v for k, v in r.items() if k != "heard"})
    assert TEXT not in rest and "머리" not in rest
    assert r["quality"]["snrDb"] > 30 and r["timing"]["inferMs"] is not None and eng.calls == 1


@pytest.mark.parametrize(
    "audio,text,reason",
    [
        ("silence", TEXT, "no_speech"),
        ("junk", TEXT, "bad_audio"),
        ("speech", "3시에 만나요", "unsupported_text"),
        ("speech", "", "unsupported_text"),
        ("speech", "가" * 81, "unsupported_text"),
        ("speech", "...", "unsupported_text"),
    ],
)
def test_abstains_before_inference(audio, text, reason):
    eng = FakeEngine(jamo.text_to_tokens(TEXT))
    if audio == "junk":
        data = b"RIFF0000WAVEjunk" * 4
    else:
        data = wav_bytes(speech_like() if audio == "speech" else np.zeros(32000, np.float32))
    r = service.score_wav(eng, data, text)
    assert r["status"] == "abstain" and r["abstain"] == reason
    assert eng.calls == 0  # no model time spent


def test_low_snr_abstains():
    clean = speech_like()
    y = clean + np.random.default_rng(0).standard_normal(len(clean)).astype(np.float32) * 0.08
    r = service.score_wav(FakeEngine(jamo.text_to_tokens(TEXT)), wav_bytes(y), TEXT)
    assert r["abstain"] in ("low_snr", "no_speech")


class Slow:
    def __init__(self, inner):
        self.inner = inner
        self.entered = threading.Event()
        self.release = threading.Event()

    def log_probs(self, x):
        self.entered.set()
        self.release.wait(5)
        return self.inner.log_probs(x)


def test_pool_refuses_when_full_and_counts_outcomes():
    eng = Slow(FakeEngine(jamo.text_to_tokens(TEXT)))
    pool = service.Pool(eng, workers=1, queue=0)
    data = wav_bytes(speech_like())
    out = []
    t = threading.Thread(target=lambda: out.append(pool.submit(data, TEXT)))
    t.start()
    assert eng.entered.wait(5)
    with pytest.raises(service.Busy):
        pool.submit(data, TEXT)
    eng.release.set()
    t.join(5)
    assert out[0]["status"] == "scored" and "queuedMs" in out[0]["timing"]
    s = pool.stats()
    assert s["counts"] == {"busy": 1, "scored": 1} and s["inFlight"] == 0 and s["latencyMs"]["n"] == 1
    pool.close()


def test_pool_workers_are_capped_at_two():
    assert service.Pool(FakeEngine(["n:ㅏ"]), workers=8, queue=2).workers == 2


def test_noisy_flag_only_on_scored_results():
    clean = speech_like()
    eng = FakeEngine(jamo.text_to_tokens(TEXT))
    assert service.score_wav(eng, wav_bytes(clean), TEXT)["quality"]["noisy"] is False
    rng = np.random.default_rng(4)
    speech_power = float(np.mean(clean[np.abs(clean) > 1e-3] ** 2))
    noisy = clean + rng.standard_normal(len(clean)).astype(np.float32) * np.sqrt(speech_power / 10 ** 1.5)  # ~15 dB
    r = service.score_wav(eng, wav_bytes(noisy), TEXT)
    assert r["status"] == "scored" and r["quality"]["noisy"] is True


def test_model_refusal_in_a_loud_room_is_reported_as_the_room():
    """A 'mismatch' while the estimated SNR is under 25 dB shows as low_snr ('조용한 곳에서 다시'); in a quiet room it stays."""
    from liplab_scorer import scoring

    assert scoring.noise_reason("mismatch", 14.0) == "low_snr"
    assert scoring.noise_reason("alignment", 22.9) == "low_snr"
    assert scoring.noise_reason("mismatch", 32.0) == "mismatch"
    assert scoring.noise_reason("mismatch", None) == "mismatch"
    assert scoring.noise_reason("too_short", 14.0) == "too_short"  # the signal's own reasons are not touched
    eng = FakeEngine(jamo.text_to_tokens("안녕하세요."))  # reads a different sentence than the target
    quiet = service.score_wav(eng, wav_bytes(speech_like()), TEXT)
    assert quiet["status"] == "abstain" and quiet["abstain"] in ("mismatch", "alignment")
    rng = np.random.default_rng(3)
    y = speech_like(); loud = (y + 0.2 * np.std(y) * rng.standard_normal(len(y))).astype(np.float32)  # ~16 dB
    noisy = service.score_wav(eng, wav_bytes(loud), TEXT)
    assert noisy["status"] == "abstain" and noisy["abstain"] == "low_snr" and noisy["quality"]["abstainWas"] == "mismatch"
