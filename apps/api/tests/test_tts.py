"""실시간 음성(modules/tts): 로그인 필수·길이 제한·캐시(두 번째부터 서버 안 부름)·서버 꺼짐·한도·원문 비기록."""
from __future__ import annotations

import pytest

from conftest import Harness, User
from liplab_api.modules.tts import router as tts_router


def _setup(h: Harness, monkeypatch, calls: list, url="http://tts.invalid", **over) -> User:
    async def fake(base, text, voice, timeout):
        calls.append((text, voice))
        return b"ID3-fake-mp3-" + text.encode("utf-8")

    monkeypatch.setattr(tts_router, "synthesize", fake)
    h.start(tts_url=url, tts_cache_dir=str(h.tmp_path / "ttscache"), **over)
    u = User(h)
    assert u.signup().status_code == 201
    return u


def test_requires_login(h: Harness) -> None:
    h.start(tts_url="http://tts.invalid")
    assert User(h).post("/tts", {"text": "안녕하세요"}).status_code == 401


def test_generates_then_serves_from_cache(h: Harness, monkeypatch) -> None:
    calls: list = []
    u = _setup(h, monkeypatch, calls)
    a = u.post("/tts", {"text": "정답이에요!"})
    assert a.status_code == 200 and a.headers["content-type"] == "audio/mpeg" and a.headers["x-tts-cache"] == "miss"
    b = u.post("/tts", {"text": "  정답이에요! "})  # 공백만 달라도 같은 문장
    assert b.status_code == 200 and b.headers["x-tts-cache"] == "hit" and b.content == a.content
    assert len(calls) == 1


def test_length_limit_and_validation(h: Harness, monkeypatch) -> None:
    u = _setup(h, monkeypatch, [])
    assert u.post("/tts", {"text": "가" * 201}).status_code == 422
    assert u.post("/tts", {"text": "가" * 200}).status_code == 200
    assert u.post("/tts", {"text": "   "}).status_code == 422
    assert u.post("/tts", {"text": "안녕", "extra": 1}).status_code == 422


def test_unavailable_when_no_server(h: Harness, monkeypatch) -> None:
    u = _setup(h, monkeypatch, [], url=None)
    r = u.post("/tts", {"text": "처음 듣는 문장이에요"})
    assert r.status_code == 503 and r.json()["code"] == "TTS_UNAVAILABLE"


def test_minute_limit_counts_only_new_sentences(h: Harness, monkeypatch) -> None:
    calls: list = []
    u = _setup(h, monkeypatch, calls)
    for i in range(20):
        assert u.post("/tts", {"text": f"문장 {i}번"}).status_code == 200
    for _ in range(30):  # 이미 만든 문장은 한도에 안 센다
        assert u.post("/tts", {"text": "문장 3번"}).status_code == 200
    assert u.post("/tts", {"text": "새 문장이에요"}).status_code == 429


def test_text_is_not_logged_in_audit(h: Harness, monkeypatch, caplog) -> None:
    u = _setup(h, monkeypatch, [])
    with caplog.at_level("DEBUG"):
        assert u.post("/tts", {"text": "비밀스러운문장XYZ"}).status_code == 200
    assert "비밀스러운문장XYZ" not in caplog.text
