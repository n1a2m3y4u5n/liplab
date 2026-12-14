"""Support inquiries: tickets, messages, EXIF-stripped image attachments, staff reply, privacy export/purge, rate limits."""
from __future__ import annotations

import importlib.util
import struct
import zlib
from datetime import timedelta
from pathlib import Path

from conftest import PASSWORD, Harness, User, make_settings
from liplab_api.config import API_ROOT
from liplab_api.ids import utcnow
from liplab_api.jobs.runner import run_due_jobs

_reply_spec = importlib.util.spec_from_file_location("support_reply", API_ROOT / "scripts" / "support_reply.py")
support_reply = importlib.util.module_from_spec(_reply_spec)
_reply_spec.loader.exec_module(support_reply)  # type: ignore[union-attr]


def _png_chunk(ctype: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)


def _sample_png_with_exif() -> bytes:
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = _png_chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    exif = _png_chunk(b"eXIf", b"Exif\x00\x00SECRET-GPS-DATA")
    text = _png_chunk(b"tEXt", b"Author\x00SECRET-AUTHOR")
    idat = _png_chunk(b"IDAT", zlib.compress(b"\x00\xff\x00\x00"))
    iend = _png_chunk(b"IEND", b"")
    return sig + ihdr + exif + text + idat + iend


def _sample_jpeg_with_exif() -> bytes:
    exif_payload = b"Exif\x00\x00CAMERA-GPS-SECRET"
    app1 = b"\xff\xe1" + struct.pack(">H", len(exif_payload) + 2) + exif_payload
    sof0 = b"\xff\xc0" + struct.pack(">H", 11) + b"\x08\x00\x01\x00\x01\x01\x01\x11\x00"
    sos = b"\xff\xda" + struct.pack(">H", 8) + b"\x01\x01\x00\x00\x3f\x00" + b"\x7f\x00"
    # Trailing polyglot after real EOI with fake trailing EOI must ALSO be stripped!
    trailing_polyglot = b"TRAILING-POLYGLOT-SECRET\xff\xd9"
    return b"\xff\xd8" + app1 + sof0 + sos + b"\xff\xd9" + trailing_polyglot


def _sample_webp_with_exif() -> bytes:
    vp8x = b"VP8X" + struct.pack("<I", 10) + bytes([0x08]) + b"\x00" * 9
    vp8l_data = b"\x2f\x00\x00\x00\x00"
    vp8l = b"VP8L" + struct.pack("<I", len(vp8l_data)) + vp8l_data + b"\x00"
    exif_data = b"WEBP-GPS-SECRET!"
    exif = b"EXIF" + struct.pack("<I", len(exif_data)) + exif_data
    body = b"WEBP" + vp8x + vp8l + exif
    return b"RIFF" + struct.pack("<I", len(body)) + body


def test_anonymous_ticket_lookup_encryption_and_expiry(h: Harness) -> None:
    anon = User(h)
    r = anon.post(
        "/support/tickets",
        {
            "email": "guest-help@example.com",
            "category": "usage",
            "title": "소리가 작아요",
            "body": "보청기 연결 시 소리가 조금 작게 들려요.",
            "includeAppInfo": False,
            "appInfo": {"screenPath": "/practice/listen", "deviceKind": "mobile", "appVersion": "0.1.0"},
        },
    )
    assert r.status_code == 201, r.text
    created = r.json()
    assert created["ticketNo"].startswith("LP-")
    assert created["status"] == "open"
    assert created["lookupToken"]

    # Raw DB bytes must not contain plaintext email, title, body, or lookup token.
    raw = h.raw_bytes()
    assert b"guest-help@example.com" not in raw
    assert "소리가 작아요".encode() not in raw
    assert "보청기 연결".encode() not in raw
    assert created["lookupToken"].encode() not in raw

    # The server sends no mail (the operator writes back by hand): no mail job, the address was asked for and kept sealed
    assert h.sql("SELECT count(*) FROM jobs WHERE kind = 'mail.send'")[0][0] == 0
    assert created["email"] == "guest-help@example.com" and created["wantsEmail"] is True

    # Lookup succeeds with ticketNo + token; includeAppInfo=False so appInfo is None
    lk = anon.post("/support/lookup", {"ticketNo": created["ticketNo"], "token": created["lookupToken"]})
    assert lk.status_code == 200, lk.text
    detail = lk.json()
    assert detail["title"] == "소리가 작아요"
    assert detail["appInfo"] is None
    assert len(detail["messages"]) == 1

    # Anonymous follow-up message works
    fu = anon.post(
        "/support/lookup/messages",
        {"ticketNo": created["ticketNo"], "token": created["lookupToken"], "body": "아이폰에서 그래요."},
    )
    assert fu.status_code == 201

    # Wrong token refused
    bad = anon.post("/support/lookup", {"ticketNo": created["ticketNo"], "token": "wrong-token-value-1234567890"})
    assert bad.status_code == 404 and bad.json()["code"] == "SUPPORT_TOKEN_INVALID"

    # Expired token (after 30 days) refused
    assert h.exec("UPDATE support_tickets SET access_token_expires_at = '2000-01-01 00:00:00.000000'") == 1
    exp = anon.post("/support/lookup", {"ticketNo": created["ticketNo"], "token": created["lookupToken"]})
    assert exp.status_code == 404 and exp.json()["code"] == "SUPPORT_TOKEN_INVALID"


