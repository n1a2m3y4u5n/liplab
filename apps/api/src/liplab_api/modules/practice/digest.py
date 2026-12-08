"""Per-learner digest of the practice log: everything the read paths need, folded once (security review H3).

Progress (``GET /learners/{id}/progress``), the shared view (sounds, sessions, effort) and homework progress used to
decrypt the learner's whole log on every request. The digest keeps the derived state instead, sealed with the learner's
DEK like the log itself (``practice_log_digests.payload_enc``), and is brought up to date when sessions arrive:

- order-free parts are sums or bounded "newest N" lists, so new sessions are simply added: counts, first-try mix-up
  pairs, per-unit per-day counts for homework, the newest 60 session rows, the newest 60 effort ratings;
- per-phoneme mastery is an ordered fold (EWMA + hold, ``derive.fold_mastery``). Sessions are folded in
  ``(startedAt, id)`` order and the digest remembers the last one (``wm``). A new listening session after it is folded
  on; one before it (a device syncing old sessions late) makes the caller rebuild from the whole log once, on the
  write path.

Reads decrypt one blob, whatever the log size. The numbers are the same as the per-request derivation (and so the
same as the web): ``tests/test_practice_digest.py`` checks digest == full derivation, also for out-of-order arrival.
"""
from __future__ import annotations

from typing import Any

from ..sharing import derive as share
from .derive import fold_mastery, mastery_out, mastery_state, track_of

VERSION = 1


def empty() -> dict[str, Any]:
    return {
        "v": VERSION, "sessions": 0, "trials": 0, "listen": 0, "wm": None, "mastery": mastery_state(), "pairs": {},
        "rows": [], "effort": [], "units": {},
    }


def _key(s: dict[str, Any]) -> tuple[int, str]:
    return s["startedAt"], s["id"]


def _add(state: dict[str, Any], s: dict[str, Any]) -> None:
    """The order-free parts."""
    state["sessions"] += 1
    state["trials"] += len(s["trials"])
    if track_of(s) == "listen":
        state["listen"] += 1
        share.add_pairs(state["pairs"], s)
    rows = state["rows"]  # newest first by (startedAt, id), at most MAX_SESSION_ROWS
    rows.append(share.session_row(s))
    rows.sort(key=lambda r: (r["startedAt"], r["id"]), reverse=True)
    del rows[share.MAX_SESSION_ROWS:]
    if s.get("effort") is not None:  # oldest first, the latest MAX_EFFORT_POINTS rated sessions
        effort = state["effort"]
        effort.append([s["startedAt"], s["id"], s["effort"]])
        effort.sort(key=lambda e: (e[0], e[1]))
        del effort[:-share.MAX_EFFORT_POINTS]
    day = share.kst_date(s["startedAt"]).isoformat()
    cell = state["units"].setdefault(s["unit"], {}).setdefault(day, [0, 0])
    cell[0] += 1
    cell[1] = max(cell[1], s["endedAt"])


def extend(state: dict[str, Any], sessions: list[dict[str, Any]]) -> bool:
    """Add new sessions in place. False (and ``state`` untouched) when a listening session sorts before the last one
    folded into mastery: the caller then rebuilds from the whole log."""
    listen = sorted((s for s in sessions if track_of(s) == "listen"), key=_key)
    if listen and state["wm"] is not None and _key(listen[0]) < tuple(state["wm"]):
        return False
    for s in sessions:
        _add(state, s)
    for s in listen:
        fold_mastery(state["mastery"], s)
    if listen:
        state["wm"] = list(_key(listen[-1]))
    return True


def build(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    state = empty()
    extend(state, sessions)
    return state


# ---- reads -----------------------------------------------------------------------------------------------------------
def progress_out(state: dict[str, Any]) -> dict[str, Any]:
    """``GET /learners/{id}/progress`` additions (was ``derived_progress`` over the decrypted log)."""
    return {
        "phonemes": mastery_out(state["mastery"]),
        "practiceLog": {"sessions": state["sessions"], "trials": state["trials"], "listeningSessions": state["listen"]},
    }


def sounds_out(state: dict[str, Any]) -> dict[str, Any]:
    """Same as ``sharing.derive.sounds`` over the whole log."""
    return share.sounds_from(mastery_out(state["mastery"]), state["pairs"], state["listen"])


def sessions_out(state: dict[str, Any]) -> list[dict[str, Any]]:
    return [dict(r) for r in state["rows"]]


def effort_out(state: dict[str, Any]) -> list[dict[str, Any]]:
    return [{"at": at, "effort": effort} for at, _id, effort in state["effort"]]


def units_out(state: dict[str, Any]) -> dict[str, dict[str, list[int]]]:
    """``{unit: {'YYYY-MM-DD' (Korean day of the start): [sessions, latest endedAt]}}`` for homework progress."""
    return state["units"]
