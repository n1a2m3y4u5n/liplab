"""Usage log intake (docs/ops/usage-log.md). Open to trial users (random device id) and to signed-in accounts.

Never fails the app: a bad event is counted, not an error. The limits are the same kind as the rest of the API: a per-IP
bucket (before anything else), a per-device bucket and a per-device daily event count."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Request

from ...deps import Ctx, Principal, current_principal, get_anon_ctx
from ...errors import AppError
from ...security.csrf import check_origin_if_present
from ...security.ratelimit import ip_limit
from .schemas import MAX_BODY, ClearIn, ClearOut, EventsIn, EventsOut
from .service import clear_mine, device_limit_subject, ingest, self_learner_id

router = APIRouter(prefix="/usage", tags=["usage"])


async def _optional_principal(request: Request, ctx: Ctx) -> Principal | None:
    """The signed-in account if the request carries a valid session; otherwise a trial user. A failed cookie/CSRF check is
    also a trial user (telemetry is never worth a 401/403 in the app's face), but a foreign Origin is refused."""
    has_auth = bool(request.headers.get("authorization") or request.cookies.get(ctx.settings.cookie_name))
    if has_auth:
        try:
            return await current_principal(request, ctx.db)
        except AppError as exc:
            if exc.code not in ("UNAUTHENTICATED", "CSRF_FAILED"):
                raise
    check_origin_if_present(request, ctx.settings)
    return None


@router.post("/events", response_model=EventsOut, dependencies=[Depends(ip_limit("usage.ingest"))], max_body_size=MAX_BODY)
async def usage_events(body: EventsIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> EventsOut:
    """A batch of events (at most 100, 64 KB). ``level`` 'errors' keeps only error events."""
    limiter = ctx.state.limiter
    subject = device_limit_subject(body.device_id, body.device_key)  # by key hash when present (U4), else device id
    limiter.check("usage.device", subject)
    limiter.check("usage.device.day", subject, cost=float(len(body.events)))
    principal = await _optional_principal(request, ctx)
    learner_id = await self_learner_id(ctx.db, principal.user.id) if principal else None
    accepted, rejected = await ingest(ctx.db, body, learner_id)
    await ctx.db.commit()
    return EventsOut(accepted=accepted, rejected=rejected)


@router.post("/clear", response_model=ClearOut, dependencies=[Depends(ip_limit("usage.clear"))], max_body_size=4096)
async def usage_clear(body: ClearIn, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> ClearOut:
    """'Delete my usage records' (turning collection off): this device's rows, plus the signed-in learner's from every device."""
    principal = await _optional_principal(request, ctx)
    learner_id = await self_learner_id(ctx.db, principal.user.id) if principal else None
    n = await clear_mine(ctx.db, body.device_id, learner_id, body.device_key, ctx.settings.usage_keyless_clear_until)
    await ctx.db.commit()
    return ClearOut(deleted=n)
