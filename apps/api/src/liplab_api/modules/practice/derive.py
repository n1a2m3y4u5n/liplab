"""Pure functions over practice logs: the compact storage form, and per-phoneme mastery from raw trials.

``track_of``, ``target_phoneme`` and ``phoneme_mastery`` are line-by-line ports of ``trackOf`` / ``targetPhoneme`` /
``phonemeMastery`` in
``apps/web/src/state/practice.ts`` on top of the shared engine (``adaptive/engine/mastery.py`` = ``@liplab/engine``).
``tests/fixtures/practice_mastery_vectors.json`` (generated from the TS code by ``_tools/sync/gen-practice-vectors.mjs``)
locks both to the same numbers. The server never takes mastery from the client; it re-derives it from trials.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import re
from typing import Any

from ..adaptive.engine import mastery

# ---- Hangul → the phoneme a contrast tests (practice.ts) ----------------------------------------------------------
INITIALS = ("ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ")
MEDIALS = ("ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ")
FINALS = ("", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ",
          "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ")
# Sound-map ids by jamo label: apps/web/src/data/phonemes.ts (tests/test_practice_log.py checks they match).
PHONEME_IDS = {
    "ㅜ": "u", "ㅡ": "eu", "ㅁ": "m", "ㄴ": "n", "ㅇ": "ng", "ㅗ": "o", "ㅓ": "eo", "ㅏ": "a", "ㄹ": "r", "ㅂ": "b",
    "ㅍ": "p", "ㄱ": "g", "ㅎ": "h", "ㅋ": "k", "ㅣ": "i", "ㄷ": "d", "ㅌ": "t", "ㅈ": "j", "ㅊ": "ch", "ㅅ": "s",
}
# Tense consonants have no spot of their own on the map; they're drawn at their plain partner's place.
TENSE_TO_PLAIN = {"ㄲ": "ㄱ", "ㄸ": "ㄷ", "ㅃ": "ㅂ", "ㅆ": "ㅅ", "ㅉ": "ㅈ"}
_PARTS = ("ini", "med", "fin")


def _map_id(label: str) -> str | None:
    return PHONEME_IDS.get(label) or PHONEME_IDS.get(TENSE_TO_PLAIN.get(label, ""))


def split(word: str) -> dict[str, str] | None:
    """First syllable → initial, medial, final jamo (None for non-Hangul)."""
    if not word:
        return None
    c = ord(word[0]) - 0xAC00
    if c < 0 or c > 11171:
        return None
    return {"ini": INITIALS[c // 588], "med": MEDIALS[(c % 588) // 28], "fin": FINALS[c % 28]}


def target_phoneme(answer: str, options: list[str]) -> str | None:
    """The first jamo position (first syllable) where the options differ, mapped to the sound-map id."""
    parts = [split(o) for o in options]
    a = split(answer)
    if a is None or any(p is None for p in parts):
        return None
    for k in _PARTS:
        if len({p[k] for p in parts if p is not None}) > 1:
            return _map_id(a[k]) if a[k] else None
    return None


_UNIT_RE = re.compile(r"^l\d:")


def track_of(session: dict[str, Any]) -> str:
    """Same rule as the web's ``trackOf`` (state/practice.ts): 'lips' for lipreading ('lips:<lesson>'; seeing ㅂ is
    not hearing it), 'unit' for the listening units L4-L7 ('l4:w1'; their own progress, kept out of sound-by-sound
    mastery), else 'listen'."""
    unit = session["unit"]
    if unit.startswith("lips"):
        return "lips"
    return "unit" if _UNIT_RE.match(unit) else "listen"


def listening_only(sessions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [s for s in sessions if track_of(s) == "listen"]


def mastery_state() -> dict[str, Any]:
    """JSON-safe fold state: per phoneme the EWMA, talkers, recent retests and hint flag, and the hysteresis hold."""
    return {"acc": {}, "hold": {}}


def fold_mastery(state: dict[str, Any], s: dict[str, Any]) -> None:
    """Fold one listening session (callers go in start order); the rule is checked at the session's end."""
    acc, hold = state["acc"], state["hold"]
    touched: list[str] = []
    for t in sorted(s["trials"], key=lambda t: t["at"]):
        pid = target_phoneme(t["answer"], t["options"])
        if not pid:
            continue
        m = acc.setdefault(pid, {"raw": 0.0, "n": 0, "talkers": [], "retests": [], "hinted": False})
        if t["retest"]:
            m["retests"].append(bool(t["correct"]))
            del m["retests"][:-mastery.RETEST_WINDOW]  # only the last few count (is_mastered)
        else:
            m["raw"], m["n"] = mastery.ewma_update(m["raw"], m["n"], 1.0 if t["correct"] and not t["hinted"] else 0.0)
            if t["voice"] not in m["talkers"]:
                m["talkers"].append(t["voice"])
            m["hinted"] = m["hinted"] or bool(t["hinted"])
        if pid not in touched:
            touched.append(pid)
    for pid in touched:
        m = acc[pid]
        now = mastery.is_mastered(m["raw"], m["n"], m["talkers"], m["retests"], m["hinted"])
        hold[pid] = list(mastery.hold_step(*hold.get(pid, (False, 0)), now))


