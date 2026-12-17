"""'다시 들어 볼 소리'(결정 0030)가 채점기 응답에서 학습자 응답까지 점수 없이 그대로 지나간다."""
from liplab_api.modules.speaking.schemas import ScorerOut


def test_recheck_passes_through_without_a_score():
    out = ScorerOut.model_validate({"status": "scored", "band": "high", "recheck": [{"syllable": 2, "token": "o:ㅂ", "t0": 0.4, "t1": 0.5, "llr": 9.9}]})
    d = out.model_dump(by_alias=True)
    assert d["recheck"] == [{"syllable": 2, "token": "o:ㅂ", "alt": None, "t0": 0.4, "t1": 0.5}]  # 모르는 필드(llr)는 버린다


def test_recheck_defaults_to_empty():
    assert ScorerOut.model_validate({"status": "abstain", "abstain": "no_speech"}).recheck == []


def test_recheck_passes_the_heard_sound():
    out = ScorerOut.model_validate({"status": "scored", "band": "mid", "recheck": [{"syllable": 1, "token": "o:ㅅ", "alt": "o:ㄷ", "t0": 0.4, "t1": 0.5}]})
    assert out.model_dump(by_alias=True)["recheck"][0]["alt"] == "o:ㄷ"


def test_learner_score_passes_through_and_is_bounded():
    """BAND 12-17: 학습자 0~100 점수(score)는 그대로 지나가고, 없으면 null, 범위 밖이면 거절."""
    import pytest
    from pydantic import ValidationError
    assert ScorerOut.model_validate({"status": "scored", "band": "mid", "score": 62}).model_dump(by_alias=True)["score"] == 62
    assert ScorerOut.model_validate({"status": "abstain", "abstain": "mismatch", "score": 12}).score == 12
    assert ScorerOut.model_validate({"status": "abstain", "abstain": "no_speech"}).score is None
    with pytest.raises(ValidationError):
        ScorerOut.model_validate({"status": "scored", "band": "high", "score": 140})
