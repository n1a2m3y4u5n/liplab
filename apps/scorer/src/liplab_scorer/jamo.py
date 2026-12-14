"""Target sentence → position-tagged jamo CTC tokens (the labels the D-GOP models were trained on).

Ported from the old app (liplab-old/backend: engine.to_pronounced_syllables(phonetic=True), scoring.to_pronounced_jamos,
jamo_vocab). Only the *scoring label* path is kept: the models were trained on these exact labels, so any rule change
here silently changes alignment and scores. Do not "improve" a rule without re-measuring D-GOP (old STATUS 9/27-9/28).

- 49 tokens: <pad>(CTC blank, id 0), <unk>, "|" (word boundary), 18 onsets "o:", 21 nuclei "n:", 7 codas "c:".
- Labels follow the actual sound: liaison, aspiration, palatalisation, cluster simplification, h-deletion, then coda
  neutralisation → lateralisation → l-nasalisation → nasalisation → tensification (표준발음법 8, 18-20, 23항).
- Rules apply within a word only (the old ``text.split()`` loop); the silent onset ㅇ makes no token.
- Not on this path (as in training): ㄴ-insertion (29항), -ㄹ tensification (27항), h-deletion in ㄶ/ㅀ + vowel
  (kept as a label; ``silent_linking_h`` marks it), ㅢ→ㅣ after consonants.
- Digits are not read out here (the old app's number reader is not ported); ``unsupported_chars`` lets callers refuse.
"""
from __future__ import annotations

import difflib
import re

PAD = "<pad>"
UNK = "<unk>"
WORD_DELIM = "|"
ONSETS: list[str] = list("ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅈㅉㅊㅋㅌㅍㅎ")
NUCLEI: list[str] = list("ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ")
CODAS: list[str] = list("ㄱㄴㄷㄹㅁㅂㅇ")


def _build_vocab() -> dict[str, int]:
    tokens = [PAD, UNK, WORD_DELIM]
    tokens += ["o:" + j for j in ONSETS] + ["n:" + j for j in NUCLEI] + ["c:" + j for j in CODAS]
    return {t: i for i, t in enumerate(tokens)}


VOCAB: dict[str, int] = _build_vocab()
ID_TO_TOKEN: dict[int, str] = {i: t for t, i in VOCAB.items()}
VOCAB_SIZE = len(VOCAB)  # 49
SPECIAL = frozenset((PAD, UNK, WORD_DELIM))

_INITIALS = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
_MEDIALS = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"]
_FINALS = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ",
           "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]

DOUBLE_FINAL = {"ㄳ": "ㄱ", "ㄵ": "ㄴ", "ㄶ": "ㄴ", "ㄺ": "ㄱ", "ㄻ": "ㅁ", "ㄼ": "ㄹ", "ㄽ": "ㄹ", "ㄾ": "ㄹ", "ㄿ": "ㅂ", "ㅀ": "ㄹ", "ㅄ": "ㅂ"}
DOUBLE_FINAL_LINK = {
    "ㄳ": ("ㄱ", "ㅅ"), "ㄵ": ("ㄴ", "ㅈ"), "ㄶ": ("ㄴ", "ㅎ"), "ㄺ": ("ㄹ", "ㄱ"), "ㄻ": ("ㄹ", "ㅁ"), "ㄼ": ("ㄹ", "ㅂ"),
    "ㄽ": ("ㄹ", "ㅅ"), "ㄾ": ("ㄹ", "ㅌ"), "ㄿ": ("ㄹ", "ㅍ"), "ㅀ": ("ㄹ", "ㅎ"), "ㅄ": ("ㅂ", "ㅅ"),
}
ASPIRATE = {"ㄱ": "ㅋ", "ㄷ": "ㅌ", "ㅂ": "ㅍ", "ㅈ": "ㅊ"}
CODA_T_CLASS = {"ㅅ", "ㅆ", "ㅊ", "ㅌ"}
H_CODA = {"ㅎ": "", "ㄶ": "ㄴ", "ㅀ": "ㄹ"}
CODA_NEUTRALIZE = {"ㅅ": "ㄷ", "ㅆ": "ㄷ", "ㅈ": "ㄷ", "ㅊ": "ㄷ", "ㅌ": "ㄷ", "ㅎ": "ㄷ", "ㅋ": "ㄱ", "ㄲ": "ㄱ", "ㅍ": "ㅂ"}
CODA_NASALIZE = {"ㄱ": "ㅇ", "ㄷ": "ㄴ", "ㅂ": "ㅁ"}
L_NASALIZE_AFTER = {"ㅁ", "ㅇ", "ㄱ", "ㅂ"}
TENSIFY = {"ㄱ": "ㄲ", "ㄷ": "ㄸ", "ㅂ": "ㅃ", "ㅅ": "ㅆ", "ㅈ": "ㅉ"}
PLAIN_CODA = {"ㄱ", "ㄷ", "ㅂ"}
_PALATAL_VOWELS = ("ㅣ", "ㅑ", "ㅕ", "ㅛ", "ㅠ", "ㅒ", "ㅖ")

