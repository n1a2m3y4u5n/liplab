"""랭킹전 API. 로그인한 사람만. 남의 기록은 고칠 수 없고(내 계정 기록만 올림), 이름·이메일은 내보내지 않는다."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query

from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from ..auth.exhibit import forbid_demo
from .schemas import BoardOut, GameId, HofOut, ProfileIn, ProfileOut, RoundIn, RoundOut
from .service import board, get_profile, hall_of_fame, put_profile, submit

router = APIRouter(prefix="/rank", tags=["rank"], dependencies=[Depends(user_rate_limit)])


@router.post("/rounds", response_model=RoundOut, status_code=201, dependencies=[Depends(user_limit("rank.submit"))])
async def rank_submit(body: RoundIn, ctx: Ctx = Depends(get_ctx)) -> RoundOut:
    """랭킹전 한 판 결과. 이번 주(월요일 00:00 KST부터) 기록으로만 받는다. 같은 판 번호는 한 번만(409 RANK_DUPLICATE),
    지난주에 한 판은 409 RANK_WEEK_CLOSED, 나올 수 없는 값은 422 RANK_REJECTED, 하루 30판 넘으면 429 RANK_DAILY_LIMIT."""
    forbid_demo(ctx)
    out = await submit(ctx, body)
    await ctx.audit("rank.submit", target=f"user:{ctx.user.id}", detail={"game": body.game, "score": body.score})
    return out


@router.get("/board", response_model=BoardOut, dependencies=[Depends(user_limit("rank.read"))])
async def rank_board(
    ctx: Ctx = Depends(get_ctx),
    game: GameId = "lipread",
    period: Literal["this", "last"] = "this",
    top: int = Query(default=30, ge=1, le=30),
) -> BoardOut:
    """내 리그 순위: 위 ``top`` 명 + 내 줄 + 리그 인원·올라가는 수. 다른 사람은 별명을 켰을 때만 별명, 아니면 '익명 ○○'."""
    return await board(ctx, game, period, top)


@router.get("/hall-of-fame", response_model=HofOut, dependencies=[Depends(user_limit("rank.read"))])
async def rank_hall_of_fame(ctx: Ctx = Depends(get_ctx), game: GameId = "lipread") -> HofOut:
    """지난 8주 동안 주마다 가장 높은 리그 1위."""
    return await hall_of_fame(ctx, game)


@router.get("/me", response_model=ProfileOut)
async def rank_profile(ctx: Ctx = Depends(get_ctx)) -> ProfileOut:
    return await get_profile(ctx)


@router.put("/me", response_model=ProfileOut)
async def rank_profile_put(body: ProfileIn, ctx: Ctx = Depends(get_ctx)) -> ProfileOut:
    """순위표 별명(1~14자, 이메일·전화번호처럼 보이면 422 RANK_NICK_INVALID, 욕설·비하·성적 표현·사칭이면 422 RANK_NICK_BLOCKED)과
    경기마다 '순위표에 내 별명 보이기'."""
    return await put_profile(ctx, body)
