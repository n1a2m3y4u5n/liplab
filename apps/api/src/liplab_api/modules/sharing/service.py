"""Link codes, links and the scoped read-only view (decision 0010)."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError

from ...deps import Ctx
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.keyring import OWNER_LEARNER, OWNER_USER
from ..auth.models import User
from ..entitlements.service import check_limit, require
from ..learners.models import LearnerProfile
from ..practice import digest as log_digest_out
from ..practice.models import PracticeLogSession
from ..practice.service import log_digest, to_ms
from . import derive
from .models import CareLink, LinkCode
from .schemas import (
    LearnerLinkOut, LinkCodeOut, LinkCodeStatus, SharedLearner, SharedView, SharingOut, ViewerLinkOut,
)

TABLE = "care_links"
CODE_TTL = timedelta(hours=24)
CODE_LEN = 8
# No 0/O, 1/I/L: a code read out over the phone or copied from paper stays unambiguous. 31^8 ≈ 8.5e11.
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_ALPHABET_SET = frozenset(ALPHABET)

# Granted by the learner, but also part of what the viewer's own plan opens (06-monetization §2.3: a guardian gets the
# weekly summary on the free plan, the detail with guardian.detail). Never applied to the learner's own controls.
SCOPE_GATES: dict[tuple[str, str], str] = {
    ("guardian", "sounds"): "guardian.detail",
    ("guardian", "sessions"): "guardian.detail",
}


# ---- codes -----------------------------------------------------------------------------------------------------------
def normalize_code(raw: str) -> str | None:
    """Upper-case, drop spaces and dashes; None unless exactly CODE_LEN characters of the alphabet."""
    code = "".join(ch for ch in raw.upper() if ch not in " -\t")
    if len(code) != CODE_LEN or not set(code) <= _ALPHABET_SET:
        return None
    return code


def code_hash(ctx: Ctx, code: str) -> str:
    # Key separation: a sub-key of the blind-index key. Without it a leaked table can't be brute-forced offline.
    key = hmac.new(ctx.settings.bidx_key_bytes, b"liplab:link-code:v1", hashlib.sha256).digest()
    return hmac.new(key, code.encode(), hashlib.sha256).hexdigest()


def new_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(CODE_LEN))


async def create_code(ctx: Ctx, learner: LearnerProfile) -> LinkCodeOut:
    """One live code per learner: the previous ones (used or not) are deleted first."""
    await ctx.db.execute(delete(LinkCode).where(LinkCode.learner_id == learner.id))
    expires = utcnow() + CODE_TTL
    for _ in range(3):
        code = new_code()
        row = LinkCode(id=uuid7(), learner_id=learner.id, created_by=ctx.user.id, code_hash=code_hash(ctx, code),
                       expires_at=expires)
        ctx.db.add(row)
        try:
            await ctx.db.commit()
        except IntegrityError:  # pragma: no cover - a 1 in 10^11 hash collision with another live code
            await ctx.db.rollback()
            await ctx.db.execute(delete(LinkCode).where(LinkCode.learner_id == learner.id))
            continue
        return LinkCodeOut(id=row.id, code=code, expires_at=expires)
    raise AppError(409, "CONFLICT")  # pragma: no cover


async def live_code(ctx: Ctx, learner_id: uuid.UUID) -> LinkCode | None:
    return (
        await ctx.db.execute(
            select(LinkCode).where(LinkCode.learner_id == learner_id, LinkCode.used_at.is_(None), LinkCode.expires_at > utcnow())
        )
    ).scalars().first()


async def revoke_codes(ctx: Ctx, learner_id: uuid.UUID) -> int:
    result = await ctx.db.execute(delete(LinkCode).where(LinkCode.learner_id == learner_id))
    return result.rowcount or 0


# ---- learner side ----------------------------------------------------------------------------------------------------
def email_hint(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:1]}•••@{domain}"


async def viewer_name(ctx: Ctx, link: CareLink) -> str:
    return await ctx.keys.open(OWNER_USER, link.viewer_user_id, TABLE, "viewer_name_enc", link.id, link.viewer_name_enc)


async def shown_label(ctx: Ctx, link: CareLink) -> str | None:
    if link.learner_label_enc is None:
        return None
    return await ctx.keys.open(OWNER_LEARNER, link.learner_id, TABLE, "learner_label_enc", link.id, link.learner_label_enc)


async def set_shown_label(ctx: Ctx, link: CareLink, label: str | None) -> None:
    if label is not None:
        link.learner_label_enc = await ctx.keys.seal(OWNER_LEARNER, link.learner_id, TABLE, "learner_label_enc", link.id, label)


async def learner_name_for_viewer(ctx: Ctx, link: CareLink, learner: LearnerProfile) -> str:
    """The name the learner chose for this viewer; else the profile name, unless that is the self default "나"."""
    label = await shown_label(ctx, link)
    if label:
        return label
    name = await ctx.keys.open(OWNER_LEARNER, learner.id, "learner_profiles", "display_name_enc", learner.id, learner.display_name_enc)
    return "학습자" if name.strip() in ("", "나") else name


async def learner_link_out(ctx: Ctx, link: CareLink) -> LearnerLinkOut:
    viewer = await ctx.db.get(User, link.viewer_user_id)
    email = await ctx.keys.open(OWNER_USER, viewer.id, "users", "email_enc", viewer.id, viewer.email_enc) if viewer else ""
    return LearnerLinkOut(
        id=link.id, role=link.role, status=link.status, scopes=list(link.scopes or []), viewer_name=await viewer_name(ctx, link),
        viewer_email_hint=email_hint(email), shown_name=await shown_label(ctx, link), created_at=link.created_at,
        approved_at=link.approved_at,
    )


async def overview(ctx: Ctx, learner: LearnerProfile) -> SharingOut:
    code = await live_code(ctx, learner.id)
    links = (
        await ctx.db.execute(select(CareLink).where(CareLink.learner_id == learner.id).order_by(CareLink.created_at, CareLink.id))
    ).scalars().all()
    return SharingOut(
        learner_kind=learner.kind,
        code=LinkCodeStatus(id=code.id, expires_at=code.expires_at) if code else None,
        links=[await learner_link_out(ctx, link) for link in links],
    )


async def learner_link(ctx: Ctx, learner: LearnerProfile, link_id: uuid.UUID) -> CareLink:
    link = await ctx.db.get(CareLink, link_id)
    if link is None or link.learner_id != learner.id:
        raise AppError(404, "NOT_FOUND")
    return link


def require_guardian_consent(learner: LearnerProfile, given: bool) -> bool:
    """A child profile's data is shared only with the guardian's explicit consent (05 §6.8, as for creating it)."""
    if learner.kind == "child" and not given:
        raise AppError(403, "CONSENT_REQUIRED", "아이의 기록을 보여 주려면 보호자 동의가 필요해요.", extra={"consent": "guardian_child"})
    return learner.kind == "child"


# ---- viewer side -----------------------------------------------------------------------------------------------------
def role_of(user: User) -> str:
    return "therapist" if user.kind == "therapist" else "guardian"


async def redeem(ctx: Ctx, raw_code: str, name: str) -> CareLink:
    code = normalize_code(raw_code)
    row = None
    if code is not None:
        row = (await ctx.db.execute(select(LinkCode).where(LinkCode.code_hash == code_hash(ctx, code)))).scalar_one_or_none()
    now = utcnow()
    if row is None or row.used_at is not None or row.expires_at <= now:
        await ctx.audit("share.redeem", outcome="denied", detail={"reason": "invalid" if row is None else "used_or_expired"})
        raise AppError(400, "LINK_CODE_INVALID")
    learner = await ctx.db.get(LearnerProfile, row.learner_id)
    if learner is None:  # pragma: no cover - cascade removes the code with the learner
        raise AppError(400, "LINK_CODE_INVALID")
    if learner.owner_user_id == ctx.user.id:
        raise AppError(409, "LINK_SELF")
    exists = (
        await ctx.db.execute(select(CareLink.id).where(CareLink.learner_id == learner.id, CareLink.viewer_user_id == ctx.user.id))
    ).scalar_one_or_none()
    if exists is not None:
        raise AppError(409, "LINK_EXISTS")
    role = role_of(ctx.user)
    # Seat count and insert as one step per viewer account (security review L3).
    async with ctx.state.user_locks.get(ctx.user.id):
        if role == "therapist":
            seats = (
                await ctx.db.execute(
                    select(func.count()).select_from(CareLink).where(CareLink.viewer_user_id == ctx.user.id, CareLink.role == "therapist")
                )
            ).scalar_one()
            await check_limit(ctx, "therapist.max_learners", seats)  # pending requests hold a seat too
        # Single use, also under concurrency: only one UPDATE can flip used_at.
        used = await ctx.db.execute(
            update(LinkCode).where(LinkCode.id == row.id, LinkCode.used_at.is_(None), LinkCode.expires_at > now).values(used_at=now)
        )
        if used.rowcount != 1:
            await ctx.db.rollback()
            raise AppError(400, "LINK_CODE_INVALID")
        link_id = uuid7()
        link = CareLink(
            id=link_id, learner_id=learner.id, viewer_user_id=ctx.user.id, role=role, status="pending", scopes=[],
            viewer_name_enc=await ctx.keys.seal(OWNER_USER, ctx.user.id, TABLE, "viewer_name_enc", link_id, name),
        )
        ctx.db.add(link)
        try:
            await ctx.db.commit()
        except IntegrityError as exc:  # the same viewer redeemed two codes for one learner at once
            await ctx.db.rollback()
            raise AppError(409, "LINK_EXISTS") from exc
    await ctx.audit("share.redeem", target=f"link:{link.id}", learner_id=learner.id, detail={"role": role})
    return link


async def viewer_link_out(ctx: Ctx, link: CareLink) -> ViewerLinkOut:
    active = link.status == "active"
    name = None
    if active:
        learner = await ctx.db.get(LearnerProfile, link.learner_id)
        if learner is not None:
            name = await learner_name_for_viewer(ctx, link, learner)
    return ViewerLinkOut(
        id=link.id, role=link.role, status=link.status, scopes=list(link.scopes or []) if active else [],
        learner_id=link.learner_id if active else None, learner_name=name, created_at=link.created_at,
        approved_at=link.approved_at if active else None,
    )


async def viewer_links(ctx: Ctx) -> list[CareLink]:
    return list(
        (
            await ctx.db.execute(
                select(CareLink).where(CareLink.viewer_user_id == ctx.user.id).order_by(CareLink.created_at, CareLink.id)
            )
        ).scalars()
    )


async def active_link(ctx: Ctx, learner_id: uuid.UUID) -> tuple[CareLink, LearnerProfile]:
    """The caller's approved link to this learner, or 404 (no link, still pending, cut, someone else's learner, or the
    learner's account is being deleted). Checked on every request, so a cut takes effect immediately."""
    link = (
        await ctx.db.execute(
            select(CareLink).where(
                CareLink.learner_id == learner_id, CareLink.viewer_user_id == ctx.user.id, CareLink.status == "active"
            )
        )
    ).scalar_one_or_none()
    learner = await ctx.db.get(LearnerProfile, learner_id) if link is not None else None
    owner = await ctx.db.get(User, learner.owner_user_id) if learner is not None else None
    if link is None or learner is None or owner is None or owner.status != "active":
        raise AppError(404, "NOT_FOUND")
    return link, learner


