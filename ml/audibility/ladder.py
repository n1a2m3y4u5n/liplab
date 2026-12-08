"""The listening ladder, read from the app (apps/web/src/session/plan.ts LADDER) so the two never drift."""
from __future__ import annotations

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PLAN_TS = REPO / "apps" / "web" / "src" / "session" / "plan.ts"


def ladder() -> list[dict]:
    """[{id, focus, freq, sets: [[syllable…]…]}] in ladder order."""
    src = PLAN_TS.read_text(encoding="utf-8")
    body = src[src.index("export const LADDER"): src.index("];", src.index("export const LADDER"))]
    steps = []
    for m in re.finditer(r"id: '([^']+)'.*?focus: '([^']+)', freq: '(\w+)'.*?sets: (\[\[.*?\]\]),", body, re.S):
        sets = [re.findall(r"'([^']+)'", s) for s in re.findall(r"\[([^\[\]]+)\]", m.group(4))]
        steps.append({"id": m.group(1), "focus": m.group(2), "freq": m.group(3), "sets": sets})
    if len(steps) < 5:
        raise RuntimeError(f"could not read LADDER from {PLAN_TS} (found {len(steps)} steps)")
    return steps


def all_sets() -> list[list[str]]:
    seen: dict[str, list[str]] = {}
    for st in ladder():
        for s in st["sets"]:
            seen.setdefault("/".join(s), s)
    return list(seen.values())
