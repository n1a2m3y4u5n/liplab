"""The old app's synthetic clip library (DEV ONLY: Supertonic output, licence unconfirmed, never in the repo).

Read in place from ``LIPLAB_OLD_SOUND`` (default D:/work/liplab-old/backend/data/sound): ``manifest.json`` names
every clip (voice → text → {id, ms, syl, text}); the audio is ``clips/<id>.ogg``.
"""
from __future__ import annotations

import json
import os
import zlib
from dataclasses import dataclass
from pathlib import Path

from . import rules, text as T

OLD_SOUND = Path(os.environ.get("LIPLAB_OLD_SOUND", "D:/work/liplab-old/backend/data/sound"))
VOICES = ("f1", "m1", "f2", "m2", "m3")


@dataclass(frozen=True)
class Clip:
    id: str
    voice: str
    text: str           # the manifest key = the text the app shows and indexes
    ms: int
    old_syl: list | None

    @property
    def path(self) -> Path:
        return OLD_SOUND / "clips" / f"{self.id}.ogg"

    @property
    def bucket(self) -> str:
        return bucket(self.text)

    @property
    def half(self) -> int:
        return half(self.text)


def bucket(text: str) -> str:
    """Length bucket of the rules (rules.bucket): '1' · 'short' 2–4 syllables · 'long' 5+."""
    return rules.bucket(text)


def half(text: str) -> int:
    """Tune (0) / test (1) split by text, so a text and its faults never sit on both sides."""
    return zlib.crc32(text.encode("utf-8")) % 2


def clips() -> list[Clip]:
    m = json.loads((OLD_SOUND / "manifest.json").read_text(encoding="utf-8"))
    out = []
    for voice, texts in m["clips"].items():
        for text, c in texts.items():
            out.append(Clip(c["id"], voice, text, int(c["ms"]), c.get("syl")))
    out.sort(key=lambda c: (c.text, VOICES.index(c.voice) if c.voice in VOICES else 9))
    return out