# Characters a target sentence may contain: Hangul syllables, spaces and light punctuation (dropped).
_ALLOWED = re.compile(r"[가-힣\s.,?!~·'\"“”‘’…\-]")


def decompose(ch: str) -> tuple[str, str, str]:
    code = ord(ch) - 0xAC00
    return _INITIALS[code // 588], _MEDIALS[(code % 588) // 28], _FINALS[code % 28]


def unsupported_chars(text: str) -> list[str]:
    """Characters the label path cannot pronounce (digits, Latin, jamo letters …). Empty = OK."""
    return sorted({c for c in text if not _ALLOWED.fullmatch(c)})


def _phonetic_rules(tokens: list) -> None:
    def pairs():
        for i in range(len(tokens) - 1):
            cur, nxt = tokens[i], tokens[i + 1]
            if isinstance(cur, list) and isinstance(nxt, list):
                yield cur, nxt

    for tok in tokens:  # 1) coda neutralisation
        if isinstance(tok, list) and tok[2] in CODA_NEUTRALIZE:
            tok[2] = CODA_NEUTRALIZE[tok[2]]
    for cur, nxt in pairs():  # 2) lateralisation
        if cur[2] == "ㄴ" and nxt[0] == "ㄹ":
            cur[2] = "ㄹ"
        elif cur[2] == "ㄹ" and nxt[0] == "ㄴ":
            nxt[0] = "ㄹ"
    for cur, nxt in pairs():  # 3) ㄹ nasalisation
        if nxt[0] == "ㄹ" and cur[2] in L_NASALIZE_AFTER:
            nxt[0] = "ㄴ"
    for cur, nxt in pairs():  # 4) nasalisation
        if cur[2] in CODA_NASALIZE and nxt[0] in ("ㄴ", "ㅁ"):
            cur[2] = CODA_NASALIZE[cur[2]]
    for cur, nxt in pairs():  # 5) tensification
        if cur[2] in PLAIN_CODA and nxt[0] in TENSIFY:
            nxt[0] = TENSIFY[nxt[0]]


def pronounced_syllables(word: str, h_delete: bool = False) -> list[tuple[str, str, str]]:
    """One word → [(onset, nucleus, coda)] as pronounced (scoring-label path, old ``phonetic=True``)."""
    tokens: list = []
    for ch in word:
        tokens.append(list(decompose(ch)) if "가" <= ch <= "힣" else ch)
    for i in range(len(tokens) - 1):
        cur, nxt = tokens[i], tokens[i + 1]
        if not isinstance(cur, list) or not isinstance(nxt, list):
            continue
        fin = cur[2]
        if not fin:
            continue
        nini = nxt[0]
        if fin in H_CODA and nini in ASPIRATE:  # 좋다 → 조타
            nxt[0] = ASPIRATE[nini]
            cur[2] = H_CODA[fin]
            continue
        if nini == "ㅎ" and fin in DOUBLE_FINAL_LINK and DOUBLE_FINAL_LINK[fin][1] in ASPIRATE:  # 밝히다 → 발키다
            keep, move = DOUBLE_FINAL_LINK[fin]
            cur[2] = keep
            nxt[0] = ASPIRATE[move]
            continue
        base = "ㄷ" if fin in CODA_T_CLASS else fin
        if nini == "ㅎ" and base in ASPIRATE:  # 입학 → 이팍, 닫히다 → 다치다
            asp = ASPIRATE[base]
            if asp == "ㅌ" and nxt[1] == "ㅣ":
                asp = "ㅊ"
            nxt[0] = asp
            cur[2] = ""
            continue
        if nini != "ㅇ" or fin == "ㅇ":
            continue
        if fin == "ㅎ":
            cur[2] = ""
        elif fin in DOUBLE_FINAL_LINK:
            keep, move = DOUBLE_FINAL_LINK[fin]
            if move == "ㅎ" and h_delete:
                cur[2] = ""
                nxt[0] = keep
            else:
                cur[2] = keep
                nxt[0] = move
        elif fin in ("ㄷ", "ㅌ") and nxt[1] in _PALATAL_VOWELS:  # 굳이 → 구지
            nxt[0] = "ㅈ" if fin == "ㄷ" else "ㅊ"
            cur[2] = ""
        else:  # 밥을 → 바블
            nxt[0] = fin
            cur[2] = ""
    for tok in tokens:
        if not isinstance(tok, list):
            continue
        if tok[2] in DOUBLE_FINAL:
            tok[2] = DOUBLE_FINAL[tok[2]]
        if tok[2] in ("ㅈ", "ㅊ"):
            tok[2] = "ㄷ"
        if tok[0] == "ㅇ":
            tok[0] = ""
    _phonetic_rules(tokens)
    return [tuple(t) for t in tokens if isinstance(t, list)]


def text_to_tokens(text: str, h_delete: bool = False) -> list[str]:
    """Korean sentence → jamo CTC tokens with "|" between words (the training labels)."""
    out: list[str] = []
    for w_i, word in enumerate(text.split()):
        syl = pronounced_syllables(word, h_delete=h_delete)
        if not syl:
            continue
        if out:
            out.append(WORD_DELIM)
        for onset, nucleus, coda in syl:
            if onset:
                out.append("o:" + onset)
            out.append("n:" + nucleus)
            if coda:
                out.append("c:" + coda)
    return out


def token_syllable_index(text: str, h_delete: bool = False) -> list[int]:
    """``text_to_tokens(text)`` 의 토큰마다 그 소리가 들어 있는 글자의 순서(한글 음절을 0부터 센 번호). 단어 경계 "|" 는 -1.
    연음처럼 소리가 옆 글자로 옮겨 간 것은 소리가 실제로 나는 글자(지금 라벨의 음절)로 센다."""
    out: list[int] = []
    n = 0
    for word in text.split():
        syl = pronounced_syllables(word, h_delete=h_delete)
        if not syl:
            continue
        if out:
            out.append(-1)
        for k, (onset, _nucleus, coda) in enumerate(syl):
            out.extend([n + k] * (1 + bool(onset) + bool(coda)))
        n += len(syl)
    return out


def silent_linking_h(text: str) -> list[int]:
    """Positions of the ㅎ that ㄶ/ㅀ + vowel leaves in the label but standard pronunciation drops (많이 [마니]).
    Kept in the label (the models learnt it), excluded from per-sound data."""
    a, b = text_to_tokens(text), text_to_tokens(text, h_delete=True)
    out: list[int] = []
    for tag, i1, i2, _j1, _j2 in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_opcodes():
        if tag in ("replace", "delete"):
            out += [i for i in range(i1, i2) if a[i] == "o:ㅎ"]
    return out


def is_scorable(token: str) -> bool:
    return token not in SPECIAL


def syllable_count(tokens: list[str]) -> int:
    return sum(1 for t in tokens if t.startswith("n:"))


def oov_tokens(text: str) -> list[str]:
    return [t for t in text_to_tokens(text) if t not in VOCAB]