def mastery_out(state: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for pid, m in state["acc"].items():
        est = mastery.ewma_estimate(m["raw"], m["n"])
        if est is None:
            continue
        familiar, shaky = state["hold"].get(pid, (False, 0))
        out[pid] = {"state": "familiar" if familiar else "practicing", "acc": est / 100, "trials": m["n"]}
        if familiar and shaky > 0:
            out[pid]["shaky"] = True
    return out


def phoneme_mastery(sessions: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Per-phoneme *listening* mastery from first-try trials: bias-corrected EWMA + talker/retest rule (engine
    ``is_mastered``). Lipreading sessions are ignored.

    Same output as the web: ``{id: {"state": "familiar" | "practicing", "acc": 0..1, "trials": n}}``.
    """
    state = mastery_state()
    # session by session (stable by start); the rule is checked at each session's end with the hysteresis hold
    for s in sorted(listening_only(sessions), key=lambda s: s["startedAt"]):
        fold_mastery(state, s)
    return mastery_out(state)


# ---- storage form ------------------------------------------------------------------------------------------------
VOICES = ("f1", "m1", "f2", "m2", "m3", "synth")  # append only: packed trials store the index
PACK_VERSION = 1
_RETEST, _HINTED = 1, 2


def canonical(session: dict[str, Any]) -> bytes:
    """Byte-stable JSON of one validated session (camelCase, snr null when quiet) — the idempotency fingerprint."""
    return json.dumps(session, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def payload_mac(dek: bytes, session: dict[str, Any]) -> str:
    """HMAC-SHA256 under a MAC key derived from the learner DEK (key separation from the AES-GCM use)."""
    mac_key = hmac.new(dek, b"liplab:practice-log:mac:v1", hashlib.sha256).digest()
    return hmac.new(mac_key, canonical(session), hashlib.sha256).hexdigest()


def pack(session: dict[str, Any]) -> dict[str, Any]:
    """Compact form sealed into ``payload_enc``: contrast labels are interned; each trial is a positional row
    ``[at - startedAt, contrast#, options, answer#, picked#, flags, ms, voice#, snr]`` (``correct`` is derived)."""
    start = session["startedAt"]
    contrasts: list[str] = []
    rows: list[list[Any]] = []
    for t in session["trials"]:
        if t["contrast"] not in contrasts:
            contrasts.append(t["contrast"])
        opts = list(t["options"])
        flags = (_RETEST if t["retest"] else 0) | (_HINTED if t["hinted"] else 0)
        rows.append([t["at"] - start, contrasts.index(t["contrast"]), opts, opts.index(t["answer"]), opts.index(t["picked"]),
                     flags, t["ms"], VOICES.index(t["voice"]), t.get("snr")])
    return {"v": PACK_VERSION, "u": session["unit"], "t": session["title"], "f": session["focus"], "e": session["effort"],
            "c": contrasts, "r": rows}


def unpack(client_id: str, started_at: int, ended_at: int, blob: dict[str, Any]) -> dict[str, Any]:
    """Back to the web ``SessionLog`` shape (camelCase)."""
    if blob.get("v") != PACK_VERSION:
        raise ValueError("unknown practice-log pack version")
    contrasts = blob["c"]
    trials = []
    for dt, ci, opts, ai, pi, flags, ms, vi, snr in blob["r"]:
        trials.append({
            "at": started_at + dt, "contrast": contrasts[ci], "options": list(opts), "answer": opts[ai], "picked": opts[pi],
            "correct": ai == pi, "retest": bool(flags & _RETEST), "hinted": bool(flags & _HINTED), "ms": ms,
            "voice": VOICES[vi], "snr": snr,
        })
    return {"id": client_id, "unit": blob["u"], "title": blob["t"], "focus": blob["f"], "startedAt": started_at,
            "endedAt": ended_at, "effort": blob["e"], "trials": trials}
