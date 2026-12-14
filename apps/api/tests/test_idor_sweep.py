"""작업 SEC: every API path that takes an id is tried by a second account with the first account's ids (IDOR).

The list of paths comes from the app's own OpenAPI document, so a new route with an id is covered without editing this
file. Account B must never get a 2xx for A's learner, session, ticket or device session, and A's data must be unchanged
afterwards."""
from __future__ import annotations

import re
import uuid

from conftest import Harness, User

PARAM = re.compile(r"\{([a-z_]+)\}")
# Path parameters that are not ids of someone's data (provider names, etc.).
NOT_OWNED = {"provider"}


def _a_with_data(h: Harness) -> tuple[User, dict[str, str]]:
    a = User(h)
    assert a.signup().status_code == 201
    lid = a.learner_id()
    a.grant("health_data", lid)
    ids = {"learner_id": lid}
    s = a.post(f"/learners/{lid}/sessions", {})
    assert s.status_code in (200, 201), s.text
    ids["session_id"] = s.json()["id"]
    t = a.post("/support/tickets", {"email": a.email, "category": "usage", "title": "A의 문의", "body": "A만 볼 수 있어야 해요.",
                                    "includeAppInfo": False})
    assert t.status_code == 201, t.text
    ids["ticket_id"] = t.json()["id"]
    return a, ids


def test_no_route_hands_one_account_another_accounts_data(h: Harness) -> None:
    a, ids = _a_with_data(h)
    a_auth_sessions = a.get("/auth/sessions").json()
    a_auth_session = a_auth_sessions[0]["id"]
    b = User(h)
    assert b.signup().status_code == 201

    spec = h.client.app.openapi()
    tried = 0
    leaks = []
    for path, ops in spec["paths"].items():
        names = PARAM.findall(path)
        if not names or set(names) <= NOT_OWNED:
            continue
        if path.startswith("/api/v1/auth/oauth") or path.startswith("/api/v1/billing/webhooks"):
            continue  # no owned ids (provider callbacks / signed webhooks, covered in test_oauth / test_billing)
        url = path.removeprefix("/api/v1")
        for name in names:
            if name == "session_id" and url.startswith("/auth/"):
                value = a_auth_session
            else:
                value = ids.get(name) or str(uuid.uuid4())
            url = url.replace("{" + name + "}", value)
        for method in ops:
            m = method.upper()
            kw = {} if m in ("GET", "DELETE") else {"json": {}}
            r = b.request(m, url, **kw)
            tried += 1
            if 200 <= r.status_code < 300:
                leaks.append((m, url, r.status_code, r.text[:200]))
            assert r.status_code != 500, (m, url, r.text[:200])
    assert tried >= 35, tried  # 39 (method, path) pairs on 2026-12-14
    assert not leaks, leaks

    # A is untouched: still signed in on the same device session, same learner, ticket still there
    assert a.get("/auth/session").status_code == 200
    assert any(s["id"] == a_auth_session for s in a.get("/auth/sessions").json())
    assert a.get(f"/learners/{ids['learner_id']}").status_code == 200
    assert a.get(f"/support/tickets/{ids['ticket_id']}").status_code == 200
    # and B's listings never show A's things
    assert all(x["id"] != ids["learner_id"] for x in b.get("/learners").json())
    assert ids["ticket_id"] not in b.get("/support/tickets").text
    assert b.get("/shared").status_code == 200 and ids["learner_id"] not in b.get("/shared").text
