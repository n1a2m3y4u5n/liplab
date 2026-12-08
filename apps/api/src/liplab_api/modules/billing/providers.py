"""BillingProvider (06-monetization §6.3): start_checkout, handle_event, cancel, sync.

Only the dev provider exists today. Toss (billing key + our own monthly scheduler), Apple (App Store Server
Notifications v2) and Google (RTDN) need contracts, keys and store-policy checks first, which are owner actions.
Each becomes a class here that turns its verified webhook into ``EventIn`` values; nothing else in the app changes.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ...config import Settings
from ...errors import AppError

Kind = Literal["purchased", "renewed", "payment_failed", "canceled", "expired", "refunded"]
MAX_WEBHOOK_BYTES = 64 * 1024


class EventIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=128)  # the provider's event id: our idempotency key
    kind: Kind
    ref: str = Field(min_length=1, max_length=128)
    user_id: uuid.UUID | None = None  # purchased only: who started the checkout
    plan: str | None = Field(default=None, max_length=16)
    period_end: datetime | None = None  # purchased/renewed: paid until. payment_failed: the end that was not renewed


@dataclass(frozen=True)
class Checkout:
    provider: str
    ref: str
    redirect_url: str | None  # where the client goes to pay (None for the dev provider)


class BillingProvider(Protocol):
    name: str

    def start_checkout(self, user_id: uuid.UUID, sku: str) -> Checkout: ...
    def handle_event(self, body: bytes, headers: dict[str, str]) -> list[EventIn]: ...
    def cancel(self, ref: str) -> None: ...
    def sync(self, ref: str) -> list[EventIn]: ...


class DevProvider:
    """Local and test only. Events are JSON signed with HMAC-SHA256 in ``X-Liplab-Signature: sha256=<hex>``.
    It is the reference for every real provider: verify the signature before parsing, reject anything malformed."""

    name = "dev"

    def __init__(self, secret: bytes) -> None:
        self._secret = secret

    def sign(self, body: bytes) -> str:
        return "sha256=" + hmac.new(self._secret, body, hashlib.sha256).hexdigest()

    def start_checkout(self, user_id: uuid.UUID, sku: str) -> Checkout:
        return Checkout(provider=self.name, ref=f"dev_{uuid.uuid4().hex[:20]}", redirect_url=None)

    def handle_event(self, body: bytes, headers: dict[str, str]) -> list[EventIn]:
        if not hmac.compare_digest(headers.get("x-liplab-signature", ""), self.sign(body)):
            raise AppError(401, "BAD_SIGNATURE")
        try:
            raw = json.loads(body)
            return [EventIn.model_validate(e) for e in raw["events"]]
        except (ValueError, KeyError, TypeError, ValidationError) as e:
            raise AppError(422, "BAD_EVENT") from e

    def cancel(self, ref: str) -> None:  # nothing to call
        return None

    def sync(self, ref: str) -> list[EventIn]:
        return []


def providers_for(settings: Settings) -> dict[str, BillingProvider]:
    out: dict[str, BillingProvider] = {}
    secret = settings.billing_dev_secret
    if settings.env in ("dev", "test") and secret is not None and secret.get_secret_value():
        out["dev"] = DevProvider(secret.get_secret_value().encode())
    return out
