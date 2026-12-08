"""Jamo labels must equal the training labels (old test_jamo_vocab.py + the web sentence list)."""
import re
from pathlib import Path

from liplab_scorer import jamo as V

WEB_SENTENCES = Path(__file__).resolve().parents[2] / "web" / "src" / "data" / "speakSentences.ts"


def test_vocab_shape():
    assert V.VOCAB_SIZE == 49
    assert V.VOCAB[V.PAD] == 0 and V.VOCAB[V.UNK] == 1 and V.VOCAB[V.WORD_DELIM] == 2
    assert len(set(V.VOCAB.values())) == V.VOCAB_SIZE
    assert len(V.CODAS) == 7 and "ㅇ" not in V.ONSETS


def test_position_distinguished():
    assert V.text_to_tokens("각") == ["o:ㄱ", "n:ㅏ", "c:ㄱ"]
    assert V.VOCAB["o:ㄱ"] != V.VOCAB["c:ㄱ"]


def test_phonetic_rules_reach_labels():
    assert V.text_to_tokens("국물") == ["o:ㄱ", "n:ㅜ", "c:ㅇ", "o:ㅁ", "n:ㅜ", "c:ㄹ"]  # nasalisation
    assert "o:ㄲ" in V.text_to_tokens("학교")  # tensification
    assert V.text_to_tokens("옷") == ["n:ㅗ", "c:ㄷ"]  # coda neutralisation, silent onset
    assert V.text_to_tokens("좋다") == ["o:ㅈ", "n:ㅗ", "o:ㅌ", "n:ㅏ"]  # aspiration
    assert V.text_to_tokens("굳이") == ["o:ㄱ", "n:ㅜ", "o:ㅈ", "n:ㅣ"]  # palatalisation
    assert V.text_to_tokens("신라") == ["o:ㅅ", "n:ㅣ", "c:ㄹ", "o:ㄹ", "n:ㅏ"]  # lateralisation
    assert V.text_to_tokens("종로") == ["o:ㅈ", "n:ㅗ", "c:ㅇ", "o:ㄴ", "n:ㅗ"]  # ㄹ nasalisation
    assert V.text_to_tokens("닭이") == ["o:ㄷ", "n:ㅏ", "c:ㄹ", "o:ㄱ", "n:ㅣ"]  # cluster liaison


def test_label_path_keeps_training_quirks():
    # ㄶ + vowel keeps the ㅎ in the label (models learnt it); silent_linking_h marks it for per-sound data
    assert V.text_to_tokens("많이") == ["o:ㅁ", "n:ㅏ", "c:ㄴ", "o:ㅎ", "n:ㅣ"]
    assert V.silent_linking_h("많이") == [3]
    assert V.text_to_tokens("많이", h_delete=True) == ["o:ㅁ", "n:ㅏ", "o:ㄴ", "n:ㅣ"]
    assert V.text_to_tokens("희망")[1] == "n:ㅢ"  # no ㅢ→ㅣ on the label path
    assert V.text_to_tokens("꽃잎") == ["o:ㄲ", "n:ㅗ", "o:ㅊ", "n:ㅣ", "c:ㅂ"]  # no ㄴ-insertion on the label path (꼬칩)


def test_word_delimiter_and_punctuation():
    toks = V.text_to_tokens("밥 먹자.")
    assert toks.count(V.WORD_DELIM) == 1 and toks[0] != V.WORD_DELIM and toks[-1] != V.WORD_DELIM
    assert V.text_to_tokens("네 ?") == V.text_to_tokens("네")  # a punctuation-only word adds no boundary
    assert not V.is_scorable(V.WORD_DELIM) and V.is_scorable("o:ㄱ")


def test_ids_roundtrip_and_no_unk():
    toks = V.text_to_tokens("안녕하세요")
    ids = [V.VOCAB[t] for t in toks]
    assert [V.ID_TO_TOKEN[i] for i in ids] == toks and V.VOCAB[V.UNK] not in ids


def test_unsupported_characters():
    assert V.unsupported_chars("안녕하세요?") == []
    assert V.unsupported_chars("3시에 만나요") == ["3"]
    assert V.unsupported_chars("OK 좋아요") == ["K", "O"]
    assert V.unsupported_chars("ㅋㅋ") == ["ㅋ"]


def test_every_web_sentence_is_scorable():
    text = WEB_SENTENCES.read_text(encoding="utf-8")
    sentences = re.findall(r"text: '([^']*)'", text)
    assert len(sentences) >= 12
    for s in sentences:
        assert V.unsupported_chars(s) == [], s
        assert V.oov_tokens(s) == [], s
        assert 2 <= V.syllable_count(V.text_to_tokens(s)) <= 16, s
