"""참고 점수: the speaking route forwards to the local scorer inside the gate, and never errors because of it."""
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
from liplab_api.modules.speaking.schemas import ScorerOut
from liplab_api.modules.speaking.scorer_client import ScorerClient, ScorerSettings
from test_speaking import post_audio, wav

SENTENCE = "물 좀 주세요."

SCORED: dict[str, Any] = {
    "status": "scored",
    "band": "high",
    "therapist": {
        "raw": 81.8, "display": 88.0, "scale": "display-2026-09-25", "mdc95": 20.9, "calibratedValue": 88.0,
        "calibrated": False, "calibration": "placeholder-identity-0",
        "phones": [{"token": "o:ㅁ", "value": 0.91, "chip": 0.95, "t0": 0.5, "t1": 0.58, "silentH": False, "validated": False}],
    },
    "quality": {"snrDb": 34.2, "speechMs": 1400, "mismatch": 0.1, "noisy": False, "frames": 90, "blankRatio": 0.0},
    "scorerVersion": "0.1.0+18681947.e8340d58", "calibration": "placeholder-identity-0",
    "timing": {"inferMs": 180, "totalMs": 190},
    "futureField": "must not reach clients",
}


class FakeScorer:
    def __init__(self, result: ScorerOut | None = None, gate: Any = None) -> None:
        self.result = result or ScorerOut.model_validate(SCORED)
        self.calls: list[tuple[int, str]] = []
        self.gate = gate
        self.inside_gate: list[int] = []

    async def score(self, data: bytes, text: str) -> ScorerOut:
        self.calls.append((len(data), text))
        if self.gate is not None:
            self.inside_gate.append(self.gate.inside)
        return self.result


def check(u: User, lid: str, data: bytes, text: str | None):
    path = f"/learners/{lid}/speaking/check"
    params = {"text": text} if text is not None else None
    return u.request("POST", path, content=data, params=params, headers={"Content-Type": "audio/wav"})


def test_sentence_is_scored_inside_the_gate(h: Harness, user: User) -> None:
    fake = FakeScorer(gate=h.client.app.state.scoring_gate)
    h.client.app.state.speaking_scorer = fake
    lid = user.learner_id()
    data = wav()
    r = check(user, lid, data, f"  {SENTENCE} ")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["referenceOnly"] is True and body["durationMs"] == 1000
    sc = body["scorer"]
    assert sc["status"] == "scored" and sc["band"] == "high" and sc["abstain"] is None
    assert sc["therapist"]["calibrated"] is False and sc["therapist"]["mdc95"] == 20.9
    assert sc["therapist"]["phones"][0]["validated"] is False
    assert "futureField" not in json.dumps(body) and "frames" not in sc["quality"]
    assert fake.calls == [(len(data), SENTENCE)] and fake.inside_gate == [1]


def test_without_sentence_scorer_is_null(h: Harness, user: User) -> None:
    fake = FakeScorer()
    h.client.app.state.speaking_scorer = fake
    lid = user.learner_id()
    for text in (None, "", "   "):
        r = check(user, lid, wav(), text)
        assert r.status_code == 200 and r.json()["scorer"] is None
    assert fake.calls == []


def test_sentence_too_long_is_a_validation_error(h: Harness, user: User) -> None:
    h.client.app.state.speaking_scorer = FakeScorer()
    r = check(user, user.learner_id(), wav(), "가" * 81)
    assert r.status_code == 422 and r.json()["code"] == "VALIDATION_FAILED"


def test_invalid_audio_never_reaches_the_scorer(h: Harness, user: User) -> None:
    fake = FakeScorer()
    h.client.app.state.speaking_scorer = fake
    r = check(user, user.learner_id(), wav(rate=44100), SENTENCE)
    assert r.status_code == 422 and fake.calls == []


def test_scorer_down_is_an_abstention_not_an_error(h: Harness, user: User, tmp_path: Path) -> None:
    h.client.app.state.speaking_scorer = ScorerClient(
        ScorerSettings(_env_file=None, url="http://127.0.0.1:9", token=SecretStr("t"), timeout_s=1)
    )
    r = check(user, user.learner_id(), wav(), SENTENCE)
    assert r.status_code == 200, r.text
    assert r.json()["scorer"] == {
        "status": "abstain", "band": None, "score": None, "abstain": "unavailable", "therapist": None, "quality": None,
        "scorerVersion": None, "timing": None, "recheck": [], "heard": None,
    }


