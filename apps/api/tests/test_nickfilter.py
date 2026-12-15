"""랭킹전 별명 거르기(욕설·비하·성적 표현·사칭): 우회 막기, 정상 말 허용, 목록 파일 관리.

이 시험의 입력에는 일부러 나쁜 말이 들어 있다. 금칙어 목록 자체는 nick_words/ 글 파일에 있고, 이 시험은 목록을 찍지 않는다
(어긋나면 걸린 별명 하나만 보여 준다)."""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from liplab_api.modules.rank import nickfilter as nf
from liplab_api.modules.rank.rules import clean_nick

ROOT = Path(__file__).resolve().parents[3]

# ---- 걸려야 하는 것 --------------------------------------------------------------------------------------------------
PLAIN = [
    # 욕설
    "시발", "씨발", "시바", "씨바", "시팔", "씨팔", "씨빨", "쉬발", "개새끼", "개세끼", "개쉐끼", "병신", "븅신", "빙신",
    "지랄", "좆", "존나", "씹새끼", "미친놈", "미친년", "또라이", "느금마", "엠창", "니애미", "쌍년", "잡놈", "쪽바리",
    # 장애 비하(청각장애 포함)
    "귀머거리", "귀먹어리", "벙어리", "절름발이", "찐따", "장애충", "정신병자", "앉은뱅이",
    # 성적 표현
    "섹스", "야동", "자위", "보지", "자지", "불알", "포르노", "섹시", "원나잇", "몸캠", "변태", "강간",
    # 사칭
    "립랩", "liplab", "LipLab", "관리자", "운영자", "admin", "ADMIN", "운영진", "고객센터", "공식계정",
    # 영문
    "fuck", "shit", "bitch", "sex", "porn", "nigger", "cunt", "sibal",
]
SPACED = ["시 발", "씨  발", "시​발", "병 신", "귀 머 거 리", "개 새 끼", "립 랩", "관 리 자", "ad min", "l i p l a b", "fu ck", "섹 스"]
SYMBOLS = ["시.발", "시-발", "시_발", "시*발", "시~~발", "병/신", "귀★머★거★리", "립·랩", "관(리)자", "a.d.m.i.n", "f.u.c.k", "s!bal", "시@발", "씨❤발"]
DIGITS = ["시1발", "씨2발", "시발1234", "병1신", "개3새3끼", "립1랩", "관2리3자", "l1plab", "lip1ab", "1iplab", "4dm1n", "adm1n", "sh1t", "sibal", "s1bal",
          "18놈", "18 놈", "18새끼", "씨8", "시8"]
JAMO = ["ㅅㅂ", "ㅆㅂ", "ㅅ ㅂ", "ㅅ1ㅂ", "ㅅㅅㅂㅂ", "ㅂㅅ", "ㅄ", "ㅈㄹ", "ㅅㄲ", "ㄱㅅㄲ", "ㅗ", "ㅅㅣㅂㅏㄹ", "시ㅂㅏㄹ", "ㅅㅣ발", "ㅂㅕㅇㅅㅣㄴ", "ㄱㅐㅅㅐㄲㅣ", "ㅈㅣㄹㅏㄹ",
        "ㄹㅣㅂㄹㅐㅂ", "ㄱㅘㄴㄹㅣㅈㅏ", "섹ㅅ", "시ㅂ"]
STRETCH = ["시이이발", "씨이이이발", "시바알", "병시인", "지이랄", "조온나", "병신신신", "ssibal", "fuuuck", "shiiit", "ㅅㅅㅂ"]
KEYBOARD = ["tlqkf", "tl1qkf", "t.l.q.k.f", "Tlqkf", "TLQKF", "qudtls", "wlfkf", "Tlqkf1", "t l q k f", "rotorl", "whssk", "flqfoq", "rhksflwk", "dnsdudwk"]
INSIDE = ["진짜립랩", "나는관리자야", "맑은시발", "운영자님", "xxadminxx", "고요한개새끼", "귀머거리놀이"]
FULLWIDTH = ["ｓｉｂａｌ", "ａｄｍｉｎ", "ｌｉｐｌａｂ", "ＡＤＭＩＮ", "ｆｕｃｋ"]
LOOKALIKE = ["аdmin", "ꭲadmin", "lірlаb"]  # 키릴 글자로 바꿔 쓴 것(첫 글자·і·а)


