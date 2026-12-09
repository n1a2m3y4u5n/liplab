"""Model-free tests: syllable grouping, timing rules, tail re-timing, faults, signal measures."""
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np
import pytest
import torch

from clipqa import align, faults, measure, rules, text as T
from liplab_scorer import jamo


def test_target_groups_follow_pronounced_syllables():
    t = T.target("밥을 먹어요?")
    assert t.tokens == jamo.text_to_tokens("밥을 먹어요?")
    assert len(t.groups) == T.syllable_count("밥을 먹어요?") == 5
    # liaison: 밥을 → [바, 블]; the second syllable owns the moved ㅂ
    assert [t.tokens[i] for i in t.groups[1]] == ["o:ㅂ", "n:ㅡ", "c:ㄹ"]
    assert "|" not in [t.tokens[i] for g in t.groups for i in g]


def test_target_refuses_what_the_label_path_cannot_say():
    assert T.target("3시") is None
    assert T.target("") is None


def test_cer_treats_merged_vowels_as_equal():
    a = [jamo.VOCAB[x] for x in ("o:ㄱ", "n:ㅐ")]
    b = [jamo.VOCAB[x] for x in ("o:ㄱ", "n:ㅔ")]
    assert T.jamo_error_rate(a, b) == 0.0
    assert T.jamo_error_rate(a[:1], b) == 0.5


def test_syllable_times_close_small_gaps_and_keep_pauses():
    spans = [{"start": 10, "end": 12}, {"start": 13, "end": 15}, {"start": 16, "end": 16},   # 물 ㅁㅜㄹ
             {"start": 17, "end": 17},                                                     # |
             {"start": 40, "end": 41}, {"start": 42, "end": 45}]                           # 좀 ... (after a pause)
    groups = [[0, 1, 2], [4, 5]]
    s = align.syllable_times(spans, groups, offset_ms=0, duration_ms=2000)
    assert s[0][0] == 200 and s[1][0] == 800
    assert s[0][1] == 340 + 60  # gap 460 ms > 180: ends 60 ms after its last jamo
    assert s[1][1] == 920 + 60
    tight = align.syllable_times(spans, [[0, 1, 2], [4, 5]], pause_gap_ms=1000)
    assert tight[0][1] == tight[1][0]


def test_syllable_times_respect_the_clip_end_and_shift():
    s = align.syllable_times([{"start": 0, "end": 4}], [[0]], offset_ms=100, duration_ms=150)
    assert s == [[100, 150]]
    assert align.syllable_times([{"start": 0, "end": 4}], [[0]], shift_ms=-50) == [[0, 110]]


def test_monotone_segments_find_the_best_split():
    sc = np.full((6, 2), -5.0)
    sc[:2, 0] = 0
    sc[2:, 1] = 0
    assert align.monotone_segments(sc) == [0, 2]
    with pytest.raises(ValueError):
        align.monotone_segments(np.zeros((1, 2)))


def _lp(frames: int, path: list[int]) -> torch.Tensor:
    lg = torch.full((frames, jamo.VOCAB_SIZE), -8.0)
    for t, k in enumerate(path):
        lg[t, k] = 8.0
    return torch.log_softmax(lg, dim=-1)


def test_retime_tail_moves_a_final_vowel_emitted_at_the_input_end():
    tgt = T.target("가요")
    g, a, y = tgt.ids  # ㄱ ㅏ ㅛ
    B = align.BLANK
    # the model says ㄱ at 1, ㅏ over 2–9, then ㅛ (non-blank second best) over 10–14, but CTC emits ㅛ only at the last frame
    path = [B, g] + [a] * 8 + [B] * 5 + [y]
    lp = _lp(len(path), path)
    lp[10:15, y] = lp[10:15, B] - 1.0  # ㅛ is the best non-blank there
    lp = torch.log_softmax(lp, dim=-1)
    sp, _ = align.spans(lp, tgt.ids)
    assert sp[2]["start"] == 15
    rt = align.retime_tail(lp, tgt.tokens, tgt.ids, sp, end_frame=15)
    assert rt[2]["retimed"] and 9 <= rt[2]["start"] <= 11
    # the final vowel emitted well before the speech end: gate 'late' leaves it alone
    early = _lp(16, [B, g] + [a] * 4 + [y] * 4 + [B] * 6)
    sp2, _ = align.spans(early, tgt.ids)
    assert align.retime_tail(early, tgt.tokens, tgt.ids, sp2, end_frame=15) == sp2


def test_greedy_collapses_repeats_and_drops_blank_and_boundary():
    B, D = align.BLANK, align.DELIM
    k = jamo.VOCAB["o:ㄱ"]
    assert align.greedy(_lp(6, [B, k, k, D, B, k])) == [k, k]


