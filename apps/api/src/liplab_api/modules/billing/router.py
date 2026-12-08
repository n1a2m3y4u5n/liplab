"""Plan catalog, checkout and provider webhooks (06-monetization §6.3–6.4).

While beta_all_free is on, checkout is closed: there is nothing to pay for and no card is ever asked for (§1.2).
"""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Request

from ...deps import Ctx, get_anon_ctx, get_ctx, user_rate_limit
from ...errors import AppError
from ...schemas import ApiModel
from ..entitlements.service import BETA_FLAG, get_flag
from .catalog import SKUS
from .providers import MAX_WEBHOOK_BYTES, providers_for
from .service import apply_events

router = APIRouter(tags=["billing"])


class SkuOut(ApiModel):
    sku: str
    plan: str
    period: Literal["month", "year"]
    price_krw: int
    per_month_krw: int  # yearly prices are shown with the monthly equivalent (§6.4)
    renews: bool


class CatalogOut(ApiModel):
    open: bool  # False during beta, or when no payment provider is configured
    beta_all_free: bool
    skus: list[SkuOut]


class CheckoutIn(ApiModel):
    sku: str


class CheckoutOut(ApiModel):
    provider: str
    ref: str
    redirect_url: str | None


class WebhookOut(ApiModel):
    received: int
    outcomes: list[str]


@router.get("/billing/catalog", response_model=CatalogOut)
async def catalog(ctx: Ctx = Depends(get_anon_ctx)) -> CatalogOut:
    beta = bool(await get_flag(ctx.db, BETA_FLAG, False))
    skus = [
        SkuOut(
            sku=s.sku, plan=s.plan, period=s.period, price_krw=s.price_krw, renews=s.renews,
            per_month_krw=s.price_krw if s.period == "month" else round(s.price_krw / 12),
        )
        for s in SKUS.values()
        if not s.nanum  # 나눔 요금 is granted after a check, not listed for self-serve
    ]
    return CatalogOut(open=not beta and bool(providers_for(ctx.settings)), beta_all_free=beta, skus=skus)


@router.post("/billing/checkout", response_model=CheckoutOut, dependencies=[Depends(user_rate_limit)])
async def checkout(body: CheckoutIn, ctx: Ctx = Depends(get_ctx)) -> CheckoutOut:
    sku = SKUS.get(body.sku)
    if sku is None or sku.nanum:
        raise AppError(404, "UNKNOWN_SKU")
    if await get_flag(ctx.db, BETA_FLAG, False):
        raise AppError(409, "BETA_ALL_FREE")
    providers = providers_for(ctx.settings)
    if not providers:
        raise AppError(503, "BILLING_UNAVAILABLE")
    c = next(iter(providers.values())).start_checkout(ctx.user.id, sku.sku)
    await ctx.audit("billing.checkout", target=f"user:{ctx.user.id}", detail={"sku": sku.sku, "provider": c.provider})
    return CheckoutOut(provider=c.provider, ref=c.ref, redirect_url=c.redirect_url)


@router.post("/billing/webhooks/{provider}", response_model=WebhookOut)
async def webhook(provider: str, request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> WebhookOut:
    p = providers_for(ctx.settings).get(provider)
    if p is None:
        raise AppError(404, "NOT_FOUND")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_WEBHOOK_BYTES:
        raise AppError(413, "PAYLOAD_TOO_LARGE")
    body = await request.body()
    if len(body) > MAX_WEBHOOK_BYTES:
        raise AppError(413, "PAYLOAD_TOO_LARGE")
    events = p.handle_event(body, {k.lower(): v for k, v in request.headers.items()})
    outcomes = await apply_events(ctx.db, p.name, events)
    return WebhookOut(received=len(events), outcomes=outcomes)
