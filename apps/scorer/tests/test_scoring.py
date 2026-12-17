"""D-GOP scoring and abstention on synthetic log-probabilities (old test_dgop.py / test_dgop_acoustic.py)."""
import pytest
import torch

from conftest import peaky_log_probs
from liplab_scorer import calibration as C
from liplab_scorer import jamo, scoring

TEXT = "머리가 아파요"
TOKENS = jamo.text_to_tokens(TEXT)
IDS = [jamo.VOCAB[t] for t in TOKENS]


def test_clean_alignment_scores_high_and_hides_sounds():
    lp = peaky_log_probs(IDS, 60)
    r = scoring.score_log_probs(TOKENS, lp, lp.clone())
    assert r["status"] == "scored" and r["band"] == "high"
    th = r["therapist"]
    assert th["raw"] > 99 and th["display"] == pytest.approx(C.to_display(th["raw"]))
    assert th["calibrated"] is False and th["calibration"] == "placeholder-identity-0" and th["mdc95"] == 20.9
    scorable = [t for t in TOKENS if jamo.is_scorable(t)]
    assert [p["token"] for p in th["phones"]] == scorable
    assert all(p["validated"] is False for p in th["phones"])  # no sound is validated: learner sees none
    assert r["quality"]["mismatch"] == 0 and r["quality"]["blankRatio"] == 0


def test_scorer_not_aligner_gives_the_score():
    """The aligner finds where, the scorer says how well (old 2-model contract)."""
    a = peaky_log_probs(IDS, 60)
    flat = torch.log_softmax(torch.zeros_like(a), dim=-1)
    r = scoring.score_log_probs(TOKENS, a, flat)
    assert r["status"] == "scored" and r["band"] == "low"
    assert r["therapist"]["raw"] == pytest.approx(100 / jamo.VOCAB_SIZE, abs=0.1)


def test_span_mean_not_merged_for_repeated_tokens():
    toks = ["n:ㅏ", "o:ㄴ", "n:ㅏ"]  # 아나: ㅏ twice
    ids = [jamo.VOCAB[t] for t in toks]
    lp = peaky_log_probs(ids, 20)
    r = scoring.score_log_probs(toks, lp, lp.clone())
    spans = [(p["t0"], p["t1"]) for p in r["therapist"]["phones"]]
    assert spans[0][1] <= spans[1][0] <= spans[2][0]
    assert all(p["value"] > 0.99 for p in r["therapist"]["phones"])


def test_offset_moves_times_to_the_original_recording():
    lp = peaky_log_probs(IDS, 60)
    a = scoring.score_log_probs(TOKENS, lp, lp.clone(), offset_s=0.0)["therapist"]["phones"]
    b = scoring.score_log_probs(TOKENS, lp, lp.clone(), offset_s=0.5)["therapist"]["phones"]
    assert b[0]["t0"] == pytest.approx(a[0]["t0"] + 0.5)


def test_alignment_failure_abstains():
    lp = peaky_log_probs(IDS[:3], 6)  # far fewer frames than tokens
    r = scoring.score_log_probs(TOKENS, lp, lp.clone())
    assert r == {"status": "abstain", "abstain": "alignment", "quality": r["quality"]}


def test_blank_dominated_alignment_abstains():
    """Targets forced onto frames where the aligner hears nothing but blank → abstain, not a low score."""
    lp = torch.log_softmax(torch.tensor([[8.0] + [0.0] * (jamo.VOCAB_SIZE - 1)] * 80), dim=-1)
    r = scoring.score_log_probs(TOKENS, lp, lp.clone())
    assert r["status"] == "abstain" and r["abstain"] == "alignment"
    assert r["quality"]["blankRatio"] > 0.4


def test_other_sentence_abstains_as_mismatch():
    other = jamo.text_to_tokens("카드로 계산할게요")
    lp = peaky_log_probs([jamo.VOCAB[t] for t in other], 80)
    r = scoring.score_log_probs(TOKENS, lp, lp.clone())
    assert r["status"] == "abstain" and r["abstain"] in ("mismatch", "alignment")
    assert r["quality"]["mismatch"] > scoring.MAX_MISMATCH


def test_greedy_and_edit_distance():
    lp = peaky_log_probs([5, 5, 7], 12)
    assert scoring.greedy_tokens(lp) == [5, 5, 7]
    assert scoring.edit_distance([1, 2, 3], [1, 3]) == 1 and scoring.edit_distance([], [1, 2]) == 2


