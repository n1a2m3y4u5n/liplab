"""The GPU recognizer path of POST /speaking/heard (apps/recognizer): spelled text + expected-sentence verdict, with the CTC fallback."""
from __future__ import annotations

import asyncio
import json
import logging
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from pydantic import SecretStr

from conftest import Harness, User
from liplab_api.modules.speaking.recognizer_client import RecognizerClient, RecognizerSettings
from liplab_api.modules.speaking.schemas import RecognizeOut
from test_speaking import wav
from test_speaking_heard import FakeRecognizer

WHISPER: dict[str, Any] = {
    "status": "heard", "engine": "whisper",
    "heard": {"text": "예약하고 왔어요", "syllables": 7, "dropped": 0, "confidence": 0.9, "form": "spelled"},
    "expected": {"verdict": "match", "best": 1, "distance": 0.0, "primedDistance": 0.0,
                 "candidates": [{"index": 0, "distance": 0.8}, {"index": 1, "distance": 0.0}], "rule": "r1", "futureField": "x"},
    "quality": {"snrDb": 30.0, "speechMs": 1500}, "timing": {"inferMs": 500, "totalMs": 520, "passes": 2},
}


class FakeASR:
    configured = True

    def __init__(self, result: RecognizeOut | None = None) -> None:
        self.result = result or RecognizeOut.model_validate(WHISPER)
        self.calls: list[tuple[int, list[str]]] = []

    async def recognize(self, data: bytes, expected: list[str] | None = None) -> RecognizeOut:
        self.calls.append((len(data), list(expected or [])))
        return self.result


def heard_with(u: User, lid: str, expected: list[str] | None, data: bytes | None = None):
    return u.request("POST", f"/learners/{lid}/speaking/heard", content=data or wav(), params={"expected": expected} if expected else None,
                     headers={"Content-Type": "audio/wav"})


def test_configured_recognizer_answers_with_spelled_text_and_a_verdict(h: Harness, user: User) -> None:
    asr, ctc = FakeASR(), FakeRecognizer()
    h.client.app.state.speaking_recognizer = asr
    h.client.app.state.speaking_scorer = ctc
    r = heard_with(user, user.learner_id(), ["  물  좀 주세요 ", "예약하고 왔어요", "예약하고 왔어요", "123"])
    assert r.status_code == 200, r.text
    rec = r.json()["recognition"]
    assert rec["engine"] == "whisper" and rec["heard"]["form"] == "spelled" and rec["heard"]["text"] == "예약하고 왔어요"
    assert rec["expected"]["verdict"] == "match" and rec["expected"]["best"] == 1 and "futureField" not in json.dumps(rec)
    assert asr.calls[0][1] == ["물 좀 주세요", "예약하고 왔어요"] and ctc.calls == []  # cleaned, deduplicated; CTC not used


def test_no_expected_sentences_is_a_plain_reading(h: Harness, user: User) -> None:
    asr = FakeASR(RecognizeOut.model_validate({**WHISPER, "expected": None}))
    h.client.app.state.speaking_recognizer = asr
    r = heard_with(user, user.learner_id(), None)
    assert r.status_code == 200 and r.json()["recognition"]["expected"] is None and asr.calls[0][1] == []


def test_more_than_five_expected_is_a_validation_error(h: Harness, user: User) -> None:
    h.client.app.state.speaking_recognizer = FakeASR()
    r = heard_with(user, user.learner_id(), [f"문장{c}번" for c in "가나다라마바"])
    assert r.status_code == 422 and r.json()["code"] == "VALIDATION_FAILED"


def test_unconfigured_recognizer_falls_back_to_the_ctc_reading_marked_unreliable(h: Harness, user: User) -> None:
    ctc = FakeRecognizer()
    h.client.app.state.speaking_scorer = ctc
    rec = heard_with(user, user.learner_id(), ["예약하고 왔어요"]).json()["recognition"]
    assert rec["engine"] == "ctc" and rec["heard"]["form"] == "pronounced" and rec["expected"] is None
    assert len(ctc.calls) == 1


def test_a_down_recognizer_never_falls_back_to_the_ctc_text(h: Harness, user: User) -> None:
    ctc = FakeRecognizer()
    h.client.app.state.speaking_scorer = ctc
    h.client.app.state.speaking_recognizer = RecognizerClient(
        RecognizerSettings(_env_file=None, url="http://127.0.0.1:9", token=SecretStr("t"), timeout_s=1)
    )
    r = heard_with(user, user.learner_id(), ["예약하고 왔어요"])
    rec = r.json()["recognition"]
    assert r.status_code == 200 and rec["status"] == "abstain" and rec["abstain"] == "unavailable" and rec["engine"] == "whisper"
    assert ctc.calls == []


