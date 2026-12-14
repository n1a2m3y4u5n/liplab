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

_TOK = re.compile(r"^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_.:#/?=&+\-·~, ]*$")  # ids, routes, short names; no brackets, quotes, '@'
_EMAIL = re.compile(r"\S+@\S+")
_LONG_DIGITS = re.compile(r"\d{6,}")
_QUOTED = re.compile(r"""(["'`])(?:(?!\1).){1,}?\1""")


@dataclass(frozen=True)
class Int:
    lo: int = 0
    hi: int = 10**9


@dataclass(frozen=True)
class Tok:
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


Spec = Int | Tok | Msg | Pick | Flag

_ENV = {"av": Tok(24), "os": Tok(24), "br": Tok(24)}  # added to errors so they can be reproduced

EVENTS: dict[str, dict[str, Spec]] = {
    # session: device facts once at the start, length at the end
    "session_start": {
        "app": Pick(("web", "ios", "android")), "av": Tok(24), "bundle": Tok(32), "os": Tok(24), "br": Tok(24),
        "sw": Int(0, 20000), "sh": Int(0, 20000), "dpr": Int(0, 100), "lang": Tok(12), "tzo": Int(0, 1500),
        "theme": Pick(("light", "dark", "auto", "contrast")), "txt": Tok(12), "pwa": Flag(), "online": Flag(), "first": Flag(),
        "reduce": Flag(), "ref": Pick(("direct", "link", "push", "store", "other")),
    },
    "session_end": {"dur": Int(0, 86400), "screens": Int(0, 5000), "qs": Int(0, 5000), "taps": Int(0, 100000), "errs": Int(0, 5000)},
    "app_state": {"to": Pick(("bg", "fg"))},
    # where they are and how long (sent when they leave a screen; ``screen`` carries the route, ids replaced by ':id')
    "screen": {"ms": Int(0, 3_600_000), "from": Tok(64), "via": Pick(("tap", "back", "load", "auto"))},
    "tap": {"id": Tok(48), "n": Int(1, 200)},
    # practice: start, question, quit point, finish
    "practice_start": {"kind": Pick(KINDS), "pid": Tok(24), "step": Tok(24), "n": Int(0, 500)},
    "practice_end": {"kind": Pick(KINDS), "n": Int(0, 500), "ok": Int(0, 500), "ms": Int(0, 14_400_000)},
    "practice_quit": {
        "kind": Pick(KINDS), "at": Int(0, 500), "n": Int(0, 500), "ok": Int(0, 500), "ms": Int(0, 14_400_000),
        "why": Pick(("exit", "back", "hidden", "offline", "other")),
    },
    "q": {
        "kind": Pick(KINDS), "item": Tok(24), "ok": Flag(), "ms": Int(0, 3_600_000), "plays": Int(0, 99), "slow": Flag(),
        "hint": Flag(), "speed": Int(0, 400), "pid": Tok(24), "opts": Int(0, 8), "cams": Int(0, 99), "edits": Int(0, 99),
        "idx": Int(0, 500), "pair": Tok(12), "band": Tok(8),
    },
    # trouble
    "err_js": {"msg": Msg(120), "src": Tok(48), "ln": Int(0, 10**7), "col": Int(0, 10**5), "kind": Pick(("error", "rejection")), **_ENV},
    "err_api": {
        "path": Tok(64), "m": Pick(("GET", "POST", "PUT", "PATCH", "DELETE")), "status": Int(0, 599), "code": Tok(32), "ms": Int(0, 600_000),
        **_ENV,
    },
    "net": {"online": Flag(), "type": Tok(12)},
    # settings changes: ``key`` is a setting name from the app's fixed list, ``val`` an option name or a number
    "setting": {"key": Tok(32), "val": Tok(24)},
    "consent": {"level": Pick(("full", "errors"))},
}


def clean_text(value: str, n: int) -> str:
    v = _EMAIL.sub("#", value)
    v = _QUOTED.sub("#", v)
    v = _LONG_DIGITS.sub("#", v)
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
        if isinstance(value, str) and len(value) <= spec.n and _TOK.match(value):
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
        if spec is None or value is None:
            continue
        out[key] = _fit(spec, value)
    return out


def fit_screen(value: Any) -> str | None:
    """A route like ``/practice/listen`` (query and ids stripped by the app; checked again here)."""
    if value is None or value == "":
        return None
    if not isinstance(value, str) or len(value) > 64 or not _TOK.match(value):
        raise ValueError
    return value
