"""The practice-log digest (security review H3): reads decrypt one blob, not the whole log, and give the same numbers.

- pure: folding sessions in any arrival order (with the rebuild fallback for late, older sessions) == deriving from the
  whole log at once, for the web mastery vectors and a mixed log;
- API: a learner with 1,000 synced sessions; GET /progress, the shared view and homework progress each decrypt a
  constant number of fields (the digest), however long the log is, and match a full derivation of the restored log;
- a log that predates the digest, or a late older session, is rebuilt once (on that write, or on the first read).
"""
from __future__ import annotations

import json
import random
from copy import deepcopy
from datetime import date
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

import liplab_api.modules.practice.service as practice_service
import liplab_api.security.keyring as keyring
from conftest import Harness, User
from liplab_api.modules.homework.service import progress, today_kst, unit_days
from liplab_api.modules.practice import derive, digest
from liplab_api.modules.sharing import derive as share
from test_homework import assign
from test_practice_log import HOUR, MIN, as_stored, now_ms, pull_all, push, session, trial
from test_sharing import link_up, signup

VECTORS = json.loads((Path(__file__).parent / "fixtures" / "practice_mastery_vectors.json").read_text(encoding="utf-8"))
ALL = ["summary", "sounds", "sessions", "effort"]


def _ordered(sessions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The server's order for the fold: (startedAt, id), as practice rows were always read."""
    return sorted(sessions, key=lambda s: (s["startedAt"], s["id"]))


def _full(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    s = _ordered(sessions)
    return {
        "phonemes": derive.phoneme_mastery(s),
        "log": {"sessions": len(s), "trials": sum(len(x["trials"]) for x in s),
                "listeningSessions": sum(1 for x in s if derive.track_of(x) == "listen")},
        "sounds": share.sounds(s), "rows": share.session_rows(s), "effort": share.effort_points(s), "units": unit_days(s),
    }


def _from_digest(state: dict[str, Any]) -> dict[str, Any]:
    p = digest.progress_out(state)
    return {"phonemes": p["phonemes"], "log": p["practiceLog"], "sounds": digest.sounds_out(state),
            "rows": digest.sessions_out(state), "effort": digest.effort_out(state), "units": digest.units_out(state)}


def _arrive(sessions: list[dict[str, Any]], batches: list[list[dict[str, Any]]]) -> tuple[dict[str, Any], int]:
    """Feed batches like uploads do: extend, or rebuild from everything so far when extend refuses."""
    state, seen, rebuilds = digest.empty(), [], 0
    for batch in batches:
        seen += batch
        if not digest.extend(state, batch):
            state, rebuilds = digest.build(seen), rebuilds + 1
        state = json.loads(json.dumps(state))  # it is stored as JSON between uploads
    return state, rebuilds


def _mixed() -> list[dict[str, Any]]:
    out = deepcopy(VECTORS["cases"][0]["sessions"])
    base = max(s["endedAt"] for s in out) + HOUR
    for k in range(6):
        s = session(f"lip{k}", start=base + k * HOUR, n=4, unit="lips:closed", title="입술", focus="ㅁ·ㅂ", effort=k % 5 + 1)
        out.append(as_stored(s))
    for k in range(3):
        out.append(as_stored(session(f"u{k}", start=base + (10 + k) * HOUR, n=5, unit="l4:w1", effort=None)))
    return out


@pytest.mark.parametrize("case", [*VECTORS["cases"], {"name": "mixed-tracks", "sessions": _mixed()}],
                         ids=[*(c["name"] for c in VECTORS["cases"]), "mixed-tracks"])
def test_digest_equals_the_full_derivation_in_any_arrival_order(case: dict[str, Any]) -> None:
    sessions = case["sessions"]
    expected = _full(sessions)
    in_order = _ordered(sessions)
    state, rebuilds = _arrive(sessions, [in_order[k:k + 3] for k in range(0, len(in_order), 3)])
    assert rebuilds == 0 and _from_digest(state) == expected
    rng = random.Random(7)
    for _ in range(5):
        shuffled = sessions[:]
        rng.shuffle(shuffled)
        state, _ = _arrive(shuffled, [shuffled[k:k + 2] for k in range(0, len(shuffled), 2)])
        assert _from_digest(state) == expected


def test_late_older_listening_session_needs_a_rebuild_but_lipreading_does_not() -> None:
    s = _ordered(_mixed())
    listening = [x for x in s if derive.track_of(x) == "listen"]
    others = [x for x in s if derive.track_of(x) != "listen"]
    state = digest.build(listening[1:])
    before = json.dumps(state, sort_keys=True)
    assert digest.extend(state, [listening[0]]) is False and json.dumps(state, sort_keys=True) == before  # untouched
    assert digest.extend(state, others) is True  # lipreading / unit sessions don't touch the mastery fold


# ---- API ---------------------------------------------------------------------------------------------------------------
@pytest.fixture
def counted(monkeypatch: pytest.MonkeyPatch) -> dict[str, int]:
    """Counts every field decryption (KeyRing.open and the rebuild path) and every per-session open."""
    calls = {"fields": 0, "sessions": 0}
    real_field, real_rebuild_field, real_session = keyring.decrypt_field, practice_service.decrypt_field, practice_service.open_session

    def field(*a: Any) -> bytes:
        calls["fields"] += 1
        return real_field(*a)

    def rebuild_field(*a: Any) -> bytes:
        calls["fields"] += 1
        return real_rebuild_field(*a)

    async def one(keys: Any, row: Any) -> dict[str, Any]:
        calls["sessions"] += 1
        return await real_session(keys, row)

    monkeypatch.setattr(keyring, "decrypt_field", field)
    monkeypatch.setattr(practice_service, "decrypt_field", rebuild_field)
    monkeypatch.setattr(practice_service, "open_session", one)
    return calls


def _reads(learner: User, viewer: User, lid: str) -> dict[str, Any]:
    p = learner.get(f"/learners/{lid}/progress").json()
    v = viewer.get(f"/shared/{lid}").json()
    hw = viewer.get(f"/shared/{lid}/homework").json()
    return {"progress": p, "view": v, "homework": hw}


def test_reads_decrypt_a_constant_amount_for_a_long_log(harness_factory: Harness, counted: dict[str, int]) -> None:
    h = harness_factory
    h.start(rules={"practice.sync": (10_000, 100), "practice.sync.sessions": (10_000_000, 100), "api.write": (10_000, 100),
                   "api.read": (10_000, 100)})
    learner = signup(h)
    lid = learner.learner_id()
    base = now_ms() - 120 * 24 * HOUR
    units = ["s-j-ch", "vowels", "lips:closed", "l4:w1", "finals"]
    sent = []
    for k in range(1000):
        start = base + k * 2 * HOUR + 7 * MIN
        s = session(f"s{k:04d}", start=start, n=0, unit=units[k % len(units)], effort=None if k % 3 else k % 5 + 1)
        s["trials"] = [trial(start + (j + 1) * 3_000, correct=bool(j % 3), picked="사" if j % 3 else "자", voice=("f1", "m1", "f2")[j % 3])
                       for j in range(8)]
        sent.append(s)
    for k in range(0, 1000, 20):
        assert push(learner, lid, *sent[k:k + 20]).status_code == 200
    viewer = signup(h, "therapist")
    link_up(learner, lid, viewer, ALL)
    for target in ("L3", "lips:closed"):
        assert assign(viewer, lid, target=target).status_code == 201

    counted.update(fields=0, sessions=0)
    first = _reads(learner, viewer, lid)
    one_round = dict(counted)
    print(f"\nH3: progress + shared view + homework over 1,000 sessions decrypted {one_round}")
    assert one_round["sessions"] == 0  # no per-session decryption on any read path
    # Each request opens its digest once plus a handful of small fields (names, notes); nothing scales with 1,000.
    assert one_round["fields"] <= 12, one_round

    # Same numbers as deriving from the whole restored log (what the server did before the digest).
    restored = pull_all(learner, lid)
    full = _full(restored)
    assert first["progress"]["phonemes"] == full["phonemes"] and first["progress"]["practiceLog"] == full["log"]
    sounds = first["view"]["sounds"]
    assert sounds["phonemes"] == full["sounds"]["phonemes"] and sounds["listeningSessions"] == full["sounds"]["listeningSessions"]
    assert sounds["confusions"] == full["sounds"]["confusions"]
    assert first["view"]["sessions"] == full["rows"] and first["view"]["effort"] == full["effort"]
    today = today_kst()
    hws = {x["target"]: x for x in first["homework"]}
    for target, x in hws.items():
        hw = SimpleNamespace(target=target, start_on=date.fromisoformat(x["startOn"]), due_on=date.fromisoformat(x["dueOn"]))
        want = progress(hw, restored, today)  # type: ignore[arg-type]
        assert x["progress"] == {"thisWeek": want.this_week, "total": want.total, "lastAt": want.last_at}

    # A longer log costs the reads nothing more.
    more = []
    for k in range(1000, 1100):
        start = base + k * 2 * HOUR + 7 * MIN
        more.append(session(f"s{k:04d}", start=start, n=8))
    for k in range(0, 100, 20):
        assert push(learner, lid, *more[k:k + 20]).status_code == 200
    counted.update(fields=0, sessions=0)
    _reads(learner, viewer, lid)
    assert counted == one_round


def test_old_logs_and_late_sessions_are_rebuilt_once(h: Harness, counted: dict[str, int]) -> None:
    learner = signup(h)
    lid = learner.learner_id()
    t0 = now_ms() - 30 * HOUR
    assert push(learner, lid, *[session(f"a{k}", start=t0 + k * HOUR, n=4) for k in range(10)]).status_code == 200
    expected = learner.get(f"/learners/{lid}/progress").json()

    # A log from before the digest existed: the first read rebuilds (decrypting every session once) and saves it.
    h.exec("DELETE FROM practice_log_digests")
    counted.update(fields=0, sessions=0)
    assert learner.get(f"/learners/{lid}/progress").json() == expected
    assert counted["fields"] >= 10
    assert h.sql("SELECT sessions FROM practice_log_digests") == [(10,)]
    counted.update(fields=0, sessions=0)
    assert learner.get(f"/learners/{lid}/progress").json() == expected
    assert counted["fields"] <= 3

    # A device syncing an older listening session late: rebuilt on that upload, the next read is cheap again.
    late = session("late", start=t0 - 5 * HOUR, n=6)
    assert push(learner, lid, late).json()["created"] == 1
    counted.update(fields=0, sessions=0)
    after = learner.get(f"/learners/{lid}/progress").json()
    assert counted["fields"] <= 3
    full = _full(pull_all(learner, lid))
    assert after["phonemes"] == full["phonemes"] and after["practiceLog"] == full["log"]


def test_digest_is_sealed_and_goes_with_the_learner(h: Harness, user: User) -> None:
    lid = user.learner_id()
    assert push(user, lid, session("a", n=3)).status_code == 200
    (blob,) = h.sql("SELECT payload_enc FROM practice_log_digests")[0]
    assert blob.startswith("v1.") and "s-j-ch" not in blob and "ㅅ" not in blob
    assert user.delete(f"/learners/{lid}").status_code == 204
    assert h.sql("SELECT count(*) FROM practice_log_digests")[0][0] == 0
