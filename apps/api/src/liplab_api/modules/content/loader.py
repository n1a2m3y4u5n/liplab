"""Content pack loader. Packs live in packages/content/items/*.json and are held in memory (05 §3.1 content)."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import Item, ItemPhoneme, Phoneme

SUPPORTED_SCHEMA = 1


class ContentError(ValueError):
    pass


@dataclass(frozen=True)
class ContrastSet:
    id: str
    label: str
    kind: str
    position: str
    contrast_level: int
    units: tuple[str, ...]
    bands: tuple[int, ...]
    lesson: str
    freq_band: str


@dataclass(frozen=True)
class ContentItem:
    id: str
    kind: str
    set_id: str
    target: str
    unit: str
    options: tuple[str, ...]
    option_units: dict[str, str]
    frame: str
    phonemes: tuple[tuple[str, str], ...]  # (jamo, position)
    freq_bands: tuple[str, ...]
    difficulty: int
    bands: tuple[int, ...]
    role: str
    review_status: str


@dataclass
class ContentPack:
    pack: str
    version: str
    review_status: str
    train_speakers: tuple[str, ...]
    transfer_speakers: tuple[str, ...]
    train_noise: tuple[str, ...]
    phonemes: dict[str, dict[str, Any]]
    sets: dict[str, ContrastSet]
    items: dict[str, ContentItem]
    items_by_set: dict[str, list[ContentItem]] = field(default_factory=dict)

    def viseme(self, jamo: str | None) -> str | None:
        if jamo is None:
            return None
        info = self.phonemes.get(jamo)
        return info["visemeGroup"] if info else None

    def summary(self) -> dict[str, Any]:
        return {
            "pack": self.pack,
            "version": self.version,
            "reviewStatus": self.review_status,
            "sets": [
                {"id": s.id, "label": s.label, "kind": s.kind, "contrastLevel": s.contrast_level, "units": list(s.units),
                 "bands": list(s.bands), "items": len(self.items_by_set.get(s.id, []))}
                for s in self.sets.values()
            ],
            "items": len(self.items),
            "speakers": list(self.train_speakers),
        }


def load_pack(content_dir: Path) -> ContentPack:
    files = sorted((content_dir / "items").glob("*.json"))
    if not files:
        raise ContentError(f"no content packs in {content_dir / 'items'}")
    if len(files) > 1:
        raise ContentError("one pack file is supported for now")
    raw = json.loads(files[0].read_text(encoding="utf-8"))
    return parse_pack(raw)


def parse_pack(raw: dict[str, Any]) -> ContentPack:
    if raw.get("schema") != SUPPORTED_SCHEMA:
        raise ContentError("unsupported pack schema")
    phonemes = {p["jamo"]: p for p in raw["phonemes"]}
    sets: dict[str, ContrastSet] = {}
    for s in raw["contrastSets"]:
        if s["id"] in sets:
            raise ContentError(f"duplicate set {s['id']}")
        for unit in s["units"]:
            if unit not in phonemes:
                raise ContentError(f"set {s['id']}: unknown unit {unit}")
        sets[s["id"]] = ContrastSet(
            id=s["id"], label=s["label"], kind=s["kind"], position=s["position"], contrast_level=int(s["contrastLevel"]),
            units=tuple(s["units"]), bands=tuple(s["bands"]), lesson=s["lesson"], freq_band=s["freqBand"],
        )
    items: dict[str, ContentItem] = {}
    by_set: dict[str, list[ContentItem]] = {sid: [] for sid in sets}
    for it in raw["items"]:
        iid = it["id"]
        if iid in items:
            raise ContentError(f"duplicate item {iid}")
        if it["set"] not in sets:
            raise ContentError(f"{iid}: unknown set")
        options = tuple(it["options"])
        if it["target"] not in options or set(it["optionUnits"]) != set(options):
            raise ContentError(f"{iid}: target/options mismatch")
        if it["optionUnits"][it["target"]] != it["unit"]:
            raise ContentError(f"{iid}: unit mismatch")
        if not 1 <= int(it["difficulty"]) <= 5:
            raise ContentError(f"{iid}: difficulty out of range")
        for p in it["phonemes"]:
            if p["jamo"] not in phonemes:
                raise ContentError(f"{iid}: unknown phoneme {p['jamo']}")
        item = ContentItem(
            id=iid, kind=it["kind"], set_id=it["set"], target=it["target"], unit=it["unit"], options=options,
            option_units=dict(it["optionUnits"]), frame=it["frame"],
            phonemes=tuple((p["jamo"], p["position"]) for p in it["phonemes"]), freq_bands=tuple(it["freqBands"]),
            difficulty=int(it["difficulty"]), bands=tuple(it["bands"]), role=it.get("role", "train"),
            review_status=it.get("reviewStatus", raw.get("reviewStatus", "draft")),
        )
        items[iid] = item
        by_set[item.set_id].append(item)
    for sid, members in by_set.items():
        targets = {i.target for i in members}
        for i in members:
            missing = [o for o in i.options if o not in targets]
            if missing:  # every foil must also be recorded, so A/X "different" trials and reveals have real audio
                raise ContentError(f"{i.id}: options without an item in {sid}: {missing}")
    return ContentPack(
        pack=raw["pack"], version=raw["version"], review_status=raw.get("reviewStatus", "draft"),
        train_speakers=tuple(raw["speakers"]["train"]), transfer_speakers=tuple(raw["speakers"].get("transfer", [])),
        train_noise=tuple(raw["noise"]["train"]), phonemes=phonemes, sets=sets, items=items, items_by_set=by_set,
    )


async def sync_to_db(db: AsyncSession, pack: ContentPack) -> None:
    """Mirror phonemes/items/item_phonemes so reports and joins can use them. Idempotent."""
    existing_ph = {p.jamo: p for p in (await db.execute(select(Phoneme))).scalars()}
    for jamo, info in pack.phonemes.items():
        row = existing_ph.get(jamo)
        if row is None:
            db.add(Phoneme(jamo=jamo, viseme_group=info["visemeGroup"], freq_band=info["freqBand"], manner=info["manner"]))
        else:
            row.viseme_group, row.freq_band, row.manner = info["visemeGroup"], info["freqBand"], info["manner"]
    await db.flush()
    existing = {i.id: i for i in (await db.execute(select(Item))).scalars()}
    for item in pack.items.values():
        row = existing.get(item.id)
        if row is None:
            db.add(Item(id=item.id, kind=item.kind, unit_id=item.set_id, pack_version=pack.version,
                        review_status=item.review_status))
        else:
            row.kind, row.unit_id, row.pack_version, row.review_status = (
                item.kind, item.set_id, pack.version, item.review_status)
    await db.flush()
    await db.execute(delete(ItemPhoneme).where(ItemPhoneme.item_id.in_(list(pack.items))))
    for item in pack.items.values():
        for jamo, position in item.phonemes:
            db.add(ItemPhoneme(item_id=item.id, jamo=jamo, position=position))
    await db.commit()
