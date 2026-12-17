"""Consents, data export and account deletion. Always free (06-monetization §1.1): no entitlement checks."""
from __future__ import annotations

import json
import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Response
from pydantic import Field, StrictBool, model_validator

from ...deps import Ctx, get_ctx, user_limit, user_rate_limit
from ...errors import AppError
from ...schemas import ApiModel
from ..auth.service import DELETE_CONFIRM_WORD, is_placeholder_email, verify_credentials, user_email
from ..hearing.service import strip_health_fields
from ..learners.models import LearnerProfile
from .models import ACCOUNT_CONSENTS, CONSENT_KINDS, LEARNER_CONSENTS
from .service import export_user, latest_consents, record_consent, request_deletion

from ..auth.exhibit import forbid_demo  # noqa: E402

router = APIRouter(tags=["privacy"], dependencies=[Depends(user_rate_limit)])


class ConsentIn(ApiModel):
    kind: Literal[CONSENT_KINDS]  # type: ignore[valid-type]
    version: str = Field(min_length=1, max_length=32)
    granted: StrictBool
    learner_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _scope(self) -> ConsentIn:
        if self.kind in LEARNER_CONSENTS and self.learner_id is None:
            raise ValueError("learnerId is required for this consent")
        if self.kind in ACCOUNT_CONSENTS and self.learner_id is not None:
            raise ValueError("account consent takes no learnerId")
        return self


class ConsentOut(ApiModel):
    kind: str
    version: str
    granted: bool
    learner_id: uuid.UUID | None
    created_at: datetime


class DeleteIn(ApiModel):
    password: str | None = Field(default=None, min_length=1, max_length=256)  # password accounts: re-authentication
    confirm_email: str | None = Field(default=None, min_length=1, max_length=254)  # social-only accounts: email re-entry


class DeleteOut(ApiModel):
    status: str
    purge_after: datetime


@router.get("/consents", response_model=list[ConsentOut])
async def consents_list(ctx: Ctx = Depends(get_ctx)) -> list[ConsentOut]:
    return [
        ConsentOut(kind=c.kind, version=c.version, granted=c.granted, learner_id=c.learner_id, created_at=c.created_at)
        for c in await latest_consents(ctx.db, ctx.user.id)
    ]


@router.post("/consents", response_model=ConsentOut, status_code=201)
async def consents_record(body: ConsentIn, ctx: Ctx = Depends(get_ctx)) -> ConsentOut:
    learner = None
    if body.learner_id is not None:
        learner = await ctx.db.get(LearnerProfile, body.learner_id)
        if learner is None or learner.owner_user_id != ctx.user.id:
            raise AppError(404, "NOT_FOUND")
    row = await record_consent(ctx.db, ctx.user.id, body.kind, body.version, body.granted, body.learner_id)
    stripped = False
    if body.kind == "health_data" and not body.granted and body.learner_id is not None:
        stripped = await strip_health_fields(ctx, body.learner_id)
        if learner is not None and learner.comm_mode_enc is not None:  # how they communicate goes with it
            learner.comm_mode_enc = None
            stripped = True
    await ctx.db.commit()
    await ctx.audit(
        "consent.change",
        learner_id=body.learner_id,
        detail={"kind": body.kind, "version": body.version, "granted": body.granted, "health_fields_removed": stripped},
    )
    return ConsentOut(kind=row.kind, version=row.version, granted=row.granted, learner_id=row.learner_id, created_at=row.created_at)


@router.post("/me/export", dependencies=[Depends(user_limit("privacy.export"))])
async def privacy_export(ctx: Ctx = Depends(get_ctx)) -> Response:
    """Everything we hold about the account and its learners, decrypted, as one JSON document."""
    forbid_demo(ctx)
    data = await export_user(ctx.db, ctx.keys, ctx.user)
    await ctx.audit("privacy.export", target=f"user:{ctx.user.id}")
    body = json.dumps(data, ensure_ascii=False, indent=1).encode("utf-8")
    return Response(
        body,
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="liplab-export.json"'},
    )


@router.delete("/me", response_model=DeleteOut, status_code=202)
async def privacy_delete_account(body: DeleteIn, response: Response, ctx: Ctx = Depends(get_ctx)) -> DeleteOut:
    """Lock now, purge after the grace period (rows deleted, every DEK destroyed). Undo with POST /auth/restore."""
    forbid_demo(ctx)
    email = await user_email(ctx, ctx.user)
    if ctx.user.password_hash:
        if not body.password:
            raise AppError(403, "REAUTH_FAILED")
        try:
            # Counts toward the login lock like any password check (security review M1): a stolen session can't be used
            # to guess the password through this route.
            await verify_credentials(ctx, email, body.password)
        except AppError as exc:
            if exc.code == "INVALID_CREDENTIALS":
                raise AppError(403, "REAUTH_FAILED") from exc
            raise
    else:
        typed = (body.confirm_email or "").strip()
        if is_placeholder_email(email):  # social sign-in without an email: nothing to retype, so the word 삭제
            if typed != DELETE_CONFIRM_WORD:
                raise AppError(403, "REAUTH_FAILED", f"'{DELETE_CONFIRM_WORD}'를 그대로 입력해 주세요.")
        elif not typed or typed.lower() != email.strip().lower():
            raise AppError(403, "REAUTH_FAILED", "가입한 이메일을 그대로 입력해 주세요.")
    purge_after = await request_deletion(ctx.db, ctx.user, ctx.settings.deletion_grace_days)
    await ctx.db.commit()
    response.delete_cookie(ctx.settings.cookie_name, path="/", secure=ctx.settings.cookie_secure, httponly=True, samesite="lax")
    await ctx.audit("privacy.delete_request", target=f"user:{ctx.user.id}", detail={"purge_after": purge_after.isoformat()})
    return DeleteOut(status="deleting", purge_after=purge_after)
