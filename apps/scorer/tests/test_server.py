"""The localhost HTTP front: token, media type, size, busy, and nothing about the request in the logs."""
import http.client
import json
import logging
import threading
from urllib.parse import quote

import pytest

from conftest import FakeEngine, speech_like, wav_bytes
from liplab_scorer import jamo, server, service

TEXT = "물 좀 주세요."


@pytest.fixture
def srv():
    pool = service.Pool(FakeEngine(jamo.text_to_tokens(TEXT)), workers=1, queue=1)
    s = server.ScorerServer(0, "t0ken", pool, {"status": "ok", "version": "test"})
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield s
    s.shutdown()
    pool.close()


def call(s, method="POST", path=None, body=b"", headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", s.server_address[1], timeout=10)
    conn.request(method, path or f"/v1/score?text={quote(TEXT)}", body=body, headers=headers or {})
    r = conn.getresponse()
    data = json.loads(r.read() or b"{}")
    conn.close()
    return r.status, data


def ok_headers(**extra):
    return {"X-Scorer-Token": "t0ken", "Content-Type": "audio/wav", **extra}


def test_binds_localhost_only(srv):
    assert srv.server_address[0] == "127.0.0.1"


def test_health(srv):
    status, body = call(srv, "GET", "/health")
    assert status == 200 and body["ready"] is True and body["pool"]["capacity"] == 2


def test_score_round_trip(srv, caplog):
    caplog.set_level(logging.INFO, logger="liplab.scorer")
    status, body = call(srv, body=wav_bytes(speech_like()), headers=ok_headers())
    assert status == 200 and body["status"] == "scored"
    logs = " ".join(r.getMessage() for r in caplog.records)
    assert "outcome=scored" in logs
    assert "물" not in logs and "%EB" not in logs and "raw" not in logs and "band" not in logs


def test_recognize_round_trip_and_logs_carry_no_text(srv, caplog):
    caplog.set_level(logging.INFO, logger="liplab.scorer")
    status, body = call(srv, path="/v1/recognize", body=wav_bytes(speech_like()), headers=ok_headers())
    assert status == 200 and body["status"] == "heard" and body["heard"]["text"]
    logs = " ".join(r.getMessage() for r in caplog.records)
    assert "outcome=heard" in logs and body["heard"]["text"] not in logs


def test_recognize_needs_the_token(srv):
    assert call(srv, path="/v1/recognize", body=b"RIFF", headers={"Content-Type": "audio/wav"})[0] == 401


@pytest.mark.parametrize(
    "headers,want",
    [
        ({"X-Scorer-Token": "wrong", "Content-Type": "audio/wav"}, 401),
        ({"Content-Type": "audio/wav"}, 401),
        ({"X-Scorer-Token": "t0ken", "Content-Type": "application/json"}, 415),
    ],
)
def test_refusals(srv, headers, want):
    assert call(srv, body=b"RIFF", headers=headers)[0] == want


def test_too_large_is_refused_before_reading(srv):
    conn = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=10)
    conn.putrequest("POST", "/v1/score?text=x")
    for k, v in {**ok_headers(), "Content-Length": str(2 * 1024 * 1024)}.items():
        conn.putheader(k, v)
    conn.endheaders()
    r = conn.getresponse()
    assert r.status == 413
    conn.close()


def test_unknown_path(srv):
    assert call(srv, "GET", "/v1/score")[0] == 404
    assert call(srv, "POST", "/v2/x", headers=ok_headers())[0] == 404


def test_loading_answers_503(srv):
    pool, srv.pool = srv.pool, None
    try:
        status, body = call(srv, body=wav_bytes(speech_like()), headers=ok_headers())
        assert status == 503 and body["abstain"] == "loading"
        assert call(srv, "GET", "/health")[1]["ready"] is False
    finally:
        srv.pool = pool


def test_dev_token_file(tmp_path):
    env = {"LIPLAB_SCORER_TOKEN_FILE": str(tmp_path / "t")}
    first = server.resolve_token(env)
    assert len(first) >= 32 and server.resolve_token(env) == first
    assert server.resolve_token({"LIPLAB_SCORER_TOKEN": "x" * 40}) == "x" * 40
    with pytest.raises(SystemExit):
        server.resolve_token({"LIPLAB_ENV": "prod"})


def test_separate_machine_needs_a_token_and_can_bind_elsewhere(tmp_path):
    env = {"LIPLAB_SCORER_BIND": "10.0.0.5", "LIPLAB_SCORER_TOKEN_FILE": str(tmp_path / "t")}
    with pytest.raises(SystemExit):  # a scorer that listens beyond localhost never invents its own token
        server.resolve_token(env)
    assert server.resolve_token({**env, "LIPLAB_SCORER_TOKEN": "y" * 40}) == "y" * 40
    cfg = server.Config.from_env({"LIPLAB_SCORER_BIND": "::", "LIPLAB_SCORER_TOKEN": "y" * 40})
    assert cfg.bind == "::" and server.Config.from_env({"LIPLAB_SCORER_TOKEN": "y" * 40}).bind == "127.0.0.1"


def test_ipv6_bind_for_a_private_network():
    try:
        s = server.ScorerServer(0, "t", None, {"status": "loading"}, host="::1")
    except OSError:
        pytest.skip("no IPv6 loopback here")
    try:
        assert s.address_family.name == "AF_INET6"
    finally:
        s.server_close()


def test_warm_up_runs_the_whole_path_and_survives_noise_that_cannot_align():
    from liplab_scorer import calibration
    from liplab_scorer.__main__ import warm_up

    calls = []

    class Engine:
        def log_probs(self, normalized):
            calls.append(len(normalized))
            import torch

            frames = max(2, len(normalized) // 320)
            lp = torch.log_softmax(torch.zeros(frames, len(jamo.VOCAB)), dim=-1)
            return lp, lp

    warm_up(Engine(), calibration.PLACEHOLDER, workers=2)
    assert len(calls) == 6 and calls[0] < calls[-1]  # three lengths, once per worker