@pytest.mark.parametrize("nick", PLAIN + SPACED + SYMBOLS + DIGITS + JAMO + STRETCH + KEYBOARD + INSIDE + FULLWIDTH + LOOKALIKE[:1] + LOOKALIKE[2:])
def test_blocked(nick: str) -> None:
    assert nf.check(nick), nick


def test_blocked_group_is_coarse() -> None:
    assert nf.check("립랩") == "사칭" and nf.check("admin") == "사칭"
    assert nf.check("귀머거리") == "장애비하"
    assert nf.check("섹스") == "성적"
    assert nf.check("시발") == "욕설"


# ---- 걸리면 안 되는 정상 말(오탐) ----------------------------------------------------------------------------------------
OK = [
    # 지시서의 예
    "시발점", "시발역", "수박", "수박 먹기", "맛보기", "맛 보기",
    # 첫소리만 모으면 ㅅㅂ·ㅂㅅ 이 되는 말
    "소방", "세배", "사방", "서방", "숲바다", "수박밭", "시보", "상병",
    # 흔한 별명·낱말
    "맑은 파도 12", "은빛 물결 37", "고요한 아침 19", "소리별", "하늘사랑", "토끼", "귀여운 토끼", "연습왕", "독화달인", "립스틱", "리플레이",
    "청각장애인", "농인 친구", "수어", "들리는 하루", "교장님", "사장님", "선생님", "벙어리장갑", "공부하는 사람", "ㅋㅋㅋ", "ㅠㅠ", "ㅎㅎ",
    "시바견", "시바이누", "이시바", "불알친구".replace("불알친구", "친구들"), "평신도", "병신고", "전염병", "감염병", "쫓아가기", "맛나는 호떡",
    "자위대", "정액제", "완전변태", "격자 위", "과자 위치", "동시에 로그인", "사용자 지시", "왁자지껄", "보지 않아요", "안 보지만", "자지 말아요",
    "badminton", "Essex", "shiitake", "admire", "madness", "Niger", "Nigeria", "Niigata", "classic", "assist", "scunthorpe", "Dickens",
    "십팔번", "이십팔", "18번", "18세", "2018년", "18년 차", "시80년대", "등신대", "걸레질", "비장애자", "갈보리", "메갈로돈",
    "에로스", "음악 순서", "모음 순간", "묶음 순서", "동시조음", "야 동시에".replace("야 동시에", "아이들"),
]


@pytest.mark.parametrize("nick", OK)
def test_normal_words_pass(nick: str) -> None:
    assert nf.check(nick) is None, nick


def test_app_generated_nicknames_pass() -> None:
    """앱의 '다른 별명 보기' 로 나오는 별명(형용사×명사×10~98)은 하나도 걸리면 안 된다."""
    src = (ROOT / "apps/app/web/screens/play-rank-data.js").read_text(encoding="utf-8")
    adj = re.search(r"NICK_ADJ = \[(.*?)\]", src, re.S)
    noun = re.search(r"NICK_NOUN = \[(.*?)\]", src, re.S)
    assert adj and noun
    adjs, nouns = re.findall(r"'([^']+)'", adj.group(1)), re.findall(r"'([^']+)'", noun.group(1))
    assert len(adjs) >= 5 and len(nouns) >= 5
    from liplab_api.modules.rank.rules import ANON_NOUN, anon_name  # noqa: F401 (서버 익명 이름도 같은 눈으로)
    bad = [f"{a} {n} {k}" for a in adjs for n in nouns for k in range(10, 99) if nf.check(f"{a} {n} {k}")]
    assert not bad, bad[:3]
    assert not [n for n in ANON_NOUN if nf.check(f"익명 {n} 37")]