@pytest.mark.parametrize(
    "speech,active,snr,syl,want",
    [
        (1.5, 1.2, None, 5, "no_speech"),
        (1.5, 0.05, 30.0, 5, "no_speech"),
        (12.5, 10.0, 30.0, 5, "too_long"),
        (0.3, 0.3, 30.0, 5, "too_short"),
        (0.15, 0.15, 30.0, 2, "too_short"),  # 낱말도 0.2 s 아래는 보류
        (0.3, 0.3, 30.0, 2, None),  # 두 글자 낱말 0.3 s 는 읽은 것(SCORER 12-17)
        (0.3, 0.3, 30.0, 0, "too_short"),  # 글 없는 인식은 예전 문턱
        (0.9, 0.8, 30.0, 14, "too_short"),  # 14 syllables in 0.9 s is not a reading
        (1.5, 1.2, 8.0, 5, "low_snr"),
        (1.5, 1.2, 25.0, 5, None),
    ],
)
def test_pre_inference_abstain(speech, active, snr, syl, want):
    assert scoring.pre_inference_abstain(speech, active, snr, syl) == want


def test_display_anchors_match_the_2026_09_25_fit():
    for raw, disp in ((86.0, 90.0), (54.5, 72.0), (30.35, 58.0), (8.15, 40.0)):
        assert C.to_display(raw) == pytest.approx(disp, abs=0.05)
    assert C.to_display(0) == 0 and C.to_display(100) < 100  # 100 is not reachable (old decision, no "perfect")
    xs = [C.to_display(r) for r in range(0, 101, 5)]
    assert xs == sorted(xs)


def test_placeholder_is_identity_and_flagged():
    t = C.PLACEHOLDER
    assert t.fitted is False and t.version.startswith("placeholder")
    assert [t(x) for x in (0, 37.5, 64.9, 100)] == [0, 37.5, 64.9, 100]
    assert (t.band(49.9), t.band(50), t.band(64.9), t.band(65)) == ("low", "mid", "mid", "high")


def test_isotonic_fit_is_monotone_and_used_when_given():
    xs = [10, 20, 30, 40, 50, 60, 70, 80]
    ys = [0, 0, 1, 0, 1, 1, 0, 1]  # SLP accept (1) / not (0)
    t = C.fit_isotonic(xs, ys, version="slp-test", low=0.4, high=0.7, source="test")
    vals = [t(x) for x in range(0, 101, 5)]
    assert vals == sorted(vals) and t.fitted
    lp = peaky_log_probs(IDS, 60)
    r = scoring.score_log_probs(TOKENS, lp, lp.clone(), table=t)
    assert r["therapist"]["calibrated"] is True and r["therapist"]["calibration"] == "slp-test"
    assert 0 <= r["therapist"]["calibratedValue"] <= 1


def test_isotonic_fit_pools_tied_scores():
    """Display scores are rounded to 0.1, so many clips share x. Tied points must be averaged, not dropped."""
    t = C.fit_isotonic([50, 50, 60, 60, 60, 70], [0, 1, 1, 1, 0, 1], version="ties", low=0.5, high=0.8, source="test")
    assert t(50) == pytest.approx(0.5) and t(60) == pytest.approx(2 / 3) and t(70) == 1.0
    assert C.fit_isotonic([5, 5], [0, 1], version="one-x", low=0.5, high=0.8, source="t")(5) == pytest.approx(0.5)


def test_isotonic_table_rejects_bad_input():
    with pytest.raises(ValueError):
        C.Isotonic("x", ((0, 1), (1, 0)), 0.3, 0.6, True)
    with pytest.raises(ValueError):
        C.Isotonic("x", ((0, 0), (1, 1)), 0.6, 0.3, True)


def test_band_cap_when_heard_differs_or_recheck_flags():
    """BAND 12-17: 자유 읽기 일치가 낮거나(mismatch > 0.5) 글자를 짚었거나 기준표 점수가 높으면 high 금지(mid 까지)."""
    assert scoring.cap_band("high", 0.62, False) == ("mid", "mismatch")
    assert scoring.cap_band("high", 0.3, True) == ("mid", "recheck")
    assert scoring.cap_band("high", 0.3, False, near=True) == ("mid", "near")
    assert scoring.cap_band("high", 0.3, False) == ("high", None)
    assert scoring.cap_band("mid", 0.9, True, True) == ("mid", None)
    assert scoring.cap_band("low", 0.9, True) == ("low", None)
    assert scoring.MAX_MISMATCH == 0.70  # 문장이 아예 다르면(0.708) 보류 '다르게 들렸어요'


def test_learner_score_follows_the_band_and_drops_for_wrong_readings():
    """BAND 12-17: 맞게 읽음 높게(80~100), 짚힌 소리 62 이하, 다른 문장 0~30, 그 밖의 보류는 None."""
    assert scoring.learner_score(86.0, 0.10, "high", None) == 86
    assert scoring.learner_score(86.0, 0.40, "high", None) == 80          # 일치율 감점이 있어도 high 띠 안
    assert scoring.learner_score(86.0, 0.29, "mid", "recheck") == 62
    assert scoring.learner_score(88.0, 0.17, "mid", "near") == 72
    assert 50 <= scoring.learner_score(86.0, 0.62, "mid", "mismatch") <= 70
    assert scoring.learner_score(40.0, 0.2, "low", None) == 40
    assert scoring.learner_score(None, 0.708, None, None, "mismatch") == 12
    assert scoring.learner_score(None, None, None, None, "no_speech") is None