def test_health_reports_the_recognizer(h: Harness) -> None:
    h.client.app.state.speaking_recognizer = RecognizerClient(RecognizerSettings(_env_file=None))
    assert h.client.get("/api/v1/health").json()["recognizer"] == "off"


class ASRStub:
    def __init__(self) -> None:
        self.status: int = 200
        self.body: Any = WHISPER
        self.seen: list[dict[str, Any]] = []
        stub = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a: Any) -> None:
                return

            def do_GET(self) -> None:  # noqa: N802
                raw = json.dumps({"ready": True}).encode()
                self.send_response(200)
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_POST(self) -> None:  # noqa: N802
                data = self.rfile.read(int(self.headers.get("Content-Length", "0")))
                url = urlsplit(self.path)
                stub.seen.append({"path": url.path, "expected": parse_qs(url.query).get("expected", []), "bytes": len(data),
                                  "token": self.headers.get("X-Recognizer-Token"), "type": self.headers.get("Content-Type")})
                raw = stub.body if isinstance(stub.body, bytes) else json.dumps(stub.body).encode()
                self.send_response(stub.status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def client(self, **over: Any) -> RecognizerClient:
        values: dict[str, Any] = {"_env_file": None, "url": f"http://127.0.0.1:{self.server.server_address[1]}", "token": SecretStr("s3cret"),
                                  "timeout_s": 2.0, **over}
        return RecognizerClient(RecognizerSettings(**values))


@pytest.fixture
def asr_stub():
    s = ASRStub()
    yield s
    s.server.shutdown()
    s.server.server_close()


def arun(client: RecognizerClient, expected: list[str] | None = None) -> RecognizeOut:
    return asyncio.run(client.recognize(b"RIFF....WAVE", expected))


def test_client_sends_token_wav_and_repeated_expected(asr_stub: ASRStub) -> None:
    out = arun(asr_stub.client(), ["물 좀 주세요", "예약하고 왔어요"])
    assert out.status == "heard" and out.engine == "whisper" and out.expected and out.expected.best == 1
    assert asr_stub.seen == [{"path": "/v1/recognize", "expected": ["물 좀 주세요", "예약하고 왔어요"], "bytes": 12,
                              "token": "s3cret", "type": "audio/wav"}]
    assert asyncio.run(asr_stub.client().health()) == "ready"


@pytest.mark.parametrize(
    "status,body,want",
    [
        (503, {"status": "abstain", "abstain": "busy"}, "busy"),
        (503, {"status": "abstain", "abstain": "loading"}, "unavailable"),
        (401, {"error": "unauthorized"}, "unavailable"),
        (500, {"status": "abstain", "abstain": "error"}, "unavailable"),
        (200, b"not json", "unavailable"),
        (200, {"status": "heard"}, "unavailable"),
        (200, {**WHISPER, "expected": {"verdict": "great", "distance": 0}}, "unavailable"),
        (200, {"status": "abstain", "abstain": "unclear"}, "unclear"),
        (200, {"status": "abstain", "abstain": "no_speech"}, "no_speech"),
    ],
)
def test_client_maps_every_reply(asr_stub: ASRStub, status: int, body: Any, want: str) -> None:
    asr_stub.status, asr_stub.body = status, body
    out = arun(asr_stub.client())
    assert out.status == "abstain" and out.abstain == want and out.engine == "whisper"


def test_client_without_url_or_token_does_not_call(asr_stub: ASRStub) -> None:
    assert arun(RecognizerClient(RecognizerSettings(_env_file=None))).abstain == "unavailable"
    n = len(asr_stub.seen)
    assert arun(asr_stub.client(token=None, token_file=Path("/nonexistent/x"))).abstain == "unavailable"
    assert len(asr_stub.seen) == n


def test_logs_hold_outcome_and_latency_only(asr_stub: ASRStub, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    arun(asr_stub.client(), ["예약하고 왔어요"])
    text = " ".join(r.getMessage() for r in caplog.records if r.name.startswith("liplab"))
    assert "outcome=heard:match" in text
    for leak in ("예약", "왔어요", "s3cret"):
        assert leak not in text
