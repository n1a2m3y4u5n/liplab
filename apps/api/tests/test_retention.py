"""Retention pass (jobs/retention.py): what the privacy policy keeps only for a while is really deleted, and the audit
chain still verifies after its oldest rows go. (task SEC, 2026-12-14, LEGAL report weak point 1)"""
from __future__ import annotations

from datetime import UTC, datetime, timedelta

from conftest import API, Harness, User

from liplab_api.jobs.retention import prune_expired
from liplab_api.security.audit import verify_chain


def _run(h: Harness, now: datetime | None = None) -> dict[str, int]:
    app = h.client.app
    return h.call(prune_expired, app.state.sessionmaker, app.state.key_provider, app.state.audit, app.state.settings, now)


def _chain(h: Harness) -> tuple[bool, int]:
    async def check() -> tuple[bool, int]:
        async with h.client.app.state.sessionmaker() as db:
            return await verify_chain(db)

    return h.call(check)


def _ago(days: int) -> str:
    return (datetime.now(UTC) - timedelta(days=days)).replace(tzinfo=None).isoformat(sep=" ")


def _ticket(u: User, title: str) -> None:
    r = u.post("/support/tickets", {"email": "guest@example.com", "category": "usage", "title": title, "body": "본문이에요", "includeAppInfo": False})
    assert r.status_code == 201, r.text


def test_expired_tickets_go_with_their_messages_and_keys(h: Harness) -> None:
    anon = User(h)
    _ticket(anon, "오래된 문의")
    _ticket(anon, "새 문의")
    h.exec("UPDATE support_tickets SET retention_until = ? WHERE id = (SELECT id FROM support_tickets ORDER BY created_at, id LIMIT 1)", (_ago(1),))
    live = lambda: h.sql("SELECT count(*) FROM key_ring WHERE destroyed_at IS NULL")[0][0]  # noqa: E731
    before_keys = live()
    out = _run(h)
    assert out["support_tickets"] == 1
    assert h.sql("SELECT count(*) FROM support_tickets")[0][0] == 1
    assert live() < before_keys  # the ticket's key was destroyed (crypto-shredded)
    assert _run(h)["support_tickets"] == 0  # idempotent


def test_old_audit_rows_go_and_the_chain_still_verifies(h: Harness, user: User) -> None:
    user.post("/me/export")
    n_all = h.sql("SELECT count(*) FROM audit_log")[0][0]
    assert n_all >= 2
    oldest = h.sql("SELECT id FROM audit_log ORDER BY ts, id LIMIT 1")[0][0]
    h.exec("UPDATE audit_log SET ts = ? WHERE id = ?", (_ago(400), oldest))  # only the first row is past a year
    out = _run(h)
    assert out["audit_log"] == 1
    actions = [a for (a,) in h.sql("SELECT action FROM audit_log ORDER BY ts, id")]
    assert actions[-1] == "audit.prune"
    assert _chain(h) == (True, n_all)  # n_all - 1 left + the prune row


def test_cutting_the_chain_without_a_prune_record_is_still_caught(h: Harness, user: User) -> None:
    user.post("/me/export")
    first = h.sql("SELECT id FROM audit_log ORDER BY ts, id LIMIT 1")[0][0]
    h.exec("DELETE FROM audit_log WHERE id = ?", (first,))
    assert _chain(h)[0] is False


def test_deletion_requests_and_finished_jobs_are_kept_one_year_and_90_days(h: Harness, user: User) -> None:
    assert h.client.post(API + "/account/delete-request", json={"email": user.email}).status_code == 202
    assert h.client.post(API + "/account/delete-request", json={"email": "someone@example.com"}).status_code == 202
    h.settle()  # requests are written after the answer (background), so wait for both rows
    assert h.sql("SELECT count(*) FROM deletion_requests")[0][0] == 2
    h.exec("UPDATE deletion_requests SET created_at = ? WHERE id = (SELECT id FROM deletion_requests ORDER BY created_at, id LIMIT 1)", (_ago(366),))
    out = _run(h)
    assert out["deletion_requests"] == 1
    assert h.sql("SELECT count(*) FROM deletion_requests")[0][0] == 1
    assert out["jobs"] == 0


def test_nothing_due_deletes_nothing(h: Harness, user: User) -> None:
    anon = User(h)
    _ticket(anon, "지금 문의")
    out = _run(h)
    assert out["support_tickets"] == 0 and out["audit_log"] == 0 and out["deletion_requests"] == 0
    assert _chain(h)[0] is True