def _tone(sec: float, lead: float = 0.15, tail: float = 0.15, sr: int = 16000) -> np.ndarray:
    t = np.arange(int(sec * sr)) / sr
    env = np.clip(np.minimum(t, sec - t) / 0.15, 0, 1) ** 3  # fades in and out like speech
    y = 0.1 * np.sin(2 * np.pi * 200 * t) * env
    return np.concatenate([np.zeros(int(lead * sr)), y, np.zeros(int(tail * sr))]).astype(np.float32)


def test_signal_stats_measure_silence_level_and_a_cut_off_end():
    y = _tone(0.6)
    s = measure.signal_stats(y)
    assert 150 <= s["leadMs"] <= 210 and 150 <= s["trailMs"] <= 210  # the fades sit below the speech threshold at first
    assert s["nClip"] == 0 and s["endDb"] < -10
    cut = faults.truncate(y, 150, pad=False)
    c = measure.signal_stats(cut)
    assert c["trailMs"] <= 10 and c["endDb"] > s["endDb"] + 6


def test_signal_faults_do_what_they_say():
    y = _tone(0.6)
    rng = np.random.default_rng(0)
    assert measure.signal_stats(faults.apply_signal("clip12", y * 8, rng, []))["nClip"] > 100
    noisy = measure.signal_stats(faults.apply_signal("white10", y, rng, []))
    assert 5 < noisy["snrDb"] < 15
    padded = faults.apply_signal("truncpad100", y, rng, [])
    assert len(padded) == len(faults.truncate(y, 100, pad=False)) + 2400
    q = measure.signal_stats(faults.apply_signal("quiet", y, rng, []))
    assert q["activeDb"] == pytest.approx(measure.signal_stats(y)["activeDb"] - 15, abs=0.2)


@pytest.mark.parametrize("kind", faults.TEXT)
def test_text_faults_change_the_pronounced_text(kind):
    rng = random.Random(1)
    pool = faults.word_pool(["물 좀 주세요", "책을 읽어요", "가방 주세요", "모자 사요"])
    for text in ("물 좀 주세요", "가방", "가"):
        new = faults.text_fault(kind, text, rng, pool)
        if new is None:
            assert kind == "word" and text == "가"  # no other one-syllable word in this tiny pool
            continue
        assert new != text
        assert T.merged(T.target(new).jamo_ids) != T.merged(T.target(text).jamo_ids)
        assert T.syllable_count(new) == T.syllable_count(text)


def test_lead_starts_moves_starts_earlier_and_keeps_joined_syllables_joined():
    syl = [[150, 300], [300, 420], [600, 800]]  # a pause between the 2nd and 3rd
    assert align.lead_starts(syl, 20) == [[130, 280], [280, 420], [580, 800]]
    assert align.lead_starts([[10, 50], [25, 60]], 20) == [[0, 5], [5, 60]]  # never before 0, still increasing
    assert align.lead_starts(syl, 0) == syl and align.lead_starts(None, 20) is None


GOOD = {"speech": True, "aligned": True, "cer": 0.0, "llr": -0.1, "sylConf": [0.9, 0.8, 0.9, 0.9, 0.9], "lastConf": 0.9,
        "lastSylMs": 200, "trailMs": 160, "endDb": -12.0, "snrDb": 48.0, "nClip": 0, "activeDb": -23.0, "leadMs": 150}


def test_rules_pass_a_clean_clip_and_name_each_fault():
    assert rules.TH.get("text"), "thresholds.json missing: run python -m clipqa fit"
    text = "물 좀 주세요"
    assert rules.bucket(text) == "long" and rules.bucket("가방") == rules.bucket("비 와요") == "short" and rules.bucket("밥") == "1"
    assert rules.judge(GOOD, text) == []
    assert rules.judge({**GOOD, "cer": 9.5}, text) == ["text"]
    assert rules.judge({**GOOD, "llr": -100.0}, text) == ["text"]
    run = rules.TH["text"]["long"].get("lowRun", 99)
    if run <= 5:  # the fit may switch the run check off
        assert rules.judge({**GOOD, "sylConf": [0.01] * run + [0.9] * (5 - run)}, text) == ["text"]
    assert rules.judge({**GOOD, "trailMs": 0}, text) == ["end"]
    if rules.TH["end"]["lastConf"] > 0.01:
        assert rules.judge({**GOOD, "lastConf": 0.01, "lastSylMs": 40}, text) == ["end"]
    assert rules.judge({**GOOD, "snrDb": 15.0}, text) == ["noise"]
    assert rules.judge({**GOOD, "nClip": 40, "activeDb": -11.0}, text) == ["clip", "level"]
    assert rules.judge({**GOOD, "leadMs": 0}, text) == ["silence"]
    assert rules.judge({**GOOD, "aligned": False}, text) == ["align"]
    assert rules.judge({"speech": False}, text) == ["silent"]
    assert rules.judge(GOOD, "3시") == ["unchecked"]
