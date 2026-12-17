"""랭킹전 서버 계산. 순위는 리그(경기·주·단계)마다 '내 그 주 최고 기록'으로 매긴다."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ...deps import Ctx
from ...errors import AppError
from ...ids import kst_day, utcnow
from ..auth.models import User
from .models import RankProfile, RankRound, RankTier
from .nickfilter import blocked as nick_blocked
from .rules import (
    DAILY_ROUNDS,
    GAMES,
    ITEM_ID,
    TOP_TIER,
    GameRule,
    anon_name,
    clean_nick,
    days_left,
    league_name,
    promote_count,
    sort_key,
    week_label,
    week_start,
)
from .schemas import BoardOut, HofOut, HofRow, MyWeek, ProfileIn, ProfileOut, RankRow, RoundIn, RoundOut, WeekInfo

FUTURE_SLACK = timedelta(minutes=2)
HOF_WEEKS = 8
MY_WEEKS = 3


@dataclass
class Entry:
    user_id: uuid.UUID
    score: int
    time_ms: int
    at: datetime
    rank: int = 0


def _reject(reason: str) -> AppError:
    return AppError(422, "RANK_REJECTED", extra={"reason": reason})


def check_round(rule: GameRule, body: RoundIn) -> None:
    """기록이 그 경기에서 나올 수 있는 값인지 본다. 맞지 않으면 422 RANK_REJECTED(reason)."""
    if not rule.min_score <= body.score <= rule.max_score:
        raise _reject("score")
    if any(not ITEM_ID.match(i) for i in body.items):
        raise _reject("items")
    n = len(body.items)
    if rule.items_exact is not None and (n != rule.items_exact or len(set(body.items)) != n):
        raise _reject("items")
    if n > rule.items_max:
        raise _reject("items")
    if rule.higher_is_better and body.score > n:  # 맞힌 수는 본 문제 수보다 많을 수 없다
        raise _reject("score")
    if not rule.min_time <= body.time_sec <= rule.max_time:
        raise _reject("time")
    if body.time_sec < body.score * rule.min_sec_per_point:
        raise _reject("time")
    if not rule.higher_is_better and body.time_sec < 2 * n:  # 스무고개: 문제마다 최소 2초
        raise _reject("time")


# ---- 순위 -----------------------------------------------------------------------------------------------------------
async def standings(db: AsyncSession, game: str, week: date, tier: int) -> list[Entry]:
    """그 리그의 순위. 삭제를 기다리는 계정은 빠진다."""
    rule = GAMES[game]
    members = (
        select(RankTier.user_id)
        .join(User, User.id == RankTier.user_id)
        .where(RankTier.game == game, RankTier.week_start == week, RankTier.tier == tier, User.status == "active")
    )
    rows = (
        await db.execute(
            select(RankRound.user_id, RankRound.score, RankRound.time_ms, RankRound.created_at).where(
                RankRound.game == game, RankRound.week_start == week, RankRound.user_id.in_(members)
            )
        )
    ).all()
    best: dict[uuid.UUID, Entry] = {}
    for uid, score, time_ms, at in rows:
        cur = best.get(uid)
        if cur is None or sort_key(rule, score, time_ms, at) < sort_key(rule, cur.score, cur.time_ms, cur.at):
            best[uid] = Entry(uid, score, time_ms, at)
    out = sorted(best.values(), key=lambda e: sort_key(rule, e.score, e.time_ms, e.at))
    for i, e in enumerate(out, start=1):
        e.rank = i
    return out


async def _promoted(db: AsyncSession, user_id: uuid.UUID, game: str, week: date, tier: int) -> bool:
    rows = await standings(db, game, week, tier)
    k = promote_count(len(rows), tier)
    return any(e.user_id == user_id for e in rows[:k])


async def tier_for(db: AsyncSession, user_id: uuid.UUID, game: str, week: date) -> int:
    """그 주에 이 사람이 있는(있을) 리그. 정해진 줄이 있으면 그것, 없으면 지난 마지막 리그 + 그 주에 올라갔는지."""
    row = await db.get(RankTier, (user_id, game, week))
    if row is not None:
        return row.tier
    prev = (
        await db.execute(
            select(RankTier)
            .where(RankTier.user_id == user_id, RankTier.game == game, RankTier.week_start < week)
            .order_by(RankTier.week_start.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if prev is None:
        return 1
    if prev.tier < TOP_TIER and await _promoted(db, user_id, game, prev.week_start, prev.tier):
        return prev.tier + 1
    return prev.tier


async def _names(db: AsyncSession, game: str, me: uuid.UUID, ids: list[uuid.UUID]) -> dict[uuid.UUID, str]:
    """다른 사람: 별명을 켰으면 별명, 아니면 '익명 ○○'. 나: 켰으면 별명, 아니면 '나'. 이름·이메일은 쓰지 않는다."""
    profiles = (
        {p.user_id: p for p in (await db.execute(select(RankProfile).where(RankProfile.user_id.in_(ids)))).scalars()}
        if ids else {}
    )
    out = {}
    for uid in ids:
        p = profiles.get(uid)
        # 걸러내기 전에 저장된 별명이 지금 금칙어에 걸리면 별명 대신 익명 이름으로(저장된 값은 그대로 둔다)
        shown = p is not None and bool(p.nick) and bool((p.show or {}).get(game)) and not nick_blocked(p.nick)
        if uid == me:
            out[uid] = p.nick if shown else "나"
        else:
            out[uid] = p.nick if shown else anon_name(uid)
    return out


def _row(e: Entry, name: str, me: uuid.UUID) -> RankRow:
    return RankRow(rank=e.rank, name=name, score=e.score, time_sec=round(e.time_ms / 1000, 1), me=e.user_id == me)


# ---- 올리기 ---------------------------------------------------------------------------------------------------------
async def _my_best(db: AsyncSession, user_id: uuid.UUID, game: str, week: date) -> tuple[int, int] | None:
    rule = GAMES[game]
    rows = (
        await db.execute(
            select(RankRound.score, RankRound.time_ms, RankRound.created_at).where(
                RankRound.user_id == user_id, RankRound.game == game, RankRound.week_start == week
            )
        )
    ).all()
    if not rows:
        return None
    s, t, _ = min(rows, key=lambda r: sort_key(rule, r[0], r[1], r[2]))
    return s, t


async def submit(ctx: Ctx, body: RoundIn) -> RoundOut:
    user = ctx.user
    rule = GAMES[body.game]
    check_round(rule, body)
    now = utcnow()
    played = datetime.fromtimestamp(body.played_at / 1000, tz=UTC)
    if played > now + FUTURE_SLACK:
        raise _reject("played_at")
    week = week_start(now)
    if week_start(played) != week:
        raise AppError(409, "RANK_WEEK_CLOSED")  # 지난주 판은 늦게 와도 받지 않는다(지난주 순위는 바뀌지 않음)
    db = ctx.db
    time_ms = int(round(body.time_sec * 1000))
    async with ctx.state.user_locks.get(user.id):
        dup = (
            await db.execute(select(RankRound.id).where(RankRound.user_id == user.id, RankRound.round_key == body.round_id))
        ).scalar_one_or_none()
        if dup is not None:
            raise AppError(409, "RANK_DUPLICATE")
        today = kst_day(now)
        n_today = (
            await db.execute(
                select(func.count()).select_from(RankRound).where(
                    RankRound.user_id == user.id, RankRound.game == body.game, RankRound.kst_day == today
                )
            )
        ).scalar_one()
        if n_today >= DAILY_ROUNDS:
            raise AppError(429, "RANK_DAILY_LIMIT")
        prev_best = await _my_best(db, user.id, body.game, week)
        tier = await tier_for(db, user.id, body.game, week)
        if await db.get(RankTier, (user.id, body.game, week)) is None:
            db.add(RankTier(user_id=user.id, game=body.game, week_start=week, tier=tier))
        db.add(
            RankRound(
                user_id=user.id, game=body.game, round_key=body.round_id, week_start=week, kst_day=today,
                score=body.score, time_ms=time_ms, items=list(body.items), played_at=min(played, now), created_at=now,
            )
        )
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            raise AppError(409, "RANK_DUPLICATE") from None
    rows = await standings(db, body.game, week, tier)
    mine = next((e for e in rows if e.user_id == user.id), None)
    best = mine or Entry(user.id, body.score, time_ms, now)
    new_best = prev_best is None or sort_key(rule, body.score, time_ms, now) < sort_key(rule, prev_best[0], prev_best[1], now)
    return RoundOut(
        week_start=week, best_score=best.score, best_time_sec=round(best.time_ms / 1000, 1), new_best=new_best,
        rank=mine.rank if mine else None, league=league_name(tier),
    )


# ---- 순위표 ---------------------------------------------------------------------------------------------------------
async def board(ctx: Ctx, game: str, period: str, top: int) -> BoardOut:
    me = ctx.user.id
    db = ctx.db
    now = utcnow()
    this_week = week_start(now)
    week = this_week if period == "this" else this_week - timedelta(days=7)
    tier = await tier_for(db, me, game, week)
    rows = await standings(db, game, week, tier)
    shown = rows[:top]
    mine = next((e for e in rows if e.user_id == me), None)
    ids = [e.user_id for e in shown]
    if mine is not None and me not in ids:
        ids.append(me)
    names = await _names(db, game, me, ids)
    return BoardOut(
        game=game, period=period,
        week=WeekInfo(start=week, label=week_label(week), days_left=days_left(now) if period == "this" else None),
        league=league_name(tier), tier=tier, size=len(rows), promote=promote_count(len(rows), tier),
        top=[_row(e, names[e.user_id], me) for e in shown],
        me=_row(mine, names[me], me) if mine else None,
        played=mine is not None,
        my_weeks=await _my_weeks(db, me, game, this_week),
    )


async def _my_weeks(db: AsyncSession, me: uuid.UUID, game: str, this_week: date) -> list[MyWeek]:
    """이번 주 전 내 주간 최고 기록(최근 MY_WEEKS 주, 오래된 것부터)."""
    weeks = (
        await db.execute(
            select(RankTier.week_start, RankTier.tier)
            .where(RankTier.user_id == me, RankTier.game == game, RankTier.week_start < this_week)
            .order_by(RankTier.week_start.desc())
            .limit(MY_WEEKS)
        )
    ).all()
    out = []
    for wk, tier in reversed(weeks):
        best = await _my_best(db, me, game, wk)
        if best is not None:
            out.append(MyWeek(label=week_label(wk), score=best[0], league=league_name(tier)))
    return out


async def hall_of_fame(ctx: Ctx, game: str) -> HofOut:
    """지난 주들(최근 8주)마다 가장 높은 리그의 1위."""
    db = ctx.db
    me = ctx.user.id
    this_week = week_start(utcnow())
    since = this_week - timedelta(days=7 * HOF_WEEKS)
    tops = (
        await db.execute(
            select(RankTier.week_start, func.max(RankTier.tier))
            .where(RankTier.game == game, RankTier.week_start >= since, RankTier.week_start < this_week)
            .group_by(RankTier.week_start)
            .order_by(RankTier.week_start.desc())
        )
    ).all()
    picks: list[tuple[date, int, Entry]] = []
    for wk, tier in tops:
        for t in range(tier, 0, -1):  # 그 리그 사람이 모두 삭제 대기면 아래 리그
            rows = await standings(db, game, wk, t)
            if rows:
                picks.append((wk, t, rows[0]))
                break
    names = await _names(db, game, me, list({e.user_id for _, _, e in picks}))
    return HofOut(game=game, rows=[
        HofRow(week=week_label(wk), league=f"{league_name(t)} 1위", name=names[e.user_id], score=e.score,
               time_sec=round(e.time_ms / 1000, 1), me=e.user_id == me)
        for wk, t, e in picks
    ])


# ---- 별명 -----------------------------------------------------------------------------------------------------------
def _profile_out(p: RankProfile | None) -> ProfileOut:
    show = dict(p.show or {}) if p else {}
    return ProfileOut(nick=p.nick if p else None, show={g: bool(show.get(g)) for g in GAMES})


async def get_profile(ctx: Ctx) -> ProfileOut:
    return _profile_out(await ctx.db.get(RankProfile, ctx.user.id))


async def put_profile(ctx: Ctx, body: ProfileIn) -> ProfileOut:
    db = ctx.db
    nick = None
    if body.nick is not None:
        nick = clean_nick(body.nick)
        if nick is None:
            raise AppError(422, "RANK_NICK_INVALID")
        if nick_blocked(nick):  # 욕설·비하·성적 표현·사칭. 어느 말에 걸렸는지는 알려 주지 않는다
            raise AppError(422, "RANK_NICK_BLOCKED")
    async with ctx.state.user_locks.get(ctx.user.id):
        p = await db.get(RankProfile, ctx.user.id)
        if p is None:
            p = RankProfile(user_id=ctx.user.id, nick=None, show={}, updated_at=utcnow())
            db.add(p)
        if nick is not None:
            p.nick = nick
        if body.show is not None:
            p.show = {**(p.show or {}), **{g: bool(v) for g, v in body.show.items()}}
        p.updated_at = utcnow()
        await db.commit()
    return _profile_out(p)


# ---- 내보내기·지우기 -------------------------------------------------------------------------------------------------
async def export_user_rank(db: AsyncSession, user_id: uuid.UUID) -> dict:
    p = await db.get(RankProfile, user_id)
    rounds = (
        await db.execute(select(RankRound).where(RankRound.user_id == user_id).order_by(RankRound.created_at))
    ).scalars().all()
    tiers = (
        await db.execute(select(RankTier).where(RankTier.user_id == user_id).order_by(RankTier.week_start))
    ).scalars().all()
    return {
        "profile": {"nick": p.nick, "show": p.show} if p else None,
        "rounds": [
            {"game": r.game, "week_start": r.week_start.isoformat(), "score": r.score, "time_ms": r.time_ms,
             "items": r.items, "played_at": r.played_at.isoformat(), "created_at": r.created_at.isoformat()}
            for r in rounds
        ],
        "leagues": [{"game": t.game, "week_start": t.week_start.isoformat(), "league": league_name(t.tier)} for t in tiers],
    }


async def purge_user_rank(db: AsyncSession, user_id: uuid.UUID) -> None:
    for model in (RankRound, RankTier, RankProfile):
        await db.execute(delete(model).where(model.user_id == user_id))
    await db.flush()
