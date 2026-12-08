"""Field encryption at rest (§6.4): plaintext never reaches the DB file; KEK rotation; crypto-shredding."""
from __future__ import annotations

import os

import pytest

from conftest import Harness, User, make_settings, new_key
from liplab_api.security.crypto import (
    CryptoError,
    KeyDestroyed,
    StaticKeyProvider,
    blind_index,
    decrypt_field,
    encrypt_field,
    field_aad,
    new_dek,
    unwrap_dek,
    wrap_dek,
)
from liplab_api.security.keyring import KeyRing, rotate_kek

EMAIL = "plain.marker.7731@example.com"
NAME = "비밀이름마커"
LABEL = "LBLMARK9"
PROFILE = {
    "onboarded": True,
    "label": LABEL,
    "comm": "speech",
    "device": "ci-both",
    "ciActivated": "2025-03-14",
    "onset": "postlingual",
    "memory": "some",
    "selfRating": 4,
    "audiogram": [{"hz": 1000, "left": 87.5, "right": 92.5}, {"hz": 4000, "left": 101.5, "right": 99.5}],
    "reading": "fluent",
    "goals": ["phone", "meeting"],
    "minutes": 10,
    "check": {"detected": 5, "discrimination": 0.75, "words": 0.65},
}


def _seed(h: Harness) -> tuple[User, str]:
    u = User(h, email=EMAIL)
    assert u.signup(displayName=NAME).status_code == 201
    lid = u.learner_id()
    u.grant("health_data", lid)
    r = u.put(f"/learners/{lid}/hearing-profile", PROFILE)
    assert r.status_code == 200, r.text
    assert u.post(f"/learners/{lid}/sound-checks", {"kind": "words", "correct": 17, "total": 23}).status_code == 201
    return u, lid


def test_round_trip_and_tamper() -> None:
    dek = new_dek()
    tok = encrypt_field(dek, "안녕".encode(), field_aad("t", "c", "1"))
    assert tok.startswith("v1.") and decrypt_field(dek, tok, field_aad("t", "c", "1")).decode() == "안녕"
    with pytest.raises(CryptoError):
        decrypt_field(dek, tok, field_aad("t", "c", "2"))  # ciphertext moved to another row
    with pytest.raises(CryptoError):
        decrypt_field(dek, tok[:-2] + ("A" if tok[-2] != "A" else "B") + tok[-1], field_aad("t", "c", "1"))
    with pytest.raises(CryptoError):
        decrypt_field(new_dek(), tok, field_aad("t", "c", "1"))
    p = StaticKeyProvider({"v1": os.urandom(32)}, "v1")
    wrapped, ver = wrap_dek(p, dek, "learner", "abc")
    assert unwrap_dek(p, wrapped, ver, "learner", "abc") == dek
    with pytest.raises(CryptoError):
        unwrap_dek(p, wrapped, ver, "learner", "xyz")  # wrapped DEK bound to its owner
    k = os.urandom(32)
    assert blind_index(k, " Mixed@Example.com ") == blind_index(k, "mixed@example.com")


def test_database_never_holds_plaintext(h: Harness) -> None:
    u, lid = _seed(h)
    raw = h.raw_bytes()
    for marker in (EMAIL, EMAIL.split("@")[0], NAME, LABEL, "ci-both", "postlingual", "2025-03-14", "87.5", "101.5"):
        assert marker.encode("utf-8") not in raw, marker
    (email_enc,) = h.sql("SELECT email_enc FROM users")[0]
    (name_enc,) = h.sql("SELECT display_name_enc FROM learner_profiles")[0]
    payloads = h.sql("SELECT payload_enc, band_enc FROM hearing_profiles")
    checks = h.sql("SELECT result_enc FROM sound_checks")
    for v in (email_enc, name_enc, *[x for row in payloads for x in row], *[r for (r,) in checks]):
        assert v.startswith("v1.")
    # … while the API reads it all back.
    got = u.get(f"/learners/{lid}/hearing-profile").json()
    assert got["label"] == LABEL and got["device"] == "ci-both" and got["audiogram"][1]["left"] == 101.5
    assert u.get(f"/learners/{lid}").json()["displayName"] == NAME
    assert u.get("/auth/session").json()["user"]["email"] == EMAIL


def test_kek_rotation(harness_factory: Harness) -> None:
    h = harness_factory
    k1, k2, bidx, iph = new_key(), new_key(), new_key(), new_key()
    common = {"bidx_key": bidx, "ip_hmac_key": iph}
    h.start(make_settings(h.db_path, kek_v1=k1, **common))
    u, lid = _seed(h)
    assert {v for (v,) in h.sql("SELECT kek_version FROM key_ring")} == {"v1"}

    h.start(make_settings(h.db_path, kek_v1=k1, kek_v2=k2, kek_active="v2", **common))
    app = h.client.app

    async def rotate() -> int:
        async with app.state.sessionmaker() as db:
            n = await rotate_kek(db, app.state.key_provider)
            await db.commit()
            return n

    assert h.call(rotate) == 2  # the user's DEK and the learner's DEK
    assert {v for (v,) in h.sql("SELECT kek_version FROM key_ring")} == {"v2"}
    assert h.call(rotate) == 0

    # v1 retired: everything still opens with v2 alone.
    h.start(make_settings(h.db_path, kek_v1=None, kek_v2=k2, kek_active="v2", **common))
    assert u.login().status_code == 200
    assert u.get(f"/learners/{lid}/hearing-profile").json()["label"] == LABEL


def test_learner_delete_destroys_key(h: Harness) -> None:
    u, lid = _seed(h)
    (before,) = h.sql("SELECT payload_enc FROM hearing_profiles LIMIT 1")[0]
    assert u.delete(f"/learners/{lid}").status_code == 204
    assert h.sql("SELECT count(*) FROM hearing_profiles")[0][0] == 0
    row = h.sql("SELECT dek_wrapped, kek_version, destroyed_at FROM key_ring WHERE owner_type = 'learner'")[0]
    assert row[0] is None and row[1] is None and row[2] is not None
    app = h.client.app

    async def try_open() -> None:
        async with app.state.sessionmaker() as db:
            import uuid

            await KeyRing(db, app.state.key_provider).get("learner", uuid.UUID(lid))

    with pytest.raises(KeyDestroyed):
        h.call(try_open)
    assert before  # a backup copy of the ciphertext would be unreadable now
    assert ("learner.delete",) in h.sql("SELECT action FROM audit_log")
