"""Own CTC Viterbi (old test_ctc_align.py). The torchaudio cross-check runs only where torchaudio still has
forced_align; elsewhere the old repo's 2026-09 sweep is the reference."""
import pytest
import torch

from liplab_scorer import ctc_align as A


def _rand_lp(T, C, seed):
    torch.manual_seed(seed)
    return torch.log_softmax(torch.randn(T, C), dim=-1)


def test_basic_shape_and_coverage():
    lp = _rand_lp(30, 6, 0)
    labels, scores = A.forced_align(lp, [1, 2, 3], blank=0)
    assert len(labels) == 30 and len(scores) == 30
    seq = [lab for i, lab in enumerate(labels) if lab != 0 and (i == 0 or labels[i - 1] != lab)]
    assert seq == [1, 2, 3]
    for t, lab in enumerate(labels):
        assert abs(scores[t] - lp[t, lab].item()) < 1e-5


def test_adjacent_duplicates_get_blank_between():
    lp = _rand_lp(20, 5, 3)
    labels, _ = A.forced_align(lp, [1, 1, 2], blank=0)
    runs = A.token_spans(labels, [1, 1, 2], blank=0)
    assert len(runs) == 3
    between = labels[runs[0]["end"] + 1 : runs[1]["start"]]
    assert len(between) >= 1 and all(b == 0 for b in between)


def test_spans_separate_repeated_tokens():
    lp = _rand_lp(40, 5, 7)
    targets = [1, 2, 1, 3, 1]
    labels, _ = A.forced_align(lp, targets, blank=0)
    spans = A.token_spans(labels, targets, blank=0)
    assert len(spans) == 5
    for a, b in zip(spans, spans[1:]):
        assert a["end"] < b["start"]
    tok1 = [s for s, t in zip(spans, targets) if t == 1]
    assert tok1[0]["end"] < tok1[-1]["start"]  # each occurrence separately (the 9/09 merge bug)


@pytest.mark.parametrize("targets", [[], [0, 1], [1, 9]])
def test_rejects_bad_targets(targets):
    with pytest.raises(ValueError):
        A.forced_align(_rand_lp(10, 5, 1), targets, blank=0)


def test_rejects_too_few_frames():
    with pytest.raises(ValueError, match="too few frames"):
        A.forced_align(_rand_lp(5, 5, 2), [1, 1, 2, 2, 3, 3], blank=0)


def test_exact_length_path():
    labels, _ = A.forced_align(_rand_lp(3, 5, 4), [1, 2, 3], blank=0)
    assert labels == [1, 2, 3]


def test_matches_torchaudio_when_available():
    taf = pytest.importorskip("torchaudio.functional")
    if not hasattr(taf, "forced_align"):
        pytest.skip("torchaudio without forced_align")
    for seed in range(20):
        T, C = 30 + seed, 8
        lp = _rand_lp(T, C, seed)
        g = torch.Generator().manual_seed(seed)
        targets = torch.randint(1, C, (8,), generator=g).tolist()
        ours, ours_s = A.forced_align(lp, targets, blank=0)
        ref, ref_s = taf.forced_align(lp[None], torch.tensor([targets], dtype=torch.int32), blank=0)
        assert ours == ref[0].tolist()
        assert torch.allclose(torch.tensor(ours_s), ref_s[0], atol=1e-5)
