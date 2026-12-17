"""Usage closed-list hardening (RED 2026-12-15): token grammars must keep every value the real app sends and reject
free text / hearing-health sentences / phone numbers. Fixes U2 (free-text in ``tap.id``/``setting.val``) and U3
(phone numbers surviving the scrubber). The real values come from ``apps/app/web/usage-log.js`` envInfo()/track()."""
from __future__ import annotations

import pytest

from liplab_api.modules.usage.catalog import EVENTS, clean_text, fit_props, fit_screen

# ---- 1) every value the honest client actually sends must survive unchanged ---------------------------------------

REAL_SESSION_START = [
    # os straight from envInfo(): single- and multi-word names, with and without a version
    {"app": "ios", "os": "iPhone OS 17.2", "br": "Safari 17", "lang": "ko-KR", "av": "2026.12.15.0028-706cc11", "txt": "normal"},
    {"app": "android", "os": "Android 14", "br": "Chrome 120", "lang": "ko", "bundle": "app.liplab.mobile"},
    {"app": "web", "os": "Mac OS X 10.15", "br": "Firefox 121", "lang": "en-US", "txt": "x200"},
    {"app": "web", "os": "Windows NT 10.0", "br": "Edge 120", "lang": "zh-Hans-CN"},
    {"app": "web", "os": "Chrome OS", "br": "Chrome 120", "lang": "es-419"},  # os with no version, region-code lang
    {"app": "web", "os": "macOS", "br": "Safari 17", "lang": "en"},
]

REAL_OTHER = [
    ("screen", {"ms": 1200, "from": "/today", "via": "tap"}),
    ("screen", {"ms": 50, "from": "/learners/:id/sessions/:id", "via": "load"}),
    ("tap", {"id": "#start-today", "n": 1}),
    ("tap", {"id": "go:/practice/listen", "n": 1}),
    ("tap", {"id": "role:switch", "n": 1}),
    ("tap", {"id": "nk-answer.n_choice", "n": 2}),
    ("q", {"kind": "listen", "item": "소", "ok": True, "ms": 1000}),      # Korean syllable (closed content id)
    ("q", {"kind": "listen", "item": "조", "pair": "ㅅ·ㅆ", "ok": False}),  # pair joined with '·'
    ("q", {"kind": "listen", "item": "vowel.a-i-u", "band": "L3", "ok": True}),
    ("practice_start", {"kind": "lips", "pid": "p-20261215", "step": "intro", "n": 0}),
    ("err_api", {"path": "/learners/:id/attempts", "m": "POST", "status": 422, "code": "VALIDATION_FAILED", "os": "iPhone OS 17.2", "br": "Safari 17"}),
    ("setting", {"key": "pref.size", "val": "x200"}),
    ("setting", {"key": "pref.autoplay", "val": "off"}),
    ("net", {"online": True, "type": "wifi"}),
]


def test_every_real_session_start_value_survives_unchanged() -> None:
    for props in REAL_SESSION_START:
        out = fit_props("session_start", props)
        for k, v in props.items():
            assert out[k] == v, f"session_start.{k}={v!r} must survive, got {out.get(k)!r}"


def test_every_real_other_event_value_survives_unchanged() -> None:
    for name, props in REAL_OTHER:
        out = fit_props(name, props)
        for k, v in props.items():
            assert out.get(k) == v, f"{name}.{k}={v!r} must survive, got {out.get(k)!r}"


def test_real_routes_survive_as_screen() -> None:
    for route in ("/today", "/practice/listen", "/learners/:id", "/play/quiz", "/me/settings"):
        assert fit_screen(route) == route


# ---- 2) free text / hearing-health / phone numbers must be rejected or scrubbed ------------------------------------

REJECTED_EVENTS = [
    # a hearing/health sentence typed into an id field (U2): has spaces + comma -> no token grammar accepts it
    ("tap", {"id": "왼쪽 귀 난청이 심해요, 보청기 씀"}),
    ("setting", {"key": "pref.size", "val": "난청2급왼쪽"}),       # Korean free value in an ascii-only field
    ("setting", {"key": "pref.size", "val": "hi there"}),          # spaced English in an ascii-only field
    ("q", {"kind": "listen", "item": "왼쪽 귀 난청"}),              # space never allowed even in a content id
    ("tap", {"id": "name is 홍길동"}),                              # space + name
    ("tap", {"id": "abc\n"}),                                       # trailing control char (fullmatch blocks it)
    ("tap", {"id": "<img src=x onerror=alert(1)>"}),                # brackets/quotes never allowed
    ("tap", {"id": "010-1234-5678"}),                               # a phone number shaped id (digits pass _ID, so refuse the run)
    ("tap", {"id": "01012345678"}),                                 # ... with no separators either
    ("setting", {"key": "pref.size", "val": "01012345678"}),        # a phone number as a setting value
    # version fields must keep their shape: a spaced sentence smuggled through the space allowance is refused
    ("session_start", {"app": "web", "os": "call me at the office please"}),
    ("session_start", {"app": "web", "br": "my browser is old"}),
    ("session_start", {"app": "web", "lang": "my language here"}),
    ("session_start", {"app": "web", "lang": "ko KR"}),            # space, not a BCP-47 tag
]


@pytest.mark.parametrize("name,props", REJECTED_EVENTS)
def test_free_text_and_health_values_are_rejected(name: str, props: dict) -> None:
    # fit_props raises on a listed key with a bad value -> the ingest path counts the whole event as rejected, never stored.
    with pytest.raises(ValueError):
        fit_props(name, props)


def test_setting_hearing_keys_still_refused() -> None:
    # hearing answers are never usage data, whatever the value shape
    for key in ("lv0", "lv1", "hcConsent", "audiogram", "check"):
        with pytest.raises(ValueError):
            fit_props("setting", {"key": key, "val": "x"})


def test_scrubber_masks_phone_numbers_even_with_separators() -> None:
    # U3: 010-1234-5678 survived because the old rule only matched 6+ *consecutive* digits.
    assert clean_text("연락처 010-1234-5678 로 주세요", 120) == "연락처 # 로 주세요"
    assert clean_text("주민번호 901010-1234567", 120) == "주민번호 #"
    assert clean_text("call (02) 123 4567 now", 120) == "call # now"
    assert clean_text("mail me at a@b.com please", 120) == "mail me at # please"
    # short, non-identifying numbers stay (not phone-like): a 6-digit-or-less run is kept
    assert clean_text("code 12345 and x200", 120) == "code 12345 and x200"
    assert "#" not in clean_text("got 3 errors in 2 files", 120)


def test_tap_id_field_is_ascii_only_in_the_catalog() -> None:
    # guard: the field the U2 attack used must be an ascii-only Tok, not a content id that allows Korean
    from liplab_api.modules.usage.catalog import Tok

    assert isinstance(EVENTS["tap"]["id"], Tok)
    assert isinstance(EVENTS["setting"]["val"], Tok)