def test_logged_in_ticket_staff_reply_idor_export_and_purge(h: Harness, user: User) -> None:
    r = user.post(
        "/support/tickets",
        {
            "email": user.email,
            "category": "bug",
            "title": "화면이 멈춰요",
            "body": "독화 연습 3번째 문제에서 버튼이 안 눌려요.",
            "includeAppInfo": True,
            "appInfo": {"screenPath": "/practice/lipread", "deviceKind": "desktop", "appVersion": "round5"},
        },
    )
    assert r.status_code == 201, r.text
    created = r.json()
    tid = created["id"]

    # List & detail for owner
    lst = user.get("/support/tickets").json()
    assert len(lst) == 1 and lst[0]["ticketNo"] == created["ticketNo"]
    det = user.get(f"/support/tickets/{tid}").json()
    assert det["appInfo"]["screenPath"] == "/practice/lipread"

    # IDOR check: another user gets 404
    other = User(h)
    assert other.signup().status_code == 201
    assert other.get(f"/support/tickets/{tid}").status_code == 404
    assert other.post(f"/support/tickets/{tid}/messages", {"body": "침입"}).status_code == 404

    # Staff replies via CLI helper -> status becomes answered & staff message appears
    h.call(support_reply.reply_ticket, created["ticketNo"], "확인해서 고쳤어요! 새로고침해 보세요.", "answered", h.settings)
    det2 = user.get(f"/support/tickets/{tid}").json()
    assert det2["status"] == "answered"
    assert len(det2["messages"]) == 2
    assert det2["messages"][1]["authorRole"] == "staff"
    assert "고쳤어요" in det2["messages"][1]["body"]
    # the answer lives in the app; the server queues no mail for it
    assert h.sql("SELECT count(*) FROM jobs WHERE kind = 'mail.send'")[0][0] == 0

    # User adds follow-up -> reopens to 'open'
    assert user.post(f"/support/tickets/{tid}/messages", {"body": "고맙습니다, 잘 돼요!"}).status_code == 201
    det3 = user.get(f"/support/tickets/{tid}").json()
    assert det3["status"] == "open" and len(det3["messages"]) == 3

    # Privacy export contains decrypted support tickets and messages
    exp = user.post("/me/export")
    assert exp.status_code == 200
    tickets_exp = exp.json()["support_tickets"]
    assert len(tickets_exp) == 1 and tickets_exp[0]["title"] == "화면이 멈춰요"
    assert len(tickets_exp[0]["messages"]) == 3

    # Account deletion + purge removes tickets and destroys ticket DEKs
    assert user.delete("/me", {"password": PASSWORD}).status_code == 202
    app = h.client.app

    async def run_purge():
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=10))

    h.call(run_purge)
    assert h.sql("SELECT count(*) FROM support_tickets WHERE id = ?", (tid.replace("-", ""),))[0][0] == 0
    assert h.sql("SELECT count(*) FROM support_messages")[0][0] == 0


