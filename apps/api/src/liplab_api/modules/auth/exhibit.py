"""전시 모드(작업 EXH): 자동 데모 로그인과 데모 사용자 잠금.

``LIPLAB_EXHIBIT_DEMO=true``일 때만 ``POST /auth/demo``가 열린다(아니면 404). 고정 데모 사용자(비밀번호 없음)를 없으면
만들고(몇 달 쓴 것처럼 연습 기록도 채움), 세션 쿠키를 준다. 데모 사용자는 계정 삭제·내보내기·전체 로그아웃·소셜 연결을
``EXHIBIT_LOCKED``(403)로 막는다.
"""
from __future__ import annotations

import hashlib
import random
from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select

from ...config import Settings
from ...deps import Ctx, get_anon_ctx
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.crypto import blind_index
from ...security.keyring import OWNER_USER
from ...security.ratelimit import ip_limit
from ..learners.models import LearnerProfile
from ..learners.service import create_learner, set_display_name
from ..practice.models import PracticeLogSession
from ..practice.schemas import PracticeLogIn
from ..practice.service import now_ms, upload
from ..privacy.service import record_consent
from .models import User
from .schemas import AuthOut
from .service import TERMS_VERSION, create_session, find_user, user_display_name, user_email

DEMO_EMAIL = "exhibit@liplab.demo"
DEMO_NAME = "남윤수"

router = APIRouter(tags=["auth"])


def is_demo_user(settings: Settings, user: User) -> bool:
    return user.email_bidx == blind_index(settings.bidx_key_bytes, DEMO_EMAIL)


def forbid_demo(ctx: Ctx) -> None:
    """데모 사용자가 부르면 403 EXHIBIT_LOCKED. 잠글 경로의 맨 앞에서 부른다."""
    if ctx.principal is not None and is_demo_user(ctx.settings, ctx.principal.user):
        raise AppError(403, "EXHIBIT_LOCKED")


# ---- 더미 연습 기록 ----------------------------------------------------------------------------------------------
_LISTEN = [("s-j-ch", "ㅅ·ㅈ 듣기", "ㅅ·ㅈ", [("소", "조"), ("사", "자"), ("서", "저"), ("수", "주")]),
           ("p-b-ph", "ㅂ·ㅍ 듣기", "ㅂ·ㅍ", [("공", "콩"), ("발", "팔"), ("불", "풀"), ("배", "패")]),
           ("m-n-ng", "ㅁ·ㄴ 듣기", "ㅁ·ㄴ", [("말", "날"), ("몸", "논"), ("무", "누"), ("미", "니")])]
_LIPS = [("lips:round", "둥근 입술 독화", "ㅗ·ㅜ", [("오이", "우유"), ("고", "구"), ("보", "부"), ("소", "수")]),
         ("lips:closed", "입술 닫힘 독화", "ㅁ·ㅂ", [("마", "바"), ("밤", "맘"), ("봄", "뭄"), ("비", "미")])]
_VOICES = ("f1", "m1", "f2", "m2")


