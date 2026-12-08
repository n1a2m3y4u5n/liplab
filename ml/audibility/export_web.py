"""Write the web coefficients (apps/web/src/data/audibility.json, < 10 KB) and the parity fixtures the Vitest suite
checks the TypeScript port against (apps/web/src/hearing/audibility.fixtures.json, test-only).

The shipped coefficients are the psychoacoustic baseline: ANSI S3.5 tables + the cue table in cues.py. Nothing in
them is derived from the clips. ``policy`` holds the app's conservative switches (when an audiogram may reorder a
step's sets), set by hand from the baseline's own spread on the archetypes (flat losses must not reorder anything).
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

import archetypes
import ladder
import sii
from baseline import EFFORT_WEIGHTS, Listener
from cues import CUES, VOWEL_ALIAS

REPO = Path(__file__).resolve().parents[2]
WEB_JSON = REPO / "apps" / "web" / "src" / "data" / "audibility.json"
FIXTURES = REPO / "apps" / "web" / "src" / "hearing" / "audibility.fixtures.json"
POLICY = {
    # reorder/emphasise only when the step's sets differ by at least this much (difficulty units, 0–1)
    "minSpread": 0.10,
    # never push a set the model thinks is (almost) inaudible: practise what is hard but still partly heard
    "maxEmphasis": 0.85,
    # name a sound in the note only if it is this much harder than the learner's own median sound
    "noteMargin": 0.15,
}


def coefficients() -> dict:
    r = lambda xs, d=2: [round(float(x), d) for x in xs]  # noqa: E731
    return {
        "v": 1,
        "about": "ANSI S3.5-1997 SII 1/3-oct tables × per-phoneme cue regions (ml/audibility, docs/03-ml/audibility-model-card.md)",
        "freqs": r(sii.FREQS, 0),
        "importance": r(sii.IMPORTANCE, 4),
        "internalNoise": r(sii.INTERNAL_NOISE, 1),
        "speech": {e: r(sii.SPEECH[e]) for e in sii.EFFORTS},
        "effortWeights": EFFORT_WEIGHTS,
        "cues": {k: [r(c, 2) for c in comps] for k, comps in CUES.items()},
        "vowelAlias": VOWEL_ALIAS,
        "policy": POLICY,
    }


def fixtures() -> dict:
    sets = ladder.all_sets()
    cases = []
    for fam, name, th in archetypes.named():
        if name not in {"normal", "flat-mild", "flat-severe", "slope-2", "steep-2", "notch-moderate", "cookie-mild",
                        "reverse-moderate"}:
            continue
        pts = archetypes.as_points(th)
        if name == "steep-2":  # exercise the better-ear rule and a missing point
            pts = [{"hz": p["hz"], "right": p["right"], "left": p["left"] + 10} for p in pts if p["hz"] != 3000]
        L = Listener.from_points(pts)
        cases.append({
            "name": name,
            "audiogram": pts,
            "sii": round(L.sii(), 6),
            "phonemes": {k: round(v, 6) for k, v in L.all_phonemes().items()},
            "contrasts": {"/".join(s): round(L.contrast(s), 6) for s in sets},
            "items": [{"answer": s[0], "options": s, "d": round(L.contrast(s, s[0]), 6)} for s in sets if len(s) > 2],
        })
    return {"sets": sets, "cases": cases}


def main() -> None:
    coef = coefficients()
    WEB_JSON.write_text(json.dumps(coef, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    FIXTURES.parent.mkdir(parents=True, exist_ok=True)
    FIXTURES.write_text(json.dumps(fixtures(), ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    size = WEB_JSON.stat().st_size
    print(f"{WEB_JSON.relative_to(REPO)}: {size} bytes; fixtures {FIXTURES.stat().st_size} bytes")
    assert size < 10_000, "coefficients file must stay under 10 KB"


if __name__ == "__main__":
    main()
