"""What homework can point at, and which practice-log sessions count for it.

Targets are web ``data/curriculum.ts`` ids:
- ``L0``–``L7`` listening units
- ``S1``–``S5`` speaking units
- ``lips:<lesson>`` lipreading lessons
- ``pack:<id>`` situation packs

A session counts when its ``unit`` (sealed in the practice log) belongs to the target:
- the listening ladder steps (web ``session/plan.ts`` ``LADDER`` ids) by unit;
- the listening units by their session tag (``l4:w1``);
- a lipreading lesson by ``lips:<lesson>``.

Speaking, situations and the units with no practice in the log yet are assigned all the same, but they are not
countable: their progress is ``None``, never a made-up zero. The web keeps the same map (``state/homework.ts``);
``tests/fixtures/homework_targets.json`` pins both sides.
"""
from __future__ import annotations

from typing import Final

# Ladder step → unit (where each step's contrasts sit in 02-learning-design §3: 음절 수·모음·자음).
LADDER_UNITS: Final[dict[str, tuple[str, ...]]] = {
    "L1": ("detect",),
    "L2": ("vowels", "o-u"),
    "L3": ("manner", "place", "s-j-ch", "aspirated", "tense", "finals"),
}
# Listening units with their own sessions: ``<tag>:<step>``.
TAGGED_UNITS: Final[dict[str, str]] = {"L4": "l4", "L5": "l5", "L7": "l7"}
LISTEN_UNITS: Final = ("L0", "L1", "L2", "L3", "L4", "L5", "L6", "L7")
SPEAK_UNITS: Final = ("S1", "S2", "S3", "S4", "S5")
LIP_LESSONS: Final = ("closed", "round", "spread", "open", "teeth", "hidden")
PACKS: Final = ("hospital", "pharmacy", "bank", "office", "meeting", "phone", "restaurant", "taxi", "interview", "school")

TARGETS: Final[frozenset[str]] = frozenset(
    (*LISTEN_UNITS, *SPEAK_UNITS, *(f"lips:{x}" for x in LIP_LESSONS), *(f"pack:{x}" for x in PACKS))
)


def is_target(target: str) -> bool:
    return target in TARGETS


def countable(target: str) -> bool:
    return target in LADDER_UNITS or target in TAGGED_UNITS or target.startswith("lips:")


def matches(target: str, unit: str) -> bool:
    """Does a practice-log session with this ``unit`` count for the target?"""
    if target in LADDER_UNITS:
        return unit in LADDER_UNITS[target]
    if target in TAGGED_UNITS:
        return unit.startswith(f"{TAGGED_UNITS[target]}:")
    if target.startswith("lips:"):
        return unit == target
    return False
