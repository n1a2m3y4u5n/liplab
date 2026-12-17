"""랭킹전 별명 거르기: 욕설·비하(장애 비하 포함)·성적 표현·사칭.

금칙어 목록은 코드와 따로 ``nick_words/`` 의 글 파일에 있다(blocklist.txt, allowlist.txt). 이 파일은 목록을 화면·로그·오류
응답에 찍지 않는다. 걸렸다는 사실과 큰 갈래(욕설·비하·성적·사칭)만 돌려준다.

우회 막기(별명 한 번에 아래를 모두 거쳐 본다)
- 띄어쓰기·특수문자·이모지·숫자 섞기: 글자·숫자가 아닌 것은 지우고, 숫자는 지운 판·그대로 둔 판·영문 모양(1→i/l, 0→o …)으로 바꾼 판을 따로 본다.
- 자모 분해: 낱자로 풀어 쓴 것은 한글 음절로 다시 합쳐서 본다. 초성만 쓴 줄임말은 따로 적힌 낱자 자리에서만 본다
  (그래서 글자 속 첫소리가 우연히 같은 '수박' 같은 말은 걸리지 않는다).
- 늘여 쓰기·반복: 같은 모음을 이어 쓴 것은 합치고, 같은 낱자를 반복한 것은 하나로 본다.
- 영문 자판 치환: 한글을 영문 자판 그대로 친 것은 두벌식 자판대로 한글로 바꿔 본다(두 글자 이상 말만).
- 사칭('립랩'·'liplab'·'관리자'·'운영자'·'admin' …)은 같은 길로 본다.
정상 말은 allowlist.txt 로 살린다. 허용 말은 그 부분만 가린 뒤 나머지를 다시 본다.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

_DIR = Path(__file__).with_name("nick_words")

LEAD = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
VOW = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
TAIL = ("", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ",
        "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ")
_DOUBLE_TAIL = {"ㄱㅅ": "ㄳ", "ㄴㅈ": "ㄵ", "ㄴㅎ": "ㄶ", "ㄹㄱ": "ㄺ", "ㄹㅁ": "ㄻ", "ㄹㅂ": "ㄼ", "ㄹㅅ": "ㄽ", "ㄹㅌ": "ㄾ",
                "ㄹㅍ": "ㄿ", "ㄹㅎ": "ㅀ", "ㅂㅅ": "ㅄ"}
_DOUBLE_VOW = {"ㅗㅏ": "ㅘ", "ㅗㅐ": "ㅙ", "ㅗㅣ": "ㅚ", "ㅜㅓ": "ㅝ", "ㅜㅔ": "ㅞ", "ㅜㅣ": "ㅟ", "ㅡㅣ": "ㅢ"}
_TAIL_OK = {t for t in TAIL if t}
_LEAD_SET, _VOW_SET = set(LEAD), set(VOW)
_NULL = "ㅇ"

# 영문 두벌식 자판 → 자모 (대문자는 쌍자음·ㅒ·ㅖ)
_KEYS = dict(zip("qwertyuiopasdfghjklzxcvbnm", "ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ"))
_KEYS.update({"Q": "ㅃ", "W": "ㅉ", "E": "ㄸ", "R": "ㄲ", "T": "ㅆ", "O": "ㅒ", "P": "ㅖ"})

# 영문처럼 보이게 쓴 다른 글자(키릴·그리스)
_HOMOGLYPH = str.maketrans("аеорсхуіјѕԁһԛԝνοραιεκτ", "aeopcxyijsdhqwvopaiekt")
_LEET_DIGIT = {"0": "o", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g"}
_LEET_SYMBOL = {"@": "a", "$": "s", "!": "i", "|": "l", "+": "t"}

# 한글 호환 자모 · 첫소리/모음/끝소리(분해형) → 호환 자모
_CHO = {0x1100 + i: c for i, c in enumerate(LEAD)}
_JUNG = {0x1161 + i: c for i, c in enumerate(VOW)}
_JONG = {0x11A8 + i: c for i, c in enumerate(TAIL[1:])}


def _syl(ch: str) -> tuple[int, int, int] | None:
    o = ord(ch) - 0xAC00
    if 0 <= o < 11172:
        return o // 588, (o % 588) // 28, o % 28
    return None


def _mk(lead: str, vow: str, tail: str) -> str:
    return chr(0xAC00 + (LEAD.index(lead) * 21 + VOW.index(vow)) * 28 + TAIL.index(tail))


def _items(text: str, *, sym: bool = False, digits: str = "drop", lower: bool = True) -> list[str]:
    """글자 하나씩: 한글 음절·호환 자모·영문 소문자·(옵션)숫자만 남긴다. digits: drop | keep | i | l (1을 i 또는 l로)."""
    out: list[str] = []
    for ch in text:
        if _syl(ch) is not None:
            out.append(ch)
            continue
        cp = ord(ch)
        if 0x3131 <= cp <= 0x318E:  # 호환 자모는 그대로(ㅄ 만 ㅂㅅ 으로 풀기)
            out.extend("ㅂㅅ" if ch == "ㅄ" else ch)
            continue
        if 0x1100 <= cp <= 0x11FF or 0xFFA0 <= cp <= 0xFFDC or 0x3200 <= cp <= 0x321F or 0x3260 <= cp <= 0x327F:
            for c in unicodedata.normalize("NFKC", ch):
                c = _CHO.get(ord(c)) or _JUNG.get(ord(c)) or _JONG.get(ord(c)) or c
                if c == "ㅄ":
                    out.extend("ㅂㅅ")
                elif 0x3131 <= ord(c) <= 0x318E:
                    out.append(c)
            continue
        for c in unicodedata.normalize("NFKD", ch):
            if unicodedata.category(c) in ("Mn", "Me", "Cf"):
                continue
            c = c.translate(_HOMOGLYPH)
            if unicodedata.category(c) == "Nd":
                c = str(unicodedata.digit(c))
            if not lower:
                if "A" <= c <= "Z" or "a" <= c <= "z" or c.isdigit():
                    out.append(c)
                continue
            c = c.lower()
            if "a" <= c <= "z":
                out.append(c)
            elif c.isdigit():
                if digits == "keep":
                    out.append(c)
                elif digits in ("i", "l") and c == "1":
                    out.append(digits)
                elif digits in ("i", "l") and c in _LEET_DIGIT:
                    out.append(_LEET_DIGIT[c])
            elif sym and c in _LEET_SYMBOL:
                out.append(_LEET_SYMBOL[c])
    return out


def _compose(items: list[str]) -> list[str]:
    """흩어진 자모를 음절로 합치고, 같은 모음을 이어 쓴 것·같은 낱자 반복을 하나로 본다."""
    # A. 낱 자음 + 첫소리가 ㅇ인 음절 → 그 자음이 첫소리(ㅂ+알 → 발)
    step: list[str] = []
    i = 0
    while i < len(items):
        c = items[i]
        nxt = _syl(items[i + 1]) if i + 1 < len(items) else None
        if c in _LEAD_SET and nxt and nxt[0] == LEAD.index(_NULL):
            step.append(chr(0xAC00 + (LEAD.index(c) * 21 + nxt[1]) * 28 + nxt[2]))
            i += 2
        else:
            step.append(c)
            i += 1
    # B. 낱 자음+모음(+끝소리) → 음절
    out: list[str] = []
    i, n = 0, len(step)
    while i < n:
        c = step[i]
        if c in _LEAD_SET and i + 1 < n and step[i + 1] in _VOW_SET:
            vow, j = step[i + 1], i + 2
            if j < n and (vow + step[j]) in _DOUBLE_VOW:
                vow, j = _DOUBLE_VOW[vow + step[j]], j + 1
            tail = ""
            if j < n and step[j] in _TAIL_OK and not (j + 1 < n and step[j + 1] in _VOW_SET):
                tail, j = step[j], j + 1
            elif j + 1 < n and (step[j] + step[j + 1]) in _DOUBLE_TAIL and not (j + 2 < n and step[j + 2] in _VOW_SET):
                tail, j = _DOUBLE_TAIL[step[j] + step[j + 1]], j + 2
            out.append(_mk(c, vow, tail))
            i = j
        else:
            out.append(c)
            i += 1
    # C. 같은 모음을 이어 쓴 것(모음 늘이기)과 반복 낱자 합치기
    res: list[str] = []
    for c in out:
        cur = _syl(c)
        prev = _syl(res[-1]) if res else None
        if cur and prev and cur[0] == LEAD.index(_NULL) and cur[1] == prev[1] and prev[2] == 0:
            res[-1] = chr(ord(res[-1]) + cur[2])
            continue
        if c in _VOW_SET and prev and VOW[prev[1]] == c:
            continue
        if res and res[-1] == c and c in _LEAD_SET:
            continue
        res.append(c)
    return res


def _squeeze(s: str) -> str:
    """영문 같은 글자 반복(fuuuck)을 하나로."""
    out: list[str] = []
    for c in s:
        if out and out[-1] == c and "a" <= c <= "z":
            continue
        out.append(c)
    return "".join(out)


def _canon(text: str, **kw) -> str:
    return "".join(_compose(_items(text, **kw)))


def _keyspace(text: str) -> list[str]:
    """영문 자판으로 친 한글: 영문 낱말마다 두벌식대로 자모로 바꿔 한글로 합친다(대소문자 그대로 + 모두 소문자)."""
    outs: list[str] = []
    for lower in (False, True):
        items = _items(text, lower=lower)
        run: list[str] = []
        parts: list[str] = []

        def flush() -> None:
            if run:
                parts.append("".join(_compose([_KEYS[k] for k in run if k in _KEYS])))
                run.clear()

        for c in items:
            if "a" <= c.lower() <= "z" and len(c) == 1 and c.isascii():
                run.append(c if not lower else c.lower())
            elif not c.isdigit():  # 숫자는 끼어 있어도 이어서 본다
                flush()
        flush()
        outs.append("\x00".join(p for p in parts if p))
    return outs


@dataclass(frozen=True)
class _Entry:
    group: str
    text: str  # 정리한 모양
    kind: str  # han(한글·낱자) | lat(영문) | dig(숫자 낀 것)
    syll: int  # 한글 음절 수
    tight: bool = False  # 붙여 쓴 것만(띄어쓰기를 지워 이어 붙인 글자 사이는 안 봄): 낱말 사이 띄어쓰기에 우연히 걸리는 정상 말을 줄인다('격자 위' 처럼)


def _clean_line(line: str) -> str:
    return line.split("#", 1)[0].strip()


def _kind(c: str) -> str:
    if any("a" <= ch <= "z" for ch in c):
        return "lat"
    if any(ch.isdigit() for ch in c):
        return "dig"
    return "han"


@lru_cache(maxsize=1)
def _load() -> tuple[tuple[_Entry, ...], tuple[str, ...]]:
    block: list[_Entry] = []
    group = "기타"
    for raw in (_DIR / "blocklist.txt").read_text(encoding="utf-8").splitlines():
        line = _clean_line(raw)
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            group = line[1:-1].strip()
            continue
        tight = line.startswith("~")
        c = _canon(line.lstrip("~"), digits="keep")
        if not c:
            continue
        block.append(_Entry(group, c, _kind(c), sum(1 for ch in c if _syl(ch)), tight))
    allow: list[str] = []
    for raw in (_DIR / "allowlist.txt").read_text(encoding="utf-8").splitlines():
        line = _clean_line(raw)
        if line:
            c = _canon(line, digits="keep")
            if c:
                allow.append(c)
    allow.sort(key=len, reverse=True)
    if len(block) < 100:  # 목록 파일이 잘렸거나 비었으면 조용히 통과시키지 않고 서버를 못 뜨게 한다
        raise RuntimeError("별명 금칙어 목록(nick_words/blocklist.txt)이 비었거나 너무 짧아요")
    return tuple(block), tuple(allow)


@lru_cache(maxsize=256)
def _dig_pat(entry: str) -> re.Pattern:
    """숫자 낀 금칙어는 앞뒤가 숫자에 붙어 있지 않을 때만('2018년' 속 '18년'은 아님)."""
    return re.compile(r"(?<!\d)" + re.escape(entry) + (r"(?!\d)" if entry[-1].isdigit() else ""))


def _mask(view: str, allow: tuple[str, ...]) -> str:
    for a in allow:
        if a in view:
            view = view.replace(a, "\x00")
    return view


@lru_cache(maxsize=1)
def _allow_spaced() -> tuple[re.Pattern, ...]:
    """띄어쓴 낱말 보기에서 허용 말을 찾는 틀: 허용 말 글자 사이에 띄어쓰기가 하나씩 있어도 같은 말('보지 않' 도 '보지않')."""
    return tuple(re.compile(" ?".join(re.escape(ch) for ch in a)) for a in _load()[1])


def check(nick: str, *, use_allow: bool = True) -> str | None:
    """걸리면 큰 갈래 이름('욕설' 등), 괜찮으면 None. 어느 낱말에 걸렸는지는 돌려주지 않는다."""
    entries, allow = _load()
    if not use_allow:
        allow = ()
    text = nick or ""
    han = [_mask(_canon(text), allow)]
    chunks = " ".join(_canon(w) for w in text.split())  # 띄어쓰기 그대로 낱말 따로
    if allow:
        for pat in _allow_spaced():
            chunks = pat.sub("\x00", chunks)
    lat = []
    for sym in (False, True):
        for digits in ("drop", "i", "l"):
            v = _mask(_canon(text, sym=sym, digits=digits), allow)  # 허용 말을 가린 뒤에 반복 글자를 줄인다
            lat.append(v)
            lat.append(_squeeze(v))
    dig = [_mask(_canon(text, digits="keep"), allow)]
    keys = [_mask(k, allow) for k in _keyspace(text) if k]
    for e in entries:
        if e.kind == "han":
            if e.text in (chunks if e.tight else han[0]):
                return e.group
            if e.syll >= 2 and any(e.text in v for v in keys):
                return e.group
        elif e.kind == "lat":
            sq = _squeeze(e.text) == e.text
            if any(e.text in v for v in lat[0::2]) or (sq and any(e.text in v for v in lat[1::2])):
                return e.group
        else:
            if _dig_pat(e.text).search(dig[0]):
                return e.group
    return None


@lru_cache(maxsize=4096)
def blocked(nick: str) -> str | None:
    """별명이 금칙어(욕설·비하·성적 표현·사칭)에 걸리면 갈래 이름, 아니면 None."""
    return check(nick)


_load()  # 서버가 뜰 때 목록을 읽는다(파일이 없거나 깨졌으면 그때 바로 알린다)
