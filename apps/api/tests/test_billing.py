"""06-monetization §6.3: catalog, checkout closed in beta, signed webhooks applied once each to the grant ledger."""
from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

from conftest import Harness, User
from liplab_api.ids import utcnow
from liplab_api.modules.billing.providers import DevProvider

SECRET = "dev-billing-secret-for-tests"


def send(h: Harness, events: list[dict[str, Any]], secret: str = SECRET):
    body = json.dumps({"events": events}, default=str).encode()
    sig = DevProvider(secret.encode()).sign(body)
    return h.client.post("/api/v1/billing/webhooks/dev", content=body,
                         headers={"Content-Type": "application/json", "X-Liplab-Signature": sig})


def plans(u: User) -> list[str]:
    return u.get("/me/entitlements").json()["plans"]


def user_id(h: Harness) -> str:
    return str(h.sql("SELECT id FROM users")[0][0])


def test_catalog_lists_prices_and_stays_closed_in_beta(user: User) -> None:
    body = user.get("/billing/catalog").json()
    assert body["open"] is False and body["betaAllFree"] is True
    by = {s["sku"]: s for s in body["skus"]}
    assert by["plus.month"]["priceKrw"] == 7900 and by["plus.year"]["perMonthKrw"] == 4917
    assert by["pass.plus.year"]["renews"] is False and not any(k.startswith("nanum.") for k in by)
    r = user.post("/billing/checkout", {"sku": "plus.month"})
    assert r.status_code == 409 and r.json()["code"] == "BETA_ALL_FREE"


def test_without_a_provider_checkout_is_unavailable_and_webhooks_404(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False)
    u = User(h)
    u.signup()
    assert u.get("/billing/catalog").json()["open"] is False
    r = u.post("/billing/checkout", {"sku": "plus.month"})
    assert r.status_code == 503 and r.json()["code"] == "BILLING_UNAVAILABLE"
    assert send(h, []).status_code == 404


def test_subscription_lifecycle(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False, billing_dev_secret=SECRET)
    u = User(h)
    u.signup()
    assert u.get("/billing/catalog").json()["open"] is True
    assert u.post("/billing/checkout", {"sku": "nanum.plus.year"}).status_code == 404
    ref = u.post("/billing/checkout", {"sku": "plus.month"}).json()["ref"]
    uid, now = user_id(h), utcnow()

    bought = {"id": "ev1", "kind": "purchased", "ref": ref, "user_id": uid, "plan": "plus",
              "period_end": (now + timedelta(days=30)).isoformat()}
    r = send(h, [bought])
    assert r.status_code == 200 and r.json()["outcomes"] == ["applied"]
    assert send(h, [bought]).json()["outcomes"] == ["duplicate"]  # providers resend; applied once
    assert plans(u) == ["plus"] and h.sql("SELECT count(*) FROM entitlement_grants")[0][0] == 1

    # failed renewal: features stay 7 days past the unpaid period end
    end = now + timedelta(days=30)
    send(h, [{"id": "ev2", "kind": "payment_failed", "ref": ref, "period_end": end.isoformat()}])
    (ends,) = h.sql("SELECT ends_at FROM entitlement_grants")[0]
    assert str(ends).startswith((end + timedelta(days=7)).date().isoformat())

    send(h, [{"id": "ev3", "kind": "refunded", "ref": ref}])
    assert plans(u) == ["basic"]
    assert h.sql("SELECT status FROM entitlement_grants")[0][0] == "revoked"

    # out-of-order event for an unknown subscription is kept, not applied
    assert send(h, [{"id": "ev4", "kind": "renewed", "ref": "other"}]).json()["outcomes"] == ["orphan"]


def test_bad_signature_and_bad_events_are_rejected(harness_factory: Harness) -> None:
    h = harness_factory
    h.start(beta_all_free=False, billing_dev_secret=SECRET)
    assert send(h, [{"id": "x", "kind": "renewed", "ref": "r"}], secret="wrong").status_code == 401
    assert send(h, [{"id": "x", "kind": "gift", "ref": "r"}]).status_code == 422
    assert h.sql("SELECT count(*) FROM billing_events")[0][0] == 0


def test_dev_provider_is_off_in_prod() -> None:
    from liplab_api.config import Settings
    from liplab_api.modules.billing.providers import providers_for
    from pydantic import SecretStr

    s = Settings.model_construct(env="prod", billing_dev_secret=SecretStr(SECRET))
    assert providers_for(s) == {}
