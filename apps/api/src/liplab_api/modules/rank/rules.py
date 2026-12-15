"""랭킹전 규칙: 경기마다 기록 검사 기준, 주(월요일 00:00 KST 시작), 리그 승급, 별명·익명 이름.

리그 규칙(docs/app/rank-server.md 와 같다)
- 다섯 단계: 1 새싹 · 2 구리 · 3 은 · 4 금 · 5 별빛. 처음 하는 경기는 새싹부터.
- 한 주가 끝나면 리그마다 그 주 최고 기록 순위로 위 몇 명이 한 단계 올라간다: 5명까지, 단 그 리그 인원의 절반까지
  (혼자면 안 올라감, 2~3명이면 1명, 10명 이상이면 5명). 별빛은 맨 위라 그대로.
- 내려가지 않는다(앱이 '순위가 낮아도 리그는 내려가지 않아요'라고 약속함). 쉰 주가 있어도 마지막 리그를 이어 간다.
- 리그는 그 주 첫 판을 올릴 때 정해져 그 주 동안 바뀌지 않는다.
"""
from __future__ import annotations

import hashlib
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from ...ids import KST

LEAGUES = ("새싹 리그", "구리 리그", "은 리그", "금 리그", "별빛 리그")
TOP_TIER = len(LEAGUES)
MAX_PROMOTE = 5
DAILY_ROUNDS = 30  # 한 경기 하루 판 수(KST 하루)
ORD = ("첫째", "둘째", "셋째", "넷째", "다섯째")


@dataclass(frozen=True)
class GameRule:
    higher_is_better: bool  # twenty 는 적게 물을수록 위
    min_score: int
    max_score: int
    items_exact: int | None  # 이번 주 같은 문제 세트(수가 정해진 경기)
    items_max: int
    min_sec_per_point: float  # 한 점에 최소 이만큼은 걸린다(시간 하한)
    min_time: float
    max_time: float


GAMES: dict[str, GameRule] = {
    # 60초 동안 40낱말을 돌려 가며 고른다. 시계는 60초로 끝난다(틀린 답·설정 보는 동안은 멈춤).
    "lipread": GameRule(True, 1, 60, None, 200, 0.9, 59.0, 61.0),
    # 다섯 문제, 물어본 수(적을수록 위). 문제마다 답을 고르는 데 최소 2초.
    "twenty": GameRule(False, 1, 200, 5, 5, 0.0, 10.0, 3600.0),
    # 스무 문제 90초.
    "riddle": GameRule(True, 1, 20, 20, 20, 1.0, 1.0, 91.0),
    # 미션 여덟 개, 시간 제한 없음.
    "route": GameRule(True, 1, 8, 8, 8, 2.0, 1.0, 3600.0),
}
GAME_IDS = tuple(GAMES)
ITEM_ID = re.compile(r"^[A-Za-z0-9_.:\-가-힣]{1,64}$")


# ---- 주 ------------------------------------------------------------------------------------------------------------
def week_start(moment: datetime) -> date:
    """그 시각이 든 주의 월요일(KST)."""
    d = moment.astimezone(KST).date()
    return d - timedelta(days=d.weekday())


def week_bounds(start: date) -> tuple[datetime, datetime]:
    """주의 시작·끝 시각(UTC). 끝은 다음 월요일 00:00 KST(포함 안 함)."""
    begin = datetime(start.year, start.month, start.day, tzinfo=KST).astimezone(UTC)
    return begin, begin + timedelta(days=7)


def week_label(start: date) -> str:
    """'12월 셋째 주'. 그 주 목요일이 든 달·주차(앱 real-data.js seasonOf 와 같은 규칙)."""
    thu = start + timedelta(days=3)
    nth = min(5, (thu.day + 6) // 7)
    return f"{thu.month}월 {ORD[nth - 1]} 주"


def days_left(now: datetime) -> int:
    """일요일이면 1, 월요일이면 7."""
    return 7 - now.astimezone(KST).weekday()


# ---- 리그 ----------------------------------------------------------------------------------------------------------
def league_name(tier: int) -> str:
    return LEAGUES[max(1, min(TOP_TIER, tier)) - 1]


def promote_count(size: int, tier: int) -> int:
    """그 주 리그 인원 size 명 가운데 다음 주에 올라가는 사람 수."""
    if tier >= TOP_TIER or size < 2:
        return 0
    return min(MAX_PROMOTE, size // 2)


def sort_key(rule: GameRule, score: int, time_ms: int, at: datetime) -> tuple:
    """작을수록 위: 점수(높을수록/적을수록), 같으면 빠른 시간, 같으면 먼저 낸 기록."""
    return (-score if rule.higher_is_better else score, time_ms, at)


# ---- 이름 ----------------------------------------------------------------------------------------------------------
ANON_NOUN = ("물결", "바람", "아침", "파도", "구름", "햇살", "별빛", "소나무", "들판", "등불", "호수", "언덕")


def anon_name(user_id: uuid.UUID) -> str:
    """별명을 안 켠 사람: '익명 구름 37'. 계정 id 에서 늘 같게 나오고 거꾸로 알아낼 수 없다."""
    h = hashlib.sha256(b"liplab-rank-anon:" + user_id.bytes).digest()
    return f"익명 {ANON_NOUN[h[0] % len(ANON_NOUN)]} {10 + h[1] % 90}"


_BAD_NICK = re.compile(r"[@<>\/{}\[\]`]|https?:|www\.|^익명")
_CTRL = re.compile(r"[\x00-\x1f\x7f​-‏ -‮⁠-⁯﻿]")


def clean_nick(raw: str) -> str | None:
    """1~14자. 이메일·전화번호·주소처럼 보이는 것, '익명'으로 시작하는 것은 받지 않는다."""
    nick = re.sub(r"\s+", " ", _CTRL.sub("", raw or "")).strip()
    if not nick or len(nick) > 14 or _BAD_NICK.search(nick) or sum(c.isdigit() for c in nick) >= 5:
        return None
    return nick
