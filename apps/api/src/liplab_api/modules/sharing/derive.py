"""What a linked viewer may see, derived on the server from the learner's synced practice log.

Pure functions over decrypted ``SessionLog`` dicts (``practice.service.open_session``). Raw trials and audio never
leave here: every output is a count, a rate or a label.

- ``summary``: practice days and minutes, Home's rule (any finished session makes a practice day; per-day minutes are
  the summed session lengths rounded, at least 1) on Korean calendar days, Monday-start weeks.
- ``sounds``: per-phoneme listening mastery with the same rule as the web (``practice.derive.phoneme_mastery``, locked
  to the web by the shared vectors), plus first-try mix-ups by position (port of web ``state/records.ts``
  ``confusions``).
- ``sessions``: one row per session with first-try counts (web ``sessionRows``), no trial list.
- ``effort``: the 1–5 rating given at the end of a session.
"""
from __future__ import annotations

import math
from datetime import UTC, date, datetime, timedelta
from typing import Any

from ...ids import KST
from ..practice.derive import listening_only, phoneme_mastery, split, track_of

MAX_WEEKS = 8
MAX_SESSION_ROWS = 60
MAX_EFFORT_POINTS = 60
MAX_CONFUSIONS = 12
_POS = {"ini": "첫소리", "med": "모음", "fin": "받침"}


def js_round(x: float) -> int:
    """``Math.round`` (half up), not Python's half-to-even."""
    return math.floor(x + 0.5)


def kst_date(ms: int) -> date:
    return datetime.fromtimestamp(ms / 1000, UTC).astimezone(KST).date()


def _first(s: dict[str, Any]) -> list[dict[str, Any]]:
    return [t for t in s["trials"] if not t["retest"]]


def _minutes(sessions: list[dict[str, Any]]) -> int:
    """Home's rule for one day: summed lengths in minutes, rounded, at least 1."""
    if not sessions:
        return 0
    return max(1, js_round(sum(max(0, s["endedAt"] - s["startedAt"]) for s in sessions) / 60_000))


