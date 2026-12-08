"""Entitlement keys and plan values (06-monetization §6.1).

Value types: bool (feature on/off) or int (limit). ``UNLIMITED`` (None) beats any number.
Features in ``ALWAYS_FREE`` (§1.1) have no key and must never call ``require_entitlement``.
"""
from __future__ import annotations

from typing import Final

UNLIMITED: Final = None
Value = bool | int | None

BOOL_KEYS: Final = (
    "practice.free_choice",
    "listening.focus_course",
    "review.custom_sets",
    "situations.practice_sets",
    "insights.detail",
    "report.pdf",
    "guardian.detail",
    "therapist.dashboard",
    "therapist.bundles",
    "homework.assigned_unlock",
)
LIMIT_KEYS: Final = (
    "practice.daily_sessions",
    "review.daily_sessions",
    "listening.voices",
    "listening.noise_types",
    "lipread.units",
    "speaking.precise_scores_per_day",
    "situations.custom_per_month",
    "profiles.max_learners",
    "therapist.max_learners",
)
ALL_KEYS: Final = BOOL_KEYS + LIMIT_KEYS

BASIC: Final[dict[str, Value]] = {
    "practice.daily_sessions": 1,
    "review.daily_sessions": 1,
    "practice.free_choice": False,
    "listening.focus_course": False,
    "review.custom_sets": False,
    "situations.practice_sets": False,
    "listening.voices": 4,
    "listening.noise_types": 2,
    "lipread.units": 2,
    "speaking.precise_scores_per_day": 5,
    "situations.custom_per_month": 0,
    "insights.detail": False,
    "report.pdf": False,
    "profiles.max_learners": 1,
    "guardian.detail": False,
    "therapist.max_learners": 3,
    "therapist.dashboard": False,
    "therapist.bundles": False,
    "homework.assigned_unlock": False,
}

# Paid plans list only what they add; the effective value is merged over BASIC ('–' in the table = basic value).
_PLUS_ADDS: Final[dict[str, Value]] = {
    "practice.daily_sessions": UNLIMITED,
    "review.daily_sessions": UNLIMITED,
    "practice.free_choice": True,
    "listening.focus_course": True,
    "review.custom_sets": True,
    "situations.practice_sets": True,
    "listening.voices": UNLIMITED,
    "listening.noise_types": UNLIMITED,
    "lipread.units": UNLIMITED,
    "speaking.precise_scores_per_day": 300,
    "situations.custom_per_month": 20,
    "insights.detail": True,
    "report.pdf": True,
}
PLAN_ADDS: Final[dict[str, dict[str, Value]]] = {
    "basic": {},
    "plus": _PLUS_ADDS,
    "family": {**_PLUS_ADDS, "profiles.max_learners": 4, "guardian.detail": True},
    "therapist": {
        "insights.detail": True,
        "report.pdf": True,
        "therapist.max_learners": 30,
        "therapist.dashboard": True,
        "therapist.bundles": True,
        "homework.assigned_unlock": True,
    },
}
PLANS: Final = tuple(PLAN_ADDS)

GRANT_SOURCES: Final = (
    "beta", "beta_grace", "trial", "toss", "apple", "google", "institution", "nanum", "pass", "founder",
)

# 06-monetization §1.1 — permanently free, no key, no check, must work with entitlements and billing down.
ALWAYS_FREE: Final = (
    "hearing.profile",
    "hearing.sound_check",
    "cards.request",
    "cards.situation",
    "cards.how_to_talk_with_me",
    "family.one_minute_guide",
    "ear_notes",
    "ear_notes.clinic_export",
    "privacy.export",
    "privacy.delete",
    "accessibility.settings",
    "fatigue.check",
    "transfer_check.monthly",
    "homework.do",
)


def better(a: Value, b: Value) -> Value:
    """Union of two values for the same key."""
    if isinstance(a, bool) or isinstance(b, bool):
        return bool(a) or bool(b)
    if a is UNLIMITED or b is UNLIMITED:
        return UNLIMITED
    return max(a, b)


BETA_PLAN: Final = "beta"  # grant plan used for beta_grace: everything stays open


def plan_values(plan: str) -> dict[str, Value]:
    if plan == BETA_PLAN:
        return everything()
    return {**BASIC, **PLAN_ADDS[plan]}


def union(plans: list[str]) -> dict[str, Value]:
    out = dict(BASIC)
    for plan in plans:
        for key, value in plan_values(plan).items():
            out[key] = better(out[key], value)
    return out


def everything() -> dict[str, Value]:
    """Every key at its most generous value (beta_all_free)."""
    out = dict(BASIC)
    for plan in PLANS:
        for key, value in PLAN_ADDS[plan].items():
            out[key] = better(out[key], value)
    return out


def is_unlocked(key: str, value: Value) -> bool:
    if key in BOOL_KEYS:
        return bool(value)
    return value is UNLIMITED or value > 0
