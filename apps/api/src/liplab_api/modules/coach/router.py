from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends

from ...deps import Ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ...security.ratelimit import hit_ip
from ..privacy.service import has_consent
from .schemas import ChatIn, ChatOut
from .service import BUSY_REPLY, LIMIT_REPLY, RULE_REPLY, chat, get_client

CONSENT_KIND = "coach_transfer"

router = APIRouter(prefix="/coach", tags=["coach"], dependencies=[Depends(user_rate_limit)])


def _sem(ctx: Ctx) -> asyncio.Semaphore:
    sem = getattr(ctx.state, "coach_sem", None)
    if sem is None:
        sem = asyncio.Semaphore(max(1, ctx.settings.coach_concurrency))
        ctx.state.coach_sem = sem
    return sem


@router.post("/chat", response_model=ChatOut)
async def coach_chat(body: ChatIn, ctx: Ctx = Depends(get_ctx)) -> ChatOut:
    """AI 코치와 한 번 주고받기. 로그인 필수. 한도를 넘거나 키가 없거나 실패해도 200 으로 정중한 안내(source)를 돌려준다.

    국외 이전 동의(consents 의 coach_transfer, 가장 최근 줄이 granted)가 없으면 403 CONSENT_REQUIRED — 앱은 동의 카드를 다시 보여 준다."""
    if not await has_consent(ctx.db, ctx.user.id, CONSENT_KIND):
        raise AppError(403, "CONSENT_REQUIRED", "AI 코치를 쓰려면 먼저 동의해 주세요.", extra={"consent": CONSENT_KIND})
    client = get_client(ctx.request.app, ctx.settings)
    if client is None:  # 키 없음: 세지 않고 규칙 추천으로
        await ctx.audit("coach.chat", outcome="rule", detail={"reason": "no_key"})
        return ChatOut(reply=RULE_REPLY, source="rule")
    limiter = ctx.state.limiter
    uid = str(ctx.user.id)
    ok_min, _ = limiter.hit("coach.minute", uid)
    ok_day, _ = limiter.hit("coach.day", uid) if ok_min else (False, 0.0)
    ok_ip, _ = hit_ip(ctx.state, ctx.settings, "coach.ip.day", ctx.ip) if ok_day else (False, 0.0)
    if not (ok_min and ok_day and ok_ip):
        await ctx.audit("coach.chat", outcome="limit", detail={"scope": "minute" if not ok_min else "day" if not ok_day else "ip"})
        return ChatOut(reply=LIMIT_REPLY if ok_min else BUSY_REPLY, source="limit")
    sem = _sem(ctx)
    if sem.locked():  # 전체 동시 호출 상한
        await ctx.audit("coach.chat", outcome="busy")
        return ChatOut(reply=BUSY_REPLY, source="busy")
    async with sem:
        out, usage = await chat(client, ctx.settings, body)
    await ctx.audit("coach.chat", outcome=out.source, detail={**usage, "plan": len(out.plan.items) if out.plan else 0})
    return out
