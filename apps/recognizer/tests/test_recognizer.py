"""match.py (text side), service.py (one request, the pool) and server.py (token, media type, size, busy, no text in logs)."""
from __future__ import annotations

import http.client
import json
import logging
import threading
from urllib.parse import quote

import numpy as np
import pytest

from conftest import FakeEngine, speech_like, wav_bytes
from liplab_recognizer import match, server, service

SENT = "예약하고 왔어요"


# ── match ────────────────────────────────────────────────────────────────────────────────────────────────────────
def test_norm_keeps_only_hangul_syllables():
    assert match.norm("예약 하고, 왔어요! 3 abc") == "예약하고왔어요"
    assert match.dist("예약하고 왔어요.", "예약 하고 왔어요") == 0.0
    assert match.dist("가", "나") == 1.0


def test_clean_expected_dedups_caps_and_drops_non_hangul():
    got = match.clean_expected(["  물  좀   주세요 ", "물 좀 주세요", "123", "", "a", "가" * 200] + ["다%d" % i + "라" for i in range(10)])
    assert got[0] == "물 좀 주세요" and "123" not in got and len(got) == match.MAX_EXPECTED
    assert all(len(t) <= match.MAX_EXPECTED_CHARS for t in got)


@pytest.mark.parametrize(
    "free,primed,want",
    [
        (SENT, SENT, "match"),
        ("예약하고 와써요", SENT, "match"),            # heard roughly, primed reading equals the expected
        ("예약하고 왔어요", "예약하고 왔어요", "match"),
        ("병원에 가요", "병원에 가요", "differ"),        # clearly another sentence
        ("병원에 가요", SENT, "unsure"),                 # the primed reading echoes the expected sentence but the free one says otherwise
    ],
)
def test_two_pass_verdict(free, primed, want):
    r = match.judge(free, primed, [SENT])
    assert r["verdict"] == want, r


def test_both_readings_agreeing_on_a_one_syllable_difference_is_not_a_match():
    # "머리가 아파요" said, "다리가 아파요" expected: free and primed both hear 머리 → the audio supports the difference
    assert match.judge("머리가 아파요", "머리가 아파요", ["다리가 아파요"])["verdict"] == "unsure"
    # a noisy free reading that the context repaired to one syllable off is still a match
    assert match.judge("다니가 아파오", "다리가 아파오", ["다리가 아파요"])["verdict"] == "unsure"  # short: needs an exact primed reading


def test_differ_has_no_best_and_candidates_are_in_order():
    r = match.judge("병원에 가요", "병원에 가요", ["물 좀 주세요", SENT])
    assert r["verdict"] == "differ" and r["best"] is None
    assert [c["index"] for c in r["candidates"]] == [0, 1]


def test_best_candidate_is_the_closest_one():
    r = match.judge(SENT, SENT, ["물 좀 주세요", SENT, "병원에 가요"])
    assert r["verdict"] == "match" and r["best"] == 1


def test_without_a_primed_reading_the_free_one_decides():
    assert match.judge(SENT, None, [SENT])["primedDistance"] is None
    assert match.judge("병원에 가요", None, [SENT])["verdict"] == "differ"


# ── service ──────────────────────────────────────────────────────────────────────────────────────────────────────
def test_no_expected_means_one_pass_and_no_verdict():
    eng = FakeEngine(SENT)
    r = service.recognize_wav(eng, wav_bytes(speech_like()))
    assert r["status"] == "heard" and r["expected"] is None and r["timing"]["passes"] == 1 and eng.calls == [None]
    assert r["heard"]["text"] == SENT and r["heard"]["form"] == "spelled" and r["heard"]["syllables"] == 7


def test_expected_means_a_second_pass_with_the_candidates_as_context():
    eng = FakeEngine("예약하고 와써요", SENT)
    r = service.recognize_wav(eng, wav_bytes(speech_like()), [SENT, "물 좀 주세요"])
    assert r["timing"]["passes"] == 2 and eng.calls == [None, f"{SENT} 물 좀 주세요"]
    assert r["expected"]["verdict"] == "match" and r["expected"]["best"] == 0
    assert r["heard"]["text"] == "예약하고 와써요"  # what is shown is the honest (free) reading, not the primed one


@pytest.mark.parametrize("audio,reason", [("silence", "no_speech"), ("junk", "bad_audio"), ("blip", "too_short")])
def test_unusable_audio_abstains_before_the_engine(audio, reason):
    eng = FakeEngine(SENT)
    data = {
        "silence": lambda: wav_bytes(np.zeros(32000, np.float32)),
        "junk": lambda: b"RIFF0000WAVEjunk" * 4,
        "blip": lambda: wav_bytes(np.concatenate([np.zeros(16000, np.float32), speech_like(0.18, 0, 0)[:2880], np.zeros(16000, np.float32)])),
    }[audio]()
    r = service.recognize_wav(eng, data, [SENT])
    assert r["status"] == "abstain" and r["abstain"] == reason and eng.calls == []


@pytest.mark.parametrize(
    "extra,text",
    [({}, ""), ({"compression_ratio": 5.0}, "굿굿굿굿굿굿굿굿"), ({"no_speech_prob": 0.9, "avg_logprob": -1.5}, "감사합니다")],
)
def test_hallucination_guards_give_unclear(extra, text):
    r = service.recognize_wav(FakeEngine(text, **extra), wav_bytes(speech_like()), [SENT])
    assert r["status"] == "abstain" and r["abstain"] == "unclear" and "heard" not in r