# -- the HTTP client against a stand-in scorer ----------------------------------------------------------------------
class Stub:
    def __init__(self) -> None:
        self.status = 200
        self.body: Any = SCORED
        self.delay = 0.0
        self.seen: list[dict[str, Any]] = []
        stub = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a: Any) -> None:
                return

            def do_POST(self) -> None:  # noqa: N802
                n = int(self.headers.get("Content-Length", "0"))
                data = self.rfile.read(n)
                url = urlsplit(self.path)
                stub.seen.append({"path": url.path, "text": parse_qs(url.query).get("text", [""])[0], "bytes": len(data),
                                  "token": self.headers.get("X-Scorer-Token"), "type": self.headers.get("Content-Type")})
                if stub.delay:
                    threading.Event().wait(stub.delay)
                raw = stub.body if isinstance(stub.body, bytes) else json.dumps(stub.body).encode()
                try:
                    self.send_response(stub.status)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(raw)))
                    self.end_headers()
                    self.wfile.write(raw)
                except OSError:
                    pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.server.server_address[1]}"

    def client(self, **over: Any) -> ScorerClient:
        values: dict[str, Any] = {"_env_file": None, "url": self.url, "token": SecretStr("s3cret"), "timeout_s": 2.0, **over}
        return ScorerClient(ScorerSettings(**values))


@pytest.fixture
def stub():
    s = Stub()
    yield s
    s.server.shutdown()
    s.server.server_close()


def run(client: ScorerClient, text: str = SENTENCE) -> ScorerOut:
    return asyncio.run(client.score(b"RIFF....WAVE", text))


def test_client_sends_token_text_and_wav(stub: Stub) -> None:
    out = run(stub.client())
    assert out.status == "scored" and out.band == "high" and out.therapist and out.therapist.raw == 81.8
    assert stub.seen == [{"path": "/v1/score", "text": SENTENCE, "bytes": 12, "token": "s3cret", "type": "audio/wav"}]


@pytest.mark.parametrize(
    "status,body,want",
    [
        (503, {"status": "abstain", "abstain": "busy"}, "busy"),
        (503, {"status": "abstain", "abstain": "loading"}, "unavailable"),
        (401, {"error": "unauthorized"}, "unavailable"),
        (500, {"status": "abstain", "abstain": "error"}, "unavailable"),
        (200, b"not json", "unavailable"),
        (200, ["a list"], "unavailable"),
        (200, {"status": "abstain", "abstain": "something_new"}, "unavailable"),
        (200, {"status": "scored"}, "unavailable"),
        (200, {**SCORED, "band": "excellent"}, "unavailable"),
        (200, {"status": "abstain", "abstain": "low_snr", "quality": {"snrDb": 6.0}}, "low_snr"),
        (200, {"status": "abstain", "abstain": "mismatch"}, "mismatch"),
    ],
)
def test_client_maps_every_reply(stub: Stub, status: int, body: Any, want: str) -> None:
    stub.status, stub.body = status, body
    out = run(stub.client())
    assert out.status == "abstain" and out.abstain == want


def test_client_gives_up_quickly(stub: Stub) -> None:
    stub.delay = 1.5
    out = run(stub.client(timeout_s=0.3))
    assert out.abstain == "unavailable"


def test_token_from_dev_file_or_none(stub: Stub, tmp_path: Path) -> None:
    f = tmp_path / "scorer.token"
    f.write_text("s3cret\n", encoding="ascii")
    assert run(stub.client(token=None, token_file=f)).status == "scored"
    assert stub.seen[-1]["token"] == "s3cret"
    n = len(stub.seen)
    assert run(stub.client(token=None, token_file=tmp_path / "missing")).abstain == "unavailable"
    assert len(stub.seen) == n  # no token: no request at all


def test_logs_hold_outcome_and_latency_only(stub: Stub, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="liplab.speaking")
    run(stub.client())
    stub.status, stub.body = 200, {"status": "abstain", "abstain": "mismatch"}
    run(stub.client())
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "outcome=scored" in text and "outcome=abstain:mismatch" in text
    for leak in ("물", "s3cret", "81.8", "88.0", "high"):
        assert leak not in text


# ---- metering (06-monetization: speaking.precise_scores_per_day) ---------------------------------------------------
def test_only_scores_count_toward_the_daily_quota(h: Harness, user: User) -> None:
    lid = user.learner_id()
    h.client.app.state.speaking_scorer = FakeScorer()
    assert check(user, lid, wav(), SENTENCE).status_code == 200
    h.client.app.state.speaking_scorer = FakeScorer(ScorerOut.model_validate({"status": "abstain", "abstain": "mismatch"}))
    assert check(user, lid, wav(), SENTENCE).status_code == 200  # an abstention is free
    assert check(user, lid, wav(), None).status_code == 200  # the graph alone is never metered
    assert [tuple(r) for r in h.sql("SELECT feature, n FROM usage_counts")] == [("speaking.precise_scores_per_day", 1)]


def test_basic_plan_stops_at_the_daily_reference_scores(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False)
    u = User(h)
    u.signup()
    lid = u.learner_id()
    h.client.app.state.speaking_scorer = FakeScorer()
    for _ in range(5):  # basic: 5 a day
        assert check(u, lid, wav(), SENTENCE).status_code == 200
    r = check(u, lid, wav(), SENTENCE)
    assert r.status_code == 403 and r.json()["code"] == "QUOTA_EXCEEDED" and r.json()["feature"] == "speaking.precise_scores_per_day"
    assert check(u, lid, wav(), None).status_code == 200  # the graph stays free
