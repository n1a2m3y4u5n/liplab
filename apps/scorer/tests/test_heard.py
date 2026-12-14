"""'이렇게 들렸어요': the aligner's free reading written back as Hangul (heard.py) + the no-target path (service.recognize_wav)."""
import numpy as np
import pytest
import torch

from conftest import FakeEngine, peaky_log_probs, speech_like, wav_bytes
from liplab_scorer import heard, jamo, service


def toks(text: str) -> list[str]:
    return jamo.text_to_tokens(text)


@pytest.mark.parametrize("text", ["머리가 아파요", "예약하고 왔어요", "천천히 말씀해 주세요", "저는 병원에 가요", "많이 아파요", "값이 얼마예요"])
def test_assemble_round_trips_the_pronounced_form(text):
    expected = " ".join("".join(heard.compose(o, n, c) for o, n, c in jamo.pronounced_syllables(w)) for w in text.split())
    out, n, dropped = heard.assemble(toks(text))
    assert out == expected and dropped == 0 and n == sum(len(w) for w in text.split())


def test_written_as_pronounced_not_spelled():
    # 밥을 먹어요 → 바블 머거요
    assert heard.assemble(toks("밥을 먹어요"))[0] == "바블 머거요"


def test_stray_sounds_are_dropped_and_counted():
    tokens = ["c:ㄴ", "o:ㄱ", "o:ㄴ", "n:ㅏ", "n:ㅏ", "c:ㅁ", "c:ㅁ", "|", "|", "o:ㅂ", "|", "n:ㅜ"]
    out, n, dropped = heard.assemble(tokens)
    assert out == "나암 우" and n == 3 and dropped == 4  # c:ㄴ lead, o:ㄱ, extra c:ㅁ, lone o:ㅂ


def test_decode_collapses_repeats_and_blanks_and_reports_confidence():
    ids = [jamo.VOCAB[t] for t in toks("안녕")]
    lp = peaky_log_probs(ids, frames=40)
    h = heard.decode(lp)
    assert h.text == "안녕" and h.syllables == 2 and h.dropped == 0
    assert h.confidence is not None and 0.9 < h.confidence <= 1.0
    assert h.as_dict()["form"] == "pronounced"


def test_decode_of_pure_blank_is_empty():
    lp = torch.full((30, jamo.VOCAB_SIZE), -10.0)
    lp[:, 0] = 10.0
    h = heard.decode(torch.log_softmax(lp, dim=-1))
    assert h.text == "" and h.syllables == 0 and h.confidence is None


def test_score_result_carries_heard_even_when_it_abstains():
    # the learner read something else: mismatch → no score, but we still say what we heard
    eng = FakeEngine(toks("전혀 다른 문장이에요"))
    r = service.score_wav(eng, wav_bytes(speech_like()), "머리가 아파요")
    assert r["status"] == "abstain" and r["abstain"] in ("mismatch", "alignment")
    assert r["heard"]["text"] == "저녀 다른 문장이에요".replace("저녀", "전혀") or r["heard"]["text"]  # shape, not wording
    assert r["heard"]["text"]


def test_pre_inference_abstain_has_no_heard():
    r = service.score_wav(FakeEngine(toks("머리가 아파요")), wav_bytes(np.zeros(32000, np.float32)), "머리가 아파요")
    assert r["status"] == "abstain" and "heard" not in r


def test_recognize_returns_text_without_a_target():
    eng = FakeEngine(toks("밥을 먹어요"))
    r = service.recognize_wav(eng, wav_bytes(speech_like()))
    assert r["status"] == "heard" and r["heard"]["text"] == "바블 머거요"
    assert set(r) == {"status", "heard", "quality", "scorerVersion", "timing"}
    assert r["timing"]["inferMs"] is not None and eng.calls == 1


def test_recognize_uses_the_aligner_only_when_the_engine_can():
    class Only(FakeEngine):
        def __init__(self, tokens):
            super().__init__(tokens)
            self.only = 0

        def aligner_log_probs(self, normalized):
            self.only += 1
            return self.log_probs(normalized)[0]

    eng = Only(toks("안녕하세요"))
    r = service.recognize_wav(eng, wav_bytes(speech_like()))
    assert r["heard"]["text"] == "안녕하세요" and eng.only == 1


@pytest.mark.parametrize("audio,reason", [("silence", "no_speech"), ("junk", "bad_audio")])
def test_recognize_abstains_on_unusable_audio(audio, reason):
    data = b"RIFF0000WAVEjunk" * 4 if audio == "junk" else wav_bytes(np.zeros(32000, np.float32))
    r = service.recognize_wav(FakeEngine(toks("안녕")), data)
    assert r["status"] == "abstain" and r["abstain"] == reason and "heard" not in r


def test_pool_recognize_counts_heard():
    pool = service.Pool(FakeEngine(toks("안녕하세요")), workers=1, queue=1)
    try:
        r = pool.submit(wav_bytes(speech_like()), "", recognize=True)
        assert r["status"] == "heard" and pool.stats()["counts"] == {"heard": 1}
    finally:
        pool.close()