async def plan_allows(ctx: Ctx, key: str) -> bool:
    try:
        await require(ctx, key)  # during the beta: always true, and a would-block is counted
    except AppError as exc:
        if exc.code == "ENTITLEMENT_REQUIRED":
            return False
        raise
    return True


async def effective_scopes(ctx: Ctx, link: CareLink) -> tuple[list[str], list[str]]:
    """(what the viewer sees now, what the learner granted but the viewer's plan doesn't open yet)."""
    granted = list(link.scopes or [])
    locked = [s for s in granted if (link.role, s) in SCOPE_GATES and not await plan_allows(ctx, SCOPE_GATES[(link.role, s)])]
    return [s for s in granted if s not in locked], locked


async def shared_view(ctx: Ctx, learner_id: uuid.UUID) -> SharedView:
    link, learner = await active_link(ctx, learner_id)
    scopes, locked = await effective_scopes(ctx, link)
    now = utcnow()
    name = await learner_name_for_viewer(ctx, link, learner)
    data: dict[str, Any] = {
        "learner": SharedLearner(id=learner.id, display_name=name), "role": link.role, "scopes": scopes, "locked": locked,
        "since": link.approved_at or link.created_at, "generated_at": now,
    }
    if "summary" in scopes:  # start/end are plaintext columns: nothing is decrypted for a summary-only link
        spans = (
            await ctx.db.execute(
                select(PracticeLogSession.started_at, PracticeLogSession.ended_at).where(PracticeLogSession.learner_id == learner.id)
            )
        ).all()
        data["summary"] = derive.summary([(to_ms(a), to_ms(b)) for a, b in spans], to_ms(now))
    if {"sounds", "sessions", "effort"} & set(scopes):
        # One decryption (the learner's log digest), not one per session (security review H3).
        state = await log_digest(ctx, learner.id)
        if "sounds" in scopes:
            data["sounds"] = log_digest_out.sounds_out(state)
        if "sessions" in scopes:
            data["sessions"] = log_digest_out.sessions_out(state)
        if "effort" in scopes:
            data["effort"] = log_digest_out.effort_out(state)
    return SharedView.model_validate(data)