def build_sessions(now_ms_value: int, today_index: int = 0) -> list[dict]:
    """최근 10주: 최근 4주는 매일, 그 앞 6주는 주 3~4일. 맞힘률이 55%에서 86%로 오른다. 날짜는 오늘 기준 상대 계산."""
    out: list[dict] = []
    day_ms = 86400_000
    for back in range(0, 70):
        rnd = random.Random(f"exh-{back}")
        if back >= 28 and rnd.random() > 0.5:
            continue
        progress = 1 - back / 70  # 0 → 1
        p_correct = 0.55 + 0.31 * progress
        kinds = [("listen", _LISTEN), ("lips", _LIPS)]
        for n in range(1 if back < 28 and back % 3 else 2):
            kind, bank = kinds[(back + n) % 2]
            unit, title, focus, pairs = bank[(back // 2 + n) % len(bank)]
            start = now_ms_value - back * day_ms - (10 + n * 3) * 3600_000 + rnd.randint(0, 20) * 60_000
            if back == 0:
                start = min(start, now_ms_value - (3 + n) * 3600_000)
            trials = []
            t = start + 20_000
            for _ in range(10 + rnd.randint(0, 2)):
                a, b = pairs[rnd.randrange(len(pairs))]
                answer, other = (a, b) if rnd.random() < 0.5 else (b, a)
                ok = rnd.random() < p_correct
                trials.append({
                    "at": t, "contrast": f"{a}/{b}"[:40], "options": [answer, other], "answer": answer,
                    "picked": answer if ok else other, "correct": ok, "retest": False, "hinted": False,
                    "ms": rnd.randint(1500, 6000), "voice": _VOICES[rnd.randrange(4)], "snr": None,
                })
                t += rnd.randint(7_000, 14_000)
            sid = hashlib.sha256(f"exh-{back}-{n}".encode()).hexdigest()[:24]
            out.append({
                "id": f"exh-{sid}", "unit": unit, "title": title, "focus": focus, "startedAt": start,
                "endedAt": t + 5_000, "effort": 2 + rnd.randint(0, 2), "trials": trials,
            })
    return out


async def seed_practice(ctx: Ctx, learner: LearnerProfile) -> int:
    """멱등: 연습 기록이 하나라도 있으면 아무것도 하지 않는다."""
    have = (
        await ctx.db.execute(
            select(func.count()).select_from(PracticeLogSession).where(PracticeLogSession.learner_id == learner.id)
        )
    ).scalar_one()
    if have:
        return 0
    sessions = build_sessions(now_ms())
    created = 0
    for i in range(0, len(sessions), 20):
        body = PracticeLogIn.model_validate({"sessions": sessions[i : i + 20]})
        created += (await upload(ctx, learner, body)).created
    return created


async def ensure_demo_user(ctx: Ctx) -> User:
    settings = ctx.settings
    bidx = blind_index(settings.bidx_key_bytes, DEMO_EMAIL)
    user = await find_user(ctx.db, bidx)
    if user is None:
        user_id = uuid7()
        await ctx.keys.create(OWNER_USER, user_id)
        user = User(
            id=user_id, email_bidx=bidx,
            email_enc=await ctx.keys.seal(OWNER_USER, user_id, "users", "email_enc", user_id, DEMO_EMAIL),
            password_hash=None, kind="self", status="active",
        )
        ctx.db.add(user)
        await ctx.db.flush()
        for kind in ("terms", "privacy"):
            await record_consent(ctx.db, user_id, kind, TERMS_VERSION, True)
        await create_learner(ctx.db, ctx.keys, user_id, "self", DEMO_NAME)
        await ctx.db.commit()
    learner = (
        await ctx.db.execute(
            select(LearnerProfile).where(LearnerProfile.owner_user_id == user.id, LearnerProfile.kind == "self")
        )
    ).scalar_one_or_none()
    if learner is not None:
        await seed_practice(ctx, learner)
        if await user_display_name(ctx, user) != DEMO_NAME:  # 이름이 바뀌었으면 갱신(멱등)
            await set_display_name(ctx.keys, learner, DEMO_NAME)
            await ctx.db.commit()
    return user


@router.post("/demo", response_model=AuthOut, dependencies=[Depends(ip_limit("auth.demo"))])
async def auth_demo(request: Request, response: Response, ctx: Ctx = Depends(get_anon_ctx)) -> AuthOut:
    if not ctx.settings.exhibit_demo:
        raise AppError(404, "NOT_FOUND")
    from .router import _auth_out  # 순환 import 피하려고 늦게 가져온다

    user = await ensure_demo_user(ctx)
    session, token = await create_session(ctx.db, ctx.settings, user.id, "web", request=ctx.request)
    await ctx.db.commit()
    await ctx.audit("auth.demo", actor_id=user.id, target=f"user:{user.id}")
    return await _auth_out(ctx, user, await user_email(ctx, user), session, token, response, ctx.settings)
