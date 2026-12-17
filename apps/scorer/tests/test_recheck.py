"""'다시 들어 볼 소리' 신호(결정 0030): 글자 번호 맞춤, 문턱, 점수 숫자가 없는 응답 모양."""
import dataclasses

import numpy as np
import pytest
import torch

from conftest import FakeEngine, speech_like, wav_bytes
from liplab_scorer import jamo, recheck, service

SENTENCES = ["머리가 아파요.", "밥을 먹었어요.", "다시 한번 말해 주시겠어요?", "이 약은 언제 먹어요?", "많이 좋아졌어요"]


@pytest.mark.parametrize("text", SENTENCES)
def test_every_token_maps_to_a_syllable(text):
    toks = jamo.text_to_tokens(text)
    idx = jamo.token_syllable_index(text)
    assert len(idx) == len(toks)
    n = sum(1 for c in text if "가" <= c <= "힣")
    assert all((i == -1) == (t == jamo.WORD_DELIM) for i, t in zip(idx, toks))
    real = [i for i in idx if i >= 0]
    assert real == sorted(real) and real[0] == 0 and real[-1] == n - 1


def test_params_load_and_have_a_strict_threshold():
    p = recheck.load_params()
    assert p is not None and p.version.startswith("recheck-v0") and len(p.mu) == 14 and len(p.p) == 15 and len(p.null) > 100


def _random_lp(toks, T=120, seed=0):
    g = torch.Generator().manual_seed(seed)
    return torch.log_softmax(torch.randn(T, jamo.VOCAB_SIZE, generator=g) * 2, dim=-1)


def test_signal_is_empty_above_threshold_and_has_no_score_when_low():
    p = recheck.load_params()
    text = "머리가 아파요."
    toks = jamo.text_to_tokens(text)
    a, s = _random_lp(toks, seed=1), _random_lp(toks, seed=2)
    phones = [{"t0": 0.1 * i, "t1": 0.1 * i + 0.1} for i in range(sum(1 for t in toks if jamo.is_scorable(t)))]
    high = dataclasses.replace(p, tau=1e9)
    assert recheck.recheck(a, s, toks, text, phones, high) == []
    low = dataclasses.replace(p, tau=-1e9)
    out = recheck.recheck(a, s, toks, text, phones, low)
    assert len(out) == 1 and set(out[0]) == {"syllable", "token", "alt", "t0", "t1"}
    assert 0 <= out[0]["syllable"] < 7 and out[0]["token"] in toks
    # 대신 들린 소리: 같은 종류(첫소리·모음·받침)의 다른 소리
    assert out[0]["alt"] != out[0]["token"] and out[0]["alt"].split(":")[0] == out[0]["token"].split(":")[0]
    assert "score" not in str(out).lower()


def test_service_result_adds_recheck_only_when_scored_and_quiet_room():
    p = recheck.load_params()
    eng = FakeEngine(jamo.text_to_tokens("머리가 아파요."))
    r = service.score_wav(eng, wav_bytes(speech_like()), "머리가 아파요.", recheck_params=dataclasses.replace(p, tau=-1e9))
    assert r["status"] == "scored" and isinstance(r["recheck"], list)
    r2 = service.score_wav(eng, wav_bytes(speech_like()), "머리가 아파요.")  # 꺼짐: 필드 없음
    assert "recheck" not in r2


def test_flag_default_on_and_off_values(monkeypatch):
    monkeypatch.delenv("LIPLAB_SCORER_RECHECK", raising=False)
    assert recheck.enabled()
    for v in ("0", "off", "False"):
        monkeypatch.setenv("LIPLAB_SCORER_RECHECK", v)
        assert not recheck.enabled()
