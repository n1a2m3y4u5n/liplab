"""Overload behaviour: the scoring gate's wait limit, a scorer that is still loading, a database pool that ran dry."""
from __future__ import annotations

import asyncio
import io
import math
import struct
import wave

import pytest
from sqlalchemy.exc import TimeoutError as PoolTimeout

from conftest import API, Harness, User, make_settings
from liplab_api.errors import AppError
from liplab_api.security.concurrency import ScoringGate


def wav(seconds: float = 1.2) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(b"".join(struct.pack("<h", int(8000 * ((i // 40) % 2 * 2 - 1))) for i in range(int(16000 * seconds))))
    return buf.getvalue()


def test_gate_waits_a_little_then_says_busy() -> None:
    async def run() -> list[str]:
        gate = ScoringGate(workers=1, queue=3)
        out: list[str] = []

        async def hold() -> None:
            async with gate.slot():
                await asyncio.sleep(0.5)

        async def impatient() -> None:
            try:
                async with gate.slot(0.05):
                    out.append("ran")
            except AppError as exc:
                assert exc.headers["Retry-After"] == str(exc.extra["waitS"])  # the app shows "잠시 기다려요 n초"
                out.append(f"{exc.status}:{exc.extra['waitS']}")

        first = asyncio.create_task(hold())
        await asyncio.sleep(0.01)
        await impatient()
        await first
        assert gate.inside == 0  # a request that gave up leaves nothing behind
        await impatient()  # and the worker is free again
        return out

    # one request running (seeded 1.5 s a slot), this one second in line: ceil(2 x 1.5 + 0.5) = 4 s
    assert asyncio.run(run()) == ["503:4", "ran"]


def test_wait_estimate_follows_measured_slot_time() -> None:
    gate = ScoringGate(workers=2, queue=10, service_s=0.2)
    assert gate.wait_estimate_s(0) == 1  # nobody ahead: the floor
    assert gate.wait_estimate_s(9) == math.ceil(4 * 0.2 + 0.5)
    for _ in range(40):
        gate._observe(1.0)  # scoring got slower: the hint follows
    assert gate.wait_estimate_s(9) == math.ceil(4 * gate.service_s + 0.5) and gate.service_s > 0.95
    assert gate.wait_estimate_s(10_000) == 30  # capped


def test_full_queue_is_503_at_once() -> None:
    async def run() -> int:
        gate = ScoringGate(workers=1, queue=0)
        async with gate.slot():
            with pytest.raises(AppError) as e:
                async with gate.slot(5):
                    pass
        return e.value.status

    assert asyncio.run(run()) == 503


class Scorer:
    def __init__(self, state: str) -> None:
        self.state = state
        self.scored = 0

    async def health(self) -> str:
        return self.state

    async def score(self, data: bytes, text: str):
        from liplab_api.modules.speaking.schemas import ScorerOut

        self.scored += 1
        return ScorerOut(status="abstain", abstain="no_speech")


def _check(user: User, lid: str):
    return user.request("POST", f"/learners/{lid}/speaking/check?text=" + "안녕하세요.", content=wav(), headers={"Content-Type": "audio/wav"})


def test_loading_scorer_gets_a_short_wait_then_no_reference_score(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, scorer_ready_wait_s=0.3))
    h = harness_factory
    u = User(h)
    assert u.signup().status_code == 201
    lid = u.learner_id()
    u.grant("health_data", lid)
    scorer = Scorer("loading")
    h.client.app.state.speaking_scorer = scorer
    r = _check(u, lid)
    assert r.status_code == 200, r.text
    assert r.json()["scorer"] == {"status": "abstain", "abstain": "unavailable"} or r.json()["scorer"]["abstain"] == "unavailable"
    assert scorer.scored == 0  # nobody was sent to a scorer that cannot answer
    # the use that was reserved is given back
    assert h.sql("SELECT n FROM usage_counts") == [(0,)]
    h.client.app.state.scorer_health_cache = None
    scorer.state = "ready"
    assert _check(u, lid).json()["scorer"]["abstain"] == "no_speech" and scorer.scored == 1


def test_scorer_that_becomes_ready_during_the_wait_is_used(harness_factory: Harness) -> None:
    harness_factory.start(make_settings(harness_factory.db_path, scorer_ready_wait_s=3.0))
    h = harness_factory
    u = User(h)
    u.signup()
    lid = u.learner_id()
    u.grant("health_data", lid)
    scorer = Scorer("loading")
    h.client.app.state.speaking_scorer = scorer

    async def flip() -> None:
        await asyncio.sleep(0.6)
        scorer.state = "ready"

    h.client.portal.start_task_soon(flip)
    r = _check(u, lid)
    assert r.status_code == 200 and r.json()["scorer"]["abstain"] == "no_speech" and scorer.scored == 1


def test_database_pool_timeout_is_a_503_with_retry_after(h: Harness) -> None:
    def dry() -> None:
        raise PoolTimeout("QueuePool limit of size 20 overflow 20 reached, connection timed out")

    h.client.app.state.sessionmaker = dry
    r = h.client.get(API + "/learners", headers={"Authorization": "Bearer lpa1.00000000000000000000000000000000.1.x"})
    assert r.status_code == 503 and r.json()["code"] == "SERVER_BUSY" and r.headers["retry-after"] == "3"