# ---- summary (needs only start/end, so it works from plaintext columns too) ------------------------------------------
def summary(spans: list[tuple[int, int]], now_ms: int) -> dict[str, Any]:
    """``spans`` = (startedAt, endedAt) epoch ms per session."""
    sessions = [{"startedAt": a, "endedAt": b} for a, b in spans if a <= now_ms]
    by_day: dict[date, list[dict[str, Any]]] = {}
    for s in sessions:
        by_day.setdefault(kst_date(s["startedAt"]), []).append(s)
    today = kst_date(now_ms)
    this_monday = today - timedelta(days=today.weekday())
    first_day = min(by_day) if by_day else None
    span = ((this_monday - (first_day - timedelta(days=first_day.weekday()))).days // 7 + 1) if first_day else 1
    n = max(1, min(MAX_WEEKS, span))
    weeks = []
    for w in range(n):
        start = this_monday - timedelta(days=7 * (n - 1 - w))
        days = [start + timedelta(days=d) for d in range(7)]
        mins = [_minutes(by_day.get(d, [])) for d in days]
        weeks.append({"start": start.isoformat(), "minutes": sum(mins), "days": sum(1 for m in mins if m > 0),
                      "dayMinutes": mins})
    return {
        "sessions": len(sessions),
        "days": len(by_day),
        "minutes": sum(_minutes(v) for v in by_day.values()),
        "firstAt": min((s["startedAt"] for s in sessions), default=None),
        "lastAt": max((s["endedAt"] for s in sessions), default=None),
        "today": today.isoformat(),
        "weeks": weeks,
    }


# ---- sounds ------------------------------------------------------------------------------------------------------------
def contrast_point(answer: str, options: list[str]) -> dict[str, str] | None:
    """Port of web ``contrastPoint``: where the options differ (position) and the answer's jamo there."""
    parts = [split(o) for o in options]
    a = split(answer)
    if a is None or any(p is None for p in parts):
        return None
    if len({len(o) for o in options}) > 1:
        return {"pos": "음절 수", "jamo": f"{len(answer)}음절"}
    for k in ("ini", "med", "fin"):
        if len({p[k] for p in parts if p is not None}) > 1:
            return {"pos": _POS[k], "jamo": a[k]} if a[k] else None
    return None


def add_pairs(pairs: dict[str, dict[str, Any]], s: dict[str, Any]) -> None:
    """Count one listening session's first-try misses into ``pairs`` (order-free sums)."""
    for t in _first(s):
        if t["correct"]:
            continue
        pa = contrast_point(t["answer"], t["options"])
        pp = contrast_point(t["picked"], t["options"])
        if not pa or not pp or pa["pos"] == "음절 수" or pp["pos"] != pa["pos"] or pa["jamo"] == pp["jamo"]:
            continue
        x, y = sorted((pa["jamo"], pp["jamo"]))
        key = f"{pa['pos']}:{x}/{y}"
        c = pairs.setdefault(key, {"pos": pa["pos"], "x": x, "y": y, "xy": 0, "yx": 0})
        if pa["jamo"] == x:
            c["xy"] += 1
        else:
            c["yx"] += 1


def pairs_out(pairs: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for key, c in pairs.items():
        flip = c["yx"] > c["xy"]
        out.append({
            "key": key, "pos": c["pos"], "a": c["y"] if flip else c["x"], "b": c["x"] if flip else c["y"],
            "ab": c["yx"] if flip else c["xy"], "ba": c["xy"] if flip else c["yx"], "n": c["xy"] + c["yx"],
        })
    out.sort(key=lambda p: (-p["n"], p["key"]))
    return [{k: v for k, v in p.items() if k != "key"} for p in out[:MAX_CONFUSIONS]]


def confusions(sessions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Port of web ``confusions``: first-try listening misses as unordered jamo pairs at the same position."""
    pairs: dict[str, dict[str, Any]] = {}
    for s in listening_only(sessions):
        add_pairs(pairs, s)
    return pairs_out(pairs)


def sounds_from(mastery: dict[str, dict[str, Any]], pairs: dict[str, dict[str, Any]], listening: int) -> dict[str, Any]:
    return {
        "phonemes": {pid: {"state": m["state"], "acc": m["acc"], "trials": m["trials"], "shaky": bool(m.get("shaky"))}
                     for pid, m in sorted(mastery.items())},
        "confusions": pairs_out(pairs),
        "listeningSessions": listening,
    }


def sounds(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    pairs: dict[str, dict[str, Any]] = {}
    for s in listening_only(sessions):
        add_pairs(pairs, s)
    return sounds_from(phoneme_mastery(sessions), pairs, len(listening_only(sessions)))


# ---- sessions and effort -----------------------------------------------------------------------------------------------
def session_row(s: dict[str, Any]) -> dict[str, Any]:
    """Counts only; no trial list, no effort (its own scope)."""
    first = _first(s)
    retests = [t for t in s["trials"] if t["retest"]]
    return {
        "id": s["id"], "track": track_of(s), "title": s["title"], "focus": s["focus"],
        "startedAt": s["startedAt"], "endedAt": s["endedAt"], "minutes": _minutes([s]),
        "items": len(first), "firstCorrect": sum(1 for t in first if t["correct"]),
        "retests": len(retests), "retestOk": sum(1 for t in retests if t["correct"]),
    }


def session_rows(sessions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Newest first, at most ``MAX_SESSION_ROWS``."""
    return [session_row(s) for s in sorted(sessions, key=lambda s: (s["startedAt"], s["id"]), reverse=True)[:MAX_SESSION_ROWS]]


def effort_points(sessions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Oldest first, the latest ``MAX_EFFORT_POINTS`` rated sessions."""
    rated = sorted((s for s in sessions if s.get("effort") is not None), key=lambda s: (s["startedAt"], s["id"]))
    return [{"at": s["startedAt"], "effort": s["effort"]} for s in rated[-MAX_EFFORT_POINTS:]]