def test_result_never_carries_the_expected_sentence_text():
    r = service.recognize_wav(FakeEngine(SENT, SENT), wav_bytes(speech_like()), [SENT])
    assert "예약하고 왔어요" not in json.dumps({k: v for k, v in r.items() if k != "heard"}, ensure_ascii=False)


def test_pool_busy_and_counts():
    class Slow(FakeEngine):
        def __init__(self):
            super().__init__(SENT)
            self.gate = threading.Event()

        def transcribe(self, samples, prompt=None):
            self.gate.wait(5)
            return super().transcribe(samples, prompt)

    eng = Slow()
    pool = service.Pool(eng, workers=1, queue=0)
    out = {}
    th = threading.Thread(target=lambda: out.update(pool.submit(wav_bytes(speech_like()))))
    th.start()
    while pool.stats()["inFlight"] < 1:
        pass
    with pytest.raises(service.Busy):
        pool.submit(wav_bytes(speech_like()))
    eng.gate.set()
    th.join()
    assert out["status"] == "heard" and pool.stats()["counts"] == {"busy": 1, "heard": 1}
    pool.close()


# ── server ───────────────────────────────────────────────────────────────────────────────────────────────────────
@pytest.fixture
def srv():
    pool = service.Pool(FakeEngine("예약하고 와써요", SENT), workers=1, queue=1)
    s = server.RecognizerServer(0, "t0ken", pool, {"status": "ok", "version": "test"})
    threading.Thread(target=s.serve_forever, daemon=True).start()
    yield s
    s.shutdown()
    pool.close()


def call(s, method="POST", path="/v1/recognize", body=b"", headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", s.server_address[1], timeout=10)
    conn.request(method, path, body=body, headers=headers or {})
    r = conn.getresponse()
    data = json.loads(r.read() or b"{}")
    conn.close()
    return r.status, data


def ok_headers(**extra):
    return {"X-Recognizer-Token": "t0ken", "Content-Type": "audio/wav", **extra}


def test_binds_localhost_only_and_health(srv):
    assert srv.server_address[0] == "127.0.0.1"
    status, body = call(srv, "GET", "/health")
    assert status == 200 and body["ready"] is True and body["pool"]["capacity"] == 2


def test_round_trip_with_expected_sentences_and_logs_carry_no_text(srv, caplog):
    caplog.set_level(logging.INFO, logger="liplab.recognizer")
    path = f"/v1/recognize?expected={quote(SENT)}&expected={quote('물 좀 주세요')}"
    status, body = call(srv, path=path, body=wav_bytes(speech_like()), headers=ok_headers())
    assert status == 200 and body["status"] == "heard" and body["expected"]["verdict"] == "match" and body["expected"]["best"] == 0
    logs = " ".join(r.getMessage() for r in caplog.records)
    assert "outcome=heard:match" in logs
    for leak in ("예약", "와써요", "물", "%EC", "match\""):
        assert leak not in logs.replace("outcome=heard:match", "")


@pytest.mark.parametrize(
    "headers,want",
    [
        ({"X-Recognizer-Token": "wrong", "Content-Type": "audio/wav"}, 401),
        ({"Content-Type": "audio/wav"}, 401),
        ({"X-Recognizer-Token": "t0ken", "Content-Type": "application/json"}, 415),
    ],
)
def test_refusals(srv, headers, want):
    assert call(srv, body=b"RIFF", headers=headers)[0] == want


def test_too_large_and_unknown_paths(srv):
    conn = http.client.HTTPConnection("127.0.0.1", srv.server_address[1], timeout=10)
    conn.putrequest("POST", "/v1/recognize")
    for k, v in ok_headers(**{"Content-Length": str(server.MAX_BYTES + 1)}).items():
        conn.putheader(k, v)
    conn.endheaders()
    assert conn.getresponse().status == 413
    conn.close()
    assert call(srv, "GET", "/nope")[0] == 404
    assert call(srv, path="/v1/score", body=b"x", headers=ok_headers())[0] == 404


def test_token_resolution_dev_and_prod(tmp_path):
    f = tmp_path / "t"
    assert len(server.resolve_token({"LIPLAB_RECOGNIZER_TOKEN_FILE": str(f)})) > 20 and f.read_text().strip()
    assert server.resolve_token({"LIPLAB_RECOGNIZER_TOKEN": " abc "}) == "abc"
    with pytest.raises(SystemExit):
        server.resolve_token({"LIPLAB_ENV": "prod", "LIPLAB_RECOGNIZER_TOKEN_FILE": str(f)})
    with pytest.raises(SystemExit):
        server.resolve_token({"LIPLAB_RECOGNIZER_BIND": "0.0.0.0"})


def test_short_sentences_need_an_exact_primed_reading_and_twins_are_never_a_match():
    assert match.judge("다니가 아파오", "다리가 아파오", ["다리가 아파요"])["verdict"] == "unsure"  # one syllable off on a short sentence
    assert match.judge("다리가 아파요", "다리가 아파요", ["다리가 아파요"])["verdict"] == "match"
    twins = ["머리가 아파요", "다리가 아파요"]
    assert match.judge("머리가 아파요", "머리가 아파요", twins)["verdict"] == "unsure"
    assert match.judge("머리가 아파요", "머리가 아파요", ["머리가 아파요", "배가 많이 아파요"])["verdict"] == "match"