def test_image_validation_exif_stripping_and_limits(h: Harness, user: User) -> None:
    # Fake PNG (HTML disguised) rejected
    bad = user.request("POST", "/support/attachments?filename=evil.png", content=b"<html><script>1</script></html>", headers={"Content-Type": "image/png"})
    assert bad.status_code == 415 and bad.json()["code"] == "INVALID_IMAGE"

    # Over 5 MB rejected with 413
    too_big = user.request("POST", "/support/attachments?filename=big.png", content=b"\x89PNG\r\n\x1a\n" + b"0" * (5 * 1024 * 1024 + 10), headers={"Content-Type": "image/png"})
    assert too_big.status_code == 413

    # Upload 3 valid images (PNG, JPEG, WebP) each containing EXIF secrets
    samples = [
        ("a.png", "image/png", _sample_png_with_exif(), b"SECRET-GPS-DATA"),
        ("b.jpg", "image/jpeg", _sample_jpeg_with_exif(), b"CAMERA-GPS-SECRET"),
        ("c.webp", "image/webp", _sample_webp_with_exif(), b"WEBP-GPS-SECRET!"),
    ]
    refs = []
    for fname, ctype, raw, secret in samples:
        r = user.request("POST", f"/support/attachments?filename={fname}", content=raw, headers={"Content-Type": ctype})
        assert r.status_code == 201, (fname, r.text)
        refs.append({"id": r.json()["id"], "claimToken": r.json()["claimToken"]})

    # 4th attachment exceeds max 3 on ticket creation
    r4 = user.request("POST", "/support/attachments?filename=d.png", content=_sample_png_with_exif(), headers={"Content-Type": "image/png"})
    assert r4.status_code == 201
    extra_ref = {"id": r4.json()["id"], "claimToken": r4.json()["claimToken"]}
    too_many = user.post(
        "/support/tickets",
        {"email": user.email, "category": "other", "title": "4장", "body": "초과", "attachments": refs + [extra_ref]},
    )
    assert too_many.status_code == 422

    # Claim token mismatch refused
    bad_claim = user.post(
        "/support/tickets",
        {"email": user.email, "category": "other", "title": "도용", "body": "도용", "attachments": [{"id": refs[0]["id"], "claimToken": "wrong-claim-token-1234"}]},
    )
    assert bad_claim.status_code == 403

    # Create ticket with 3 valid images -> download each & verify EXIF secrets are stripped!
    ok = user.post(
        "/support/tickets",
        {"email": user.email, "category": "bug", "title": "스크린샷 첨부", "body": "그림 3장이에요", "attachments": refs},
    )
    assert ok.status_code == 201, ok.text
    tid = ok.json()["id"]
    det = user.get(f"/support/tickets/{tid}").json()
    assert len(det["attachments"]) == 3

    for att, (_, expected_mime, _, secret) in zip(det["attachments"], samples, strict=True):
        img_resp = user.get(f"/support/tickets/{tid}/attachments/{att['id']}")
        assert img_resp.status_code == 200
        assert img_resp.headers["content-type"].startswith(expected_mime)
        assert secret not in img_resp.content
        assert b"TRAILING-POLYGLOT-SECRET" not in img_resp.content

    # Anonymous lookup attachment uses POST body (no token in query string)
    lk_att = User(h).post(
        f"/support/lookup/attachments/{det['attachments'][0]['id']}",
        {"ticketNo": ok.json()["ticketNo"], "token": ok.json()["lookupToken"]},
    )
    assert lk_att.status_code == 200 and lk_att.headers["content-type"].startswith("image/png")

    # Account purge also destroys DEKs of unattached uploads (r4 was never attached)
    r4_id = extra_ref["id"].replace("-", "")
    assert h.sql("SELECT destroyed_at FROM key_ring WHERE owner_type='attachment' AND owner_id=?", (r4_id,)) == [(None,)]
    assert user.delete("/me", {"password": PASSWORD}).status_code == 202
    app = h.client.app

    async def run_purge():
        return await run_due_jobs(app.state.sessionmaker, app.state.key_provider, app.state.audit, utcnow() + timedelta(days=10))

    h.call(run_purge)
    destroyed_row = h.sql("SELECT destroyed_at FROM key_ring WHERE owner_type='attachment' AND owner_id=?", (r4_id,))
    assert destroyed_row and destroyed_row[0][0] is not None


def test_support_rate_limits_anon_and_user(harness_factory: Harness) -> None:
    harness_factory.start(
        make_settings(
            harness_factory.db_path,
            rules={"support.create.ip": (5, 0.0001), "support.create.user": (3, 0.0001)},
        )
    )
    anon = User(harness_factory)
    anon_codes = [
        anon.post("/support/tickets", {"email": f"g{i}@example.com", "category": "usage", "title": "질문", "body": "내용"}).status_code
        for i in range(6)
    ]
    assert anon_codes == [201, 201, 201, 201, 201, 429]

    u = User(harness_factory)
    assert u.signup().status_code == 201
    user_codes = [
        u.post("/support/tickets", {"email": u.email, "category": "suggestion", "title": "제안", "body": "내용"}).status_code
        for i in range(4)
    ]
    assert user_codes == [201, 201, 201, 429]
