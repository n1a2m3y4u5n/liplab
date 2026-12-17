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
    high = dataclasses.replace(p, tau=1e9, refs=None)
    assert recheck.recheck(a, s, toks, text, phones, high) == []
    low = dataclasses.replace(p, tau=-1e9, refs=None)
    out = recheck.recheck(a, s, toks, text, phones, low)
    assert len(out) == 1 and set(out[0]) == {"syllable", "token", "alt", "t0", "t1"}
    assert 0 <= out[0]["syllable"] < 7 and out[0]["token"] in toks
    # 대신 들린 소리: 같은 종류(첫소리·모음·받침)의 다른 소리
    assert out[0]["alt"] != out[0]["token"] and out[0]["alt"].split(":")[0] == out[0]["token"].split(":")[0]
    assert "score" not in str(out).lower()


def test_service_result_adds_recheck_only_when_scored_and_quiet_room():
    p = recheck.load_params()
    eng = FakeEngine(jamo.text_to_tokens("머리가 아파요."))
    r = service.score_wav(eng, wav_bytes(speech_like()), "머리가 아파요.", recheck_params=dataclasses.replace(p, tau=-1e9, refs=None))
    assert r["status"] == "scored" and isinstance(r["recheck"], list)
    r2 = service.score_wav(eng, wav_bytes(speech_like()), "머리가 아파요.")  # 꺼짐: 필드 없음
    assert "recheck" not in r2


def test_flag_default_on_and_off_values(monkeypatch):
    monkeypatch.delenv("LIPLAB_SCORER_RECHECK", raising=False)
    assert recheck.enabled()
    for v in ("0", "off", "False"):
        monkeypatch.setenv("LIPLAB_SCORER_RECHECK", v)
        assert not recheck.enabled()


def _refs_for(toks, n, tau, m=0.0):
    z = np.zeros(n, np.float32)
    return recheck.Refs("t", tau, 3.0, 1.0, 1.0, 0.5, {recheck.sentence_key(toks): (z + m, z + 1, z + m, z + 1)})


def test_v1_uses_sentence_reference_and_its_own_threshold():
    """기준표에 있는 문장은 v1 점수·표 문턱을 쓰고, 없거나 후보 수가 다르면 v0 그대로(응답 모양 같음)."""
    p = recheck.load_params()
    text = "머리가 아파요."
    toks = jamo.text_to_tokens(text)
    a, s = _random_lp(toks, seed=1), _random_lp(toks, seed=2)
    phones = [{"t0": 0.1 * i, "t1": 0.1 * i + 0.1} for i in range(sum(1 for t in toks if jamo.is_scorable(t)))]
    z0, cand = recheck.candidate_scores(a, s, toks, dataclasses.replace(p, refs=None))
    n = len(cand)
    hi = dataclasses.replace(p, tau=-1e9, refs=_refs_for(toks, n, 1e9))
    assert recheck.recheck(a, s, toks, text, phones, hi) == []  # 표 문턱이 v0 문턱보다 우선
    lo = dataclasses.replace(p, tau=1e9, refs=_refs_for(toks, n, -1e9))
    out = recheck.recheck(a, s, toks, text, phones, lo)
    assert len(out) == 1 and set(out[0]) == {"syllable", "token", "alt", "t0", "t1"}
    z1, _ = recheck.candidate_scores(a, s, toks, lo)
    assert z1.shape == z0.shape and not np.allclose(z1, z0)
    bad = dataclasses.replace(p, tau=1e9, refs=_refs_for(toks, n + 1, -1e9))  # 후보 수가 다르면 표를 안 씀
    assert recheck.recheck(a, s, toks, text, phones, bad) == []


def test_refs_file_matches_candidate_order_when_present():
    rf = recheck.load_refs()
    if rf is None:
        pytest.skip("기준표 없음")
    assert rf.tau > 0 and rf.c > 0 and len(rf.sentences) > 0
    for key, st in list(rf.sentences.items())[:5]:
        toks = key.split(" ")
        n = sum(len(recheck._POOL[t.split(":")[0]]) - 1 for t in toks if jamo.is_scorable(t))
        assert all(len(x) == n for x in st)


def test_scan_near_signal_only_for_table_sentences():
    """BAND 12-17: 기준표 문장에서 점수가 tau_mid 를 넘으면 글자를 안 짚어도 띠 상한 신호(near)."""
    p = recheck.load_params()
    text = "머리가 아파요."
    toks = jamo.text_to_tokens(text)
    a, s = _random_lp(toks, seed=1), _random_lp(toks, seed=2)
    phones = [{"t0": 0.1 * i, "t1": 0.1 * i + 0.1} for i in range(sum(1 for t in toks if jamo.is_scorable(t)))]
    n = len(recheck.candidate_scores(a, s, toks, dataclasses.replace(p, refs=None))[1])
    rf = dataclasses.replace(_refs_for(toks, n, 1e9), tau_mid=-1e9)
    out, near = recheck.scan(a, s, toks, text, phones, dataclasses.replace(p, refs=rf))
    assert out == [] and near is True
    out, near = recheck.scan(a, s, toks, text, phones, dataclasses.replace(p, refs=None, tau=1e9))
    assert out == [] and near is False


def test_v2_used_only_with_new_model_and_falls_back_to_v1():
    """SCORER3: 기준표 v2 와 세 번째 모델 lp 가 있으면 v2 점수·문턱, lp 가 없으면 v1 그대로(같은 후보 순서)."""
    p = recheck.load_params()
    text = "머리가 아파요."
    toks = jamo.text_to_tokens(text)
    a, s, nl = _random_lp(toks, seed=1), _random_lp(toks, seed=2), _random_lp(toks, T=90, seed=3)
    n = len(recheck.candidate_scores(a, s, toks, dataclasses.replace(p, refs=None))[1])
    z0 = np.zeros(n, np.float32)
    v2 = recheck.RefsV2(tau=1e9, tau_mid=-1e9, w_old=0.5, w_new=2.0, beta=0.5, sentences={recheck.sentence_key(toks): (z0, z0 + 1)})
    rf = dataclasses.replace(_refs_for(toks, n, -1e9), tau_mid=1e9, v2=v2)
    pp = dataclasses.replace(p, refs=rf)
    phones = [{"t0": 0.1 * i, "t1": 0.1 * i + 0.1} for i in range(sum(1 for t in toks if jamo.is_scorable(t)))]
    out1, near1 = recheck.scan(a, s, toks, text, phones, pp)          # v1: 문턱 -1e9 → 짚음, near 없음
    out2, near2 = recheck.scan(a, s, toks, text, phones, pp, nl)      # v2: 문턱 1e9 → 안 짚음, tau_mid -1e9 → near
    assert out1 and near1 is False
    assert out2 == [] and near2 is True
    z1, c1 = recheck.candidate_scores(a, s, toks, pp)
    z2, c2 = recheck.candidate_scores(a, s, toks, pp, nl)
    assert c1 == c2 and not np.allclose(z1, z2)


def test_refs_file_has_v2_for_every_sentence():
    rf = recheck.load_refs()
    assert rf is not None and rf.v2 is not None and set(rf.v2.sentences) == set(rf.sentences)
    assert all(len(rf.v2.sentences[k][0]) == len(rf.sentences[k][0]) for k in rf.sentences)
