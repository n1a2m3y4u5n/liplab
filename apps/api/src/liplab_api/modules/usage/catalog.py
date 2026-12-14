"""The closed list of usage events: names, allowed keys, value shapes. Everything else is dropped.

Rules (docs/ops/usage-log.md): no recording / video / typed text / names / e-mail / phone numbers. Strings are short and
shaped (``Tok``: ids and names only), numbers are bounded. A value that does not fit drops the whole event (it counts
as ``rejected``), an unknown key is dropped silently so a newer app never breaks an older server.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

KINDS = ("listen", "lips", "speak", "talk", "review", "play", "rank", "sound-check", "other")
ERROR_EVENTS = frozenset({"err_js", "err_api"})  # what 'errors only' may send

# Token grammars (privacy: usage logs hold shaped ids only — never a typed sentence, a name, or hearing/health text;
# docs/ops/usage-log.md). ``_ID`` is for ids and routes: ascii letters/digits and a little id/route punctuation, but NO
# space, Korean, comma, middle dot, quote, bracket, '@', or query punctuation — so a free-text value can never pass as a
# "token". Version-like fields (os, br, lang) may need a space or '-', so they are not ``_ID`` but a ``Pat`` with a fixed
# shape (below), which also keeps a spaced English sentence out. Everything is matched with ``fullmatch`` so a trailing
# control character (e.g. "\n") cannot slip through. The app's own client (usage-log.js ``SAFE_TOKEN``) sends this set.
_ID = re.compile(r"[0-9A-Za-z_.:#/\-]*")
# Content ids (``q.item`` "소", ``q.pair`` "ㅅ·ㅆ") are a closed set from the content pack and may be Korean, so ``_CID``
# allows Hangul and the '·' pair-joiner — but still NO space, comma, quote, bracket or '@', so a typed sentence (which
# always has spaces/commas) still cannot pass. Only fields that carry content ids use it; free-text-risk fields (tap id,
# setting value, routes, error source) stay on ``_ID``.
_CID = re.compile(r"[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_.:#/·\-]*")
_EMAIL = re.compile(r"\S+@\S+")
_QUOTED = re.compile(r"""(["'`])(?:(?!\1).){1,}?\1""")
# A run of digits with optional separators (space, -, ., parens). Masked when it holds 7+ actual digits: phone numbers,
# card numbers, resident numbers, long account ids — even when written with separators like 010-1234-5678.
_NUM_RUN = re.compile(r"\(?\d[\d\-.() ]*\d")

# Shapes for the version-like fields, tuned to exactly what usage-log.js envInfo() produces (nothing freer passes):
#   os:   up to four space-separated name/number parts — "Android 14", "iPhone OS 17.2", "Mac OS X 10.15", "Chrome OS"
#   br:   one name word then a version number — "Chrome 120", "Edge 120", "Firefox 121", "Safari 17"
#   lang: BCP-47 — "ko", "ko-KR", "en-US", "zh-Hans-CN", "es-419"
_OS = re.compile(r"[A-Za-z][A-Za-z0-9.]*(?: [A-Za-z0-9][A-Za-z0-9.]*){0,3}")
_BR = re.compile(r"[A-Za-z]+ \d[\d.]*")
_LANG = re.compile(r"[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*")


@dataclass(frozen=True)
class Int:
    lo: int = 0
    hi: int = 10**9


@dataclass(frozen=True)
class Tok:
    n: int
    # ``strict`` id fields (a tapped element id, a setting value) must not carry a contact-number-shaped run: those are
    # free of long numbers in the real app, so a value holding 7+ digits (a phone/card/resident number typed in by a
    # crafted client) is refused. Build ids and dates (``av`` "2026.12.15…", a date-based ``pid``) are not strict.
    strict: bool = False


@dataclass(frozen=True)
class Cid:
    """A content id that may be Korean (``q.item``, ``q.pair``); no space/comma/quote so a sentence still cannot pass."""

    n: int


@dataclass(frozen=True)
class Pat:
    """A string that must match a fixed shape (and length cap). For version-like fields that need a space or '-'."""

    rx: Any
    n: int


@dataclass(frozen=True)
class Msg:
    """Free-looking text that is really an error message: quotes and long digit runs and e-mail-like parts are removed."""

    n: int


@dataclass(frozen=True)
class Pick:
    choices: tuple[str, ...]


@dataclass(frozen=True)
class Flag:
    pass


Spec = Int | Tok | Cid | Pat | Msg | Pick | Flag

_ENV = {"av": Tok(24), "os": Pat(_OS, 24), "br": Pat(_BR, 24)}  # added to errors so they can be reproduced

EVENTS: dict[str, dict[str, Spec]] = {
    # session: device facts once at the start, length at the end
    "session_start": {
        "app": Pick(("web", "ios", "android")), "av": Tok(24), "bundle": Tok(32), "os": Pat(_OS, 24), "br": Pat(_BR, 24),
        "sw": Int(0, 20000), "sh": Int(0, 20000), "dpr": Int(0, 100), "lang": Pat(_LANG, 12), "tzo": Int(0, 1500),
        "theme": Pick(("light", "dark", "auto", "contrast")), "txt": Tok(12), "pwa": Flag(), "online": Flag(), "first": Flag(),
        "reduce": Flag(), "ref": Pick(("direct", "link", "push", "store", "other")),
    },
    "session_end": {"dur": Int(0, 86400), "screens": Int(0, 5000), "qs": Int(0, 5000), "taps": Int(0, 100000), "errs": Int(0, 5000)},
    "app_state": {"to": Pick(("bg", "fg"))},
    # where they are and how long (sent when they leave a screen; ``screen`` carries the route, ids replaced by ':id')
    "screen": {"ms": Int(0, 3_600_000), "from": Tok(64), "via": Pick(("tap", "back", "load", "auto"))},
    "tap": {"id": Tok(48, strict=True), "n": Int(1, 200)},
    # practice: start, question, quit point, finish
    "practice_start": {"kind": Pick(KINDS), "pid": Tok(24), "step": Tok(24), "n": Int(0, 500)},
    "practice_end": {"kind": Pick(KINDS), "n": Int(0, 500), "ok": Int(0, 500), "ms": Int(0, 14_400_000)},
    "practice_quit": {
        "kind": Pick(KINDS), "at": Int(0, 500), "n": Int(0, 500), "ok": Int(0, 500), "ms": Int(0, 14_400_000),
        "why": Pick(("exit", "back", "hidden", "offline", "other")),
    },
    "q": {
        "kind": Pick(KINDS), "item": Cid(24), "ok": Flag(), "ms": Int(0, 3_600_000), "plays": Int(0, 99), "slow": Flag(),
        "hint": Flag(), "speed": Int(0, 400), "pid": Tok(24), "opts": Int(0, 8), "cams": Int(0, 99), "edits": Int(0, 99),
        "idx": Int(0, 500), "pair": Cid(12), "band": Tok(8),
    },
    # trouble
    "err_js": {"msg": Msg(120), "src": Tok(48), "ln": Int(0, 10**7), "col": Int(0, 10**5), "kind": Pick(("error", "rejection")), **_ENV},
    "err_api": {
        "path": Tok(64), "m": Pick(("GET", "POST", "PUT", "PATCH", "DELETE")), "status": Int(0, 599), "code": Tok(32), "ms": Int(0, 600_000),
        **_ENV,
    },
    "net": {"online": Flag(), "type": Tok(12)},
    # settings changes: ``key`` is a setting name from the app's fixed list, ``val`` an option name or a number
    "setting": {"key": Tok(32), "val": Tok(24, strict=True)},
    "consent": {"level": Pick(("full", "errors"))},
}


def _mask_number(m: re.Match[str]) -> str:
    run = m.group(0)
    return "#" if sum(c.isdigit() for c in run) >= 7 else run


def _has_contact_number(value: str) -> bool:
    """True if the string holds a 7+ digit run (phone/card/resident number), even with separators like 010-1234-5678."""
    return any(sum(c.isdigit() for c in m.group(0)) >= 7 for m in _NUM_RUN.finditer(value))


def clean_text(value: str, n: int) -> str:
    v = _EMAIL.sub("#", value)
    v = _QUOTED.sub("#", v)
    v = _NUM_RUN.sub(_mask_number, v)  # phone/card/resident numbers survive separators otherwise (010-1234-5678)
    return " ".join(v.split())[:n]


def _fit(spec: Spec, value: Any) -> Any:
    """The value in its stored form, or raises ValueError."""
    if isinstance(spec, Flag):
        if isinstance(value, bool):
            return value
        raise ValueError
    if isinstance(spec, Int):
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise ValueError
        if value != value or value in (float("inf"), float("-inf")):
            raise ValueError
        return min(max(int(round(value)), spec.lo), spec.hi)
    if isinstance(spec, Pick):
        if isinstance(value, str) and value in spec.choices:
            return value
        raise ValueError
    if isinstance(spec, Tok):
        if not (isinstance(value, str) and len(value) <= spec.n and _ID.fullmatch(value)):
            raise ValueError
        if spec.strict and _has_contact_number(value):  # phone/card/resident number in a free id field: refuse
            raise ValueError
        return value
    if isinstance(spec, Cid):
        if isinstance(value, str) and len(value) <= spec.n and _CID.fullmatch(value):
            return value
        raise ValueError
    if isinstance(spec, Pat):
        if isinstance(value, str) and len(value) <= spec.n and spec.rx.fullmatch(value):
            return value
        raise ValueError
    if isinstance(spec, Msg):
        if isinstance(value, str):
            return clean_text(value, spec.n)
        raise ValueError
    raise ValueError


# Setting names the app may report (display settings only). Hearing answers (lv0-lv3, hcConsent, audiogram, check) are never
# usage data (privacy policy art. 8, docs/app/consent-flow.md 5): anything outside this list is refused.
SETTING_KEYS = frozenset({
    "pref.big", "pref.bigbtn", "pref.silent", "pref.slow", "pref.autoplay", "pref.calm", "pref.vib", "pref.size", "pref.balance",
    "speed", "hint", "cam",
})


def fit_props(name: str, props: dict[str, Any]) -> dict[str, Any]:
    """Keep only the keys the catalog lists for ``name``. A listed key with a bad value raises ValueError."""
    if name == "setting" and props.get("key") not in SETTING_KEYS:
        raise ValueError
    allowed = EVENTS[name]
    out: dict[str, Any] = {}
    for key, value in props.items():
        spec = allowed.get(key)
        if spec is None or value is None or value == "":  # unknown key / empty value: drop the key, keep the event
            continue
        out[key] = _fit(spec, value)
    return out


def fit_screen(value: Any) -> str | None:
    """A route like ``/practice/listen`` (query and ids stripped by the app; checked again here)."""
    if value is None or value == "":
        return None
    if not isinstance(value, str) or len(value) > 64 or not _ID.fullmatch(value):
        raise ValueError
    return value