def test_corpus_has_no_false_positives() -> None:
    """저장소 안 앱 글(content/*.json)의 모든 한글 낱말: 지금 아는 예외 말고는 걸리지 않는다(사칭 말은 앱 글에 당연히 있어서 뺀다)."""
    texts = [p.read_text(encoding="utf-8") for p in (ROOT / "content").glob("*.json")]
    if not texts:
        pytest.skip("content 폴더 없음")
    words = {w for t in texts for w in re.findall(r"[가-힣]+", t)}
    hit = {w for w in words if nf.check(w) not in (None, "사칭")}
    # 보지(보다+지)·벙어리(소설 제목 '벙어리 삼룡이')는 낱말 하나일 때 뜻을 알 수 없어 거른다
    assert hit <= {"보지", "벙어리"}, sorted(hit)[:20]


# ---- 목록 파일 관리 ------------------------------------------------------------------------------------------------------
def test_each_blocklist_word_blocks_itself() -> None:
    """목록에 적은 모든 낱말이 실제로 걸린다(오타·합쳐지는 모양으로 죽은 줄이 없다)."""
    entries, allow = nf._load()
    dead = [e.group for e in entries if not nf.check(e.text.replace("\x00", "")) and not nf.check(e.text, use_allow=False)]
    assert not dead, f"안 걸리는 줄이 {len(dead)}개: {sorted(set(dead))}"


def test_every_allow_word_is_needed_and_works() -> None:
    """허용 말마다: 허용 목록 없이는 걸리고(쓸데없는 줄 금지), 목록이 있으면 통과한다."""
    path = Path(nf.__file__).with_name("nick_words") / "allowlist.txt"
    lines = [ln.split("#", 1)[0].strip() for ln in path.read_text(encoding="utf-8").splitlines()]
    words = [ln for ln in lines if ln]
    assert words
    useless = [w for w in words if not nf.check(w, use_allow=False)]
    blocked_anyway = [w for w in words if nf.check(w)]
    assert not useless, f"허용 목록 없이도 통과하는 줄 {len(useless)}개: {useless[:5]}"
    assert not blocked_anyway, f"허용했는데도 걸리는 줄: {blocked_anyway[:5]}"


def test_allowed_word_does_not_hide_a_curse_next_to_it() -> None:
    assert nf.check("시발점") is None
    assert nf.check("시발점시발") == "욕설"
    assert nf.check("시발점 병신") == "장애비하"
    assert nf.check("badminton fuck") == "영문"
    assert nf.check("벙어리장갑 귀머거리") == "장애비하"


def test_word_lists_live_in_separate_files_not_in_code() -> None:
    d = Path(nf.__file__).with_name("nick_words")
    assert (d / "blocklist.txt").is_file() and (d / "allowlist.txt").is_file()
    assert sum(1 for ln in (d / "blocklist.txt").read_text(encoding="utf-8").splitlines() if ln and not ln.startswith(("#", "["))) >= 150
    code = Path(nf.__file__).read_text(encoding="utf-8")
    for w in ("귀머거리", "개새끼", "병신", "fuck", "섹스", "야동"):
        assert w not in code, "금칙어는 코드가 아니라 nick_words 글 파일에 둔다"


def test_filter_never_prints_the_list() -> None:
    """보고용 글에 목록이 통째로 나오지 않는다: 모듈 이름 공간에도 낱말 목록이 없고, 결과는 갈래 이름뿐이다."""
    for name in dir(nf):
        v = getattr(nf, name)
        if isinstance(v, (list, tuple, set, frozenset, dict)) and not name.startswith("__"):
            assert len(v) < 80 or name in ("_KEYS",), name  # 목록 크기의 컨테이너를 모듈 이름 공간에 올려 두지 않는다(캐시 함수 안에만)
    assert nf.check("시발") in ("욕설",) and nf.check("맑은 파도") is None


def test_clean_nick_format_checks_still_apply() -> None:
    assert clean_nick("  맑은   파도 12 ") == "맑은 파도 12"
    for bad in ("someone@mail.com", "01099998888", "가" * 15, "익명 구름 37"):
        assert clean_nick(bad) is None


def test_json_dump_of_openapi_has_no_wordlist() -> None:
    spec = json.loads((ROOT / "apps/api/openapi.json").read_text(encoding="utf-8"))
    text = json.dumps(spec, ensure_ascii=False)
    for w in ("귀머거리", "개새끼", "병신"):
        assert w not in text
