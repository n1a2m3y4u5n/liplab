"""Recording check: strict WAV validation, per-user limits, the global scoring gate."""
from __future__ import annotations

import io
import math
import threading
import wave

from conftest import Harness, User


def wav(seconds: float = 1.0, rate: int = 16000, channels: int = 1, amp: float = 0.3) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        n = int(seconds * rate)
        frames = bytearray()
        for i in range(n):
            v = int(amp * 32767 * math.sin(2 * math.pi * 220 * i / rate)) if i < n // 2 else 0
            frames += v.to_bytes(2, "little", signed=True) * channels
        w.writeframes(bytes(frames))
    return buf.getvalue()


def post_audio(u: User, lid: str, data: bytes, ctype: str = "audio/wav"):
    return u.request("POST", f"/learners/{lid}/speaking/check", content=data, headers={"Content-Type": ctype})


def test_valid_recording_is_measured_not_stored(h: Harness, user: User) -> None:
    lid = user.learner_id()
    before = len(h.raw_bytes())
    r = post_audio(user, lid, wav())
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["durationMs"] == 1000 and -12 < body["peakDbfs"] < -9 and 0.45 < body["activeRatio"] < 0.55
    assert body["clipped"] is False and body["scorer"] is None and body["referenceOnly"] is True
    assert len(h.raw_bytes()) - before < 20_000  # nothing like a 32 kB recording was written


def test_invalid_audio(user: User) -> None:
    lid = user.learner_id()
    for data, reason in (
        (b"not a wav at all" * 4, "not a RIFF/WAVE file"),
        (wav(rate=44100), "need 16 kHz mono 16-bit PCM"),
        (wav(channels=2), "need 16 kHz mono 16-bit PCM"),
        (wav(seconds=15.5, amp=0.1), "longer than 15 s"),
        (wav()[:60] + b"\x00" * 3, "truncated"),
        (wav(seconds=0.05), "shorter than 0.1 s"),
    ):
        r = post_audio(user, lid, data)
        assert r.status_code in (413, 422), (reason, r.text)
        if r.status_code == 422:
            assert r.json()["code"] == "INVALID_AUDIO"
            if reason:
                assert r.json()["reason"] == reason


def test_media_type_and_size(h: Harness, user: User) -> None:
    lid = user.learner_id()
    phone = User(h, email=user.email, client_kind="ios")
    phone.login()
    r = post_audio(phone, lid, wav(), ctype="application/octet-stream")
    assert r.status_code == 415 and r.json()["code"] == "UNSUPPORTED_MEDIA"
    big = b"RIFF" + b"\x00" * (1024 * 1024 + 10)
    r = post_audio(phone, lid, big)
    assert r.status_code == 413
    assert post_audio(user, lid, wav(), ctype="text/plain").status_code == 403  # cookie + simple type = CSRF


def test_per_user_score_limit(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(rules={"speaking.score": (2, 0.0001)})
    u = User(h)
    u.signup()
    lid = u.learner_id()
    codes = [post_audio(u, lid, wav(0.2)).status_code for _ in range(3)]
    assert codes == [200, 200, 429]


def test_gate_returns_503_when_full(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(scorer_workers=1, scorer_queue=0)
    u = User(h)
    u.signup()
    lid = u.learner_id()
    entered, release = threading.Event(), threading.Event()
    real = h.client.app.state.speaking_analyzer

    def slow(data: bytes):
        entered.set()
        release.wait(5)
        return real(data)

    h.client.app.state.speaking_analyzer = slow
    results: list[int] = []
    first = User(h, email=u.email, client_kind="ios")
    first.login()
    t = threading.Thread(target=lambda: results.append(post_audio(first, lid, wav(0.2)).status_code))
    t.start()
    assert entered.wait(5)
    second = post_audio(u, lid, wav(0.2))
    release.set()
    t.join(5)
    assert second.status_code == 503 and second.json()["code"] == "SCORER_BUSY"
    assert results == [200]
