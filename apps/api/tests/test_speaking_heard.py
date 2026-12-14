"""'이렇게 들렸어요': POST /speaking/heard (no target sentence) and the ``heard`` field on /speaking/check."""
from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

import pytest

from conftest import Harness, User
from liplab_api.modules.speaking.schemas import RecognizeOut, ScorerOut
from test_speaking import wav
from test_speaking_scorer import SCORED, Stub, stub  # noqa: F401  (stub is a fixture)

HEARD = {"text": "바블 머거요", "syllables": 5, "dropped": 0, "confidence": 0.82, "form": "pronounced"}
RECOGNIZED: dict[str, Any] = {
    "status": "heard", "heard": HEARD, "quality": {"snrDb": 33.0, "speechMs": 1500, "noisy": False, "frames": 80},
    "scorerVersion": "x", "timing": {"inferMs": 360, "totalMs": 380}, "futureField": "must not reach clients",
}


class FakeRecognizer:
    def __init__(self, result: RecognizeOut | None = None, gate: Any = None) -> None:
        self.result = result or RecognizeOut.model_validate(RECOGNIZED)
        self.calls: list[int] = []
        self.gate = gate
        self.inside_gate: list[int] = []

    async def recognize(self, data: bytes) -> RecognizeOut:
        self.calls.append(len(data))
        if self.gate is not None:
            self.inside_gate.append(self.gate.inside)
        return self.result


def heard_call(u: User, lid: str, data: bytes, ctype: str = "audio/wav"):
    return u.request("POST", f"/learners/{lid}/speaking/heard", content=data, headers={"Content-Type": ctype})


def test_heard_route_returns_the_reading_inside_the_gate(h: Harness, user: User) -> None:
    fake = FakeRecognizer(gate=h.client.app.state.scoring_gate)
    h.client.app.state.speaking_scorer = fake
    data = wav()
    r = heard_call(user, user.learner_id(), data)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["durationMs"] == 1000 and body["clipped"] is False
    rec = body["recognition"]
    assert rec["status"] == "heard" and rec["heard"] == HEARD and rec["abstain"] is None
    assert "futureField" not in json.dumps(body) and "frames" not in rec["quality"]
    assert fake.calls == [len(data)] and fake.inside_gate == [1]


def test_heard_route_validates_audio_and_media_type(h: Harness, user: User) -> None:
    fake = FakeRecognizer()
    h.client.app.state.speaking_scorer = fake
    lid = user.learner_id()
    assert heard_call(user, lid, wav(rate=44100)).status_code == 422
    phone = User(h, email=user.email, client_kind="ios")
    phone.login()
    assert heard_call(phone, lid, wav(), ctype="application/octet-stream").status_code == 415
    assert fake.calls == []


def test_heard_route_is_the_owners_only(h: Harness, user: User) -> None:
    h.client.app.state.speaking_scorer = FakeRecognizer()
    other = User(h)
    other.signup()
    assert heard_call(other, user.learner_id(), wav()).status_code == 404


def test_heard_route_needs_login(h: Harness, user: User) -> None:
    lid = user.learner_id()
    r = h.client.post(f"/api/v1/learners/{lid}/speaking/heard", content=wav(), headers={"Content-Type": "audio/wav"})
    assert r.status_code == 401


def test_scorer_down_is_an_abstention_not_an_error(h: Harness, user: User) -> None:
    from pydantic import SecretStr
    from liplab_api.modules.speaking.scorer_client import ScorerClient, ScorerSettings

    h.client.app.state.speaking_scorer = ScorerClient(
        ScorerSettings(_env_file=None, url="http://127.0.0.1:9", token=SecretStr("t"), timeout_s=1)
    )
    r = heard_call(user, user.learner_id(), wav())
    assert r.status_code == 200, r.text
    assert r.json()["recognition"]["status"] == "abstain" and r.json()["recognition"]["abstain"] == "unavailable"


def test_check_carries_heard_and_drops_unknown_fields(h: Harness, user: User) -> None:
    class Fake:
        async def score(self, data: bytes, text: str) -> ScorerOut:
            return ScorerOut.model_validate({**SCORED, "heard": HEARD})

    h.client.app.state.speaking_scorer = Fake()
    r = user.request("POST", f"/learners/{user.learner_id()}/speaking/check", content=wav(), params={"text": "밥을 먹어요"},
                     headers={"Content-Type": "audio/wav"})
    assert r.status_code == 200 and r.json()["scorer"]["heard"] == HEARD


def run(client, data: bytes = b"RIFF....WAVE") -> RecognizeOut:
    return asyncio.run(client.recognize(data))


def test_client_sends_token_and_wav_to_recognize(stub: Stub) -> None:  # noqa: F811
    stub.body = RECOGNIZED
    out = run(stub.client())
    assert out.status == "heard" and out.heard and out.heard.text == "바블 머거요" and out.heard.confidence == 0.82
    assert stub.seen == [{"path": "/v1/recognize", "text": "", "bytes": 12, "token": "s3cret", "type": "audio/wav"}]


@pytest.mark.parametrize(
    "status,body,want",
    [
        (503, {"status": "abstain", "abstain": "busy"}, "busy"),
        (503, {"status": "abstain", "abstain": "loading"}, "unavailable"),
        (404, {"error": "not_found"}, "unavailable"),  # a scorer from before /v1/recognize
        (401, {"error": "unauthorized"}, "unavailable"),
        (200, b"not json", "unavailable"),
        (200, {"status": "heard"}, "unavailable"),  # heard without a reading
        (200, {"status": "heard", "heard": {**HEARD, "confidence": 1.5}}, "unavailable"),
        (200, {"status": "abstain", "abstain": "no_speech"}, "no_speech"),
        (200, {"status": "abstain", "abstain": "too_short"}, "too_short"),
    ],
)
def test_client_maps_every_recognize_reply(stub: Stub, status: int, body: Any, want: str) -> None:  # noqa: F811
    stub.status, stub.body = status, body
    out = run(stub.client())
    assert out.status == "abstain" and out.abstain == want


def test_logs_hold_outcome_and_latency_only_never_the_text(stub: Stub, caplog: pytest.LogCaptureFixture) -> None:  # noqa: F811
    caplog.set_level(logging.DEBUG)
    stub.body = RECOGNIZED
    run(stub.client())
    text = " ".join(r.getMessage() for r in caplog.records if r.name.startswith("liplab"))
    assert "outcome=heard" in text
    for leak in ("바블", "머거요", "s3cret", "0.82"):
        assert leak not in text
