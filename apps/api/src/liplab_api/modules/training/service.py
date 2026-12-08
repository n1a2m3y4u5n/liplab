"""Training sessions (05-architecture §5): plan → next item → attempts (server re-scores) → finish.

The session row keeps a small JSON state: the item on screen (with its hint-ladder step), pending sound-only retests,
the last five items and the intro block. Per-learner models (skills, staircases, confusions, review cards) live in
their own tables so they carry across sessions.
"""
from __future__ import annotations

import asyncio
import copy
import random
import uuid
import weakref
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from ... import ENGINE_VERSION
from ...deps import Ctx
from ...errors import AppError
from ...ids import kst_day_start, utcnow, uuid7
from ..adaptive import service as store
from ..adaptive.engine import elo
from ..adaptive.engine.bands import DEFAULT_BAND, band_start
from ..adaptive.engine.fatigue import Fatigue, FatigueAttempt, fatigue, next_session_adjust
from ..adaptive.engine.ladder import RETEST_GAP, Event, HintPolicy, ItemState, next_state, policy_for
from ..adaptive.engine.select import INTRO_BLOCK, RECENT_WINDOW, pick, pick_score
from ..adaptive.engine.staircase import snr_session_start, speed, updown, weighted_snr
from ..content.loader import ContentItem, ContentPack
from ..entitlements.service import check_limit, require
from ..hearing.service import read_latest
from ..learners.models import LearnerProfile
from ..review.models import SrsCard
from ..review.service import ensure_card_again
from .models import Attempt, TrainingSession
from .schemas import AttemptIn, SessionStartIn

HINT_STEPS = ("SOUND_TEXT", "SOUND_LIPS", "SLOW_LIPS", "REVEAL")
CARD_STEPS = ("SOUND_LIPS", "SLOW_LIPS", "REVEAL")  # §5.7: REVEAL or lip hints → review card
TRACKS = {"choices": "identify.choices", "ax": "ax.level"}
CHOICES_RANGE = (2, 4)
AX_RANGE = (1, 6)


class KeyedLocks:
    """One asyncio.Lock per training session (single process; use SELECT … FOR UPDATE across instances)."""

    def __init__(self) -> None:
        self._locks: weakref.WeakValueDictionary[uuid.UUID, asyncio.Lock] = weakref.WeakValueDictionary()

    def get(self, key: uuid.UUID) -> asyncio.Lock:
        lock = self._locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[key] = lock
        return lock


def track_key(knob: str, task: str) -> str:
    return TRACKS.get(knob) or f"{task}.{knob}"


# ---- planning ------------------------------------------------------------------------------------------------------
async def finished_history(ctx: Ctx, learner_id: uuid.UUID) -> list[tuple[int | None, float | None]]:
    rows = (
        await ctx.db.execute(
            select(TrainingSession)
            .where(TrainingSession.learner_id == learner_id, TrainingSession.status == "done")
            .order_by(TrainingSession.ended_at.desc())
            .limit(5)
        )
    ).scalars().all()
    return [(r.effort, ((r.state or {}).get("summary") or {}).get("accuracy")) for r in reversed(rows)]


def eligible_sets(pack: ContentPack, band: int, task: str, skills: dict, start: dict) -> list[str]:
    sets = list(pack.sets.values())
    by_band = [s for s in sets if band in s.bands]
    if not by_band:
        lowest = min(min(s.bands) for s in sets)
        by_band = [s for s in sets if min(s.bands) == lowest]
    levels = sorted({s.contrast_level for s in sets})
    unlocked = {lvl for lvl in levels if lvl <= start["axLevel"]}
    mastered_levels = [
        pack.sets[row.skill_key.split(".", 1)[1].rsplit(".", 1)[0]].contrast_level
        for row in skills.values()
        if row.skill_key.startswith(task + ".") and store.skill_mastered(row)
        and row.skill_key.split(".", 1)[1].rsplit(".", 1)[0] in pack.sets
    ]
    if mastered_levels:
        higher = [lvl for lvl in levels if lvl > max(mastered_levels)]
        if higher:
            unlocked.add(min(higher))
    chosen = [s.id for s in by_band if s.contrast_level in unlocked]
    if not chosen:
        floor = min(s.contrast_level for s in by_band)
        chosen = [s.id for s in by_band if s.contrast_level == floor]
    return chosen


async def build_plan(ctx: Ctx, learner: LearnerProfile, body: SessionStartIn) -> dict[str, Any]:
    pack: ContentPack = ctx.state.content
    _, payload, band = await read_latest(ctx, learner.id)
    b = DEFAULT_BAND if band is None else band
    start = band_start(b)
    adjust = next_session_adjust(await finished_history(ctx, learner.id))
    skills = await store.skills_for(ctx.db, learner.id)
    task = body.task or start["task"]
    if body.kind == "free":
        sets = body.sets or list(pack.sets)
        unknown = [s for s in sets if s not in pack.sets]
        if unknown:
            raise AppError(422, "VALIDATION_FAILED", extra={"unknownSets": unknown})
        condition = body.condition or "quiet"
    else:
        sets = eligible_sets(pack, b, task, skills, start)
        condition = "quiet"
        if task == "identify" and start["noise"] == "on":
            condition = "noise"
        elif task == "identify" and start["noise"] == "after_mastery":
            mastered = [s for s in sets if store.skill_mastered(skills.get(store.skill_key(task, s, "quiet")))]
            if mastered:
                condition, sets = "noise", mastered
    knob = body.knob or ("snr" if condition == "noise" else "ax" if task == "ax" else "choices")
    if (knob == "ax" and task != "ax") or (knob == "choices" and task != "identify") or (knob == "snr" and condition != "noise"):
        raise AppError(422, "VALIDATION_FAILED", extra={"reason": "knob does not fit task/condition"})
    minutes = body.minutes or payload.get("minutes") or start["minutes"]
    if b <= 1:
        minutes = min(minutes, start["minutes"])  # early CI / band C·D: short sessions (02 §3)
    lips_setting = (learner.settings or {}).get("lipsHints")
    return {
        "band": b,
        "bandKnown": band is not None,
        "bandProfile": start["profile"],
        "optional": start["optional"],
        "task": task,
        "condition": condition,
        "knob": knob,
        "track": track_key(knob, task),
        "sets": sets,
        "targetP": adjust["targetP"],
        "minutes": minutes,
        "plannedSeconds": int(round(minutes * 60 * adjust["lengthFactor"])),
        "snrOffsetDb": adjust["snrOffsetDb"],
        "noiseTypes": list(pack.train_noise) if condition == "noise" else [],
        "lips": b <= 3 and lips_setting is not False,
        "lipsSetting": lips_setting,
        "autoText": b <= 1,
        "choicesStart": start["choices"],
    }


async def init_track(ctx: Ctx, learner_id: uuid.UUID, plan: dict[str, Any]) -> None:
    start = band_start(plan["band"])
    knob, key = plan["knob"], plan["track"]
    if knob == "choices":
        await store.ensure_track(ctx.db, learner_id, key, float(start["choices"]))
    elif knob == "ax":
        await store.ensure_track(ctx.db, learner_id, key, float(start["axLevel"]))
    elif knob == "rate":
        await store.ensure_track(ctx.db, learner_id, key, 1.0)
    else:  # snr: start 2 dB easier than the last estimate; reset the step-size phase
        fallback = float(start["snrStartDb"] or 15.0)
        row = await store.ensure_track(ctx.db, learner_id, key, fallback)
        s = store.snr_state(row)
        base = row.level if (row.threshold_est is None and s.trials) else fallback
        level = snr_session_start(row.threshold_est, base, plan["snrOffsetDb"])
        from dataclasses import replace

        store.store_snr(row, replace(s, level=level, session_reversals=0, last_dir=0))
    if knob != "choices":
        await store.ensure_track(ctx.db, learner_id, TRACKS["choices"], float(start["choices"]))


async def start_session(ctx: Ctx, learner: LearnerProfile, body: SessionStartIn) -> TrainingSession:
    now = utcnow()
    if body.kind == "free":
        await require(ctx, "practice.free_choice")
    else:
        used = (
            await ctx.db.execute(
                select(func.count()).select_from(TrainingSession).where(
                    TrainingSession.learner_id == learner.id, TrainingSession.kind == "daily",
                    TrainingSession.started_at >= kst_day_start(now),
                )
            )
        ).scalar_one()
        await check_limit(ctx, "practice.daily_sessions", used)

    active = (
        await ctx.db.execute(
            select(TrainingSession).where(TrainingSession.learner_id == learner.id, TrainingSession.status == "active")
        )
    ).scalar_one_or_none()
    if active is not None:
        if now - active.last_activity_at > timedelta(hours=ctx.settings.stale_session_hours):
            active.status, active.ended_at = "abandoned", now
            await ctx.db.flush()
        else:
            raise AppError(409, "SESSION_ACTIVE", extra={"sessionId": str(active.id)})

    plan = await build_plan(ctx, learner, body)
    await init_track(ctx, learner.id, plan)
    session = TrainingSession(
        id=uuid7(), learner_id=learner.id, kind=body.kind, plan=plan,
        state={"served": 0, "current": None, "retests": [], "recent": [], "intro": None, "introduced": [], "speakerIdx": 0},
        status="active", engine_version=ENGINE_VERSION, started_at=now, last_activity_at=now,
    )
    ctx.db.add(session)
    try:
        await ctx.db.commit()
    except IntegrityError as exc:  # another request started one first (partial unique index)
        await ctx.db.rollback()
        raise AppError(409, "SESSION_ACTIVE") from exc
    return session


async def load_session(ctx: Ctx, learner: LearnerProfile, session_id: uuid.UUID) -> TrainingSession:
    row = (
        await ctx.db.execute(select(TrainingSession).where(TrainingSession.id == session_id).with_for_update())
    ).scalar_one_or_none()
    if row is None or row.learner_id != learner.id:
        raise AppError(404, "NOT_FOUND")
    return row


# ---- presenting items ----------------------------------------------------------------------------------------------
def choose_options(item: ContentItem, k: int, confusions: dict[tuple[str, str], int]) -> list[str]:
    if k >= len(item.options):
        return list(item.options)
    foils = sorted(
        (o for o in item.options if o != item.target),
        key=lambda o: (-confusions.get((item.unit, item.option_units[o]), 0), item.options.index(o)),
    )
    keep = {item.target, *foils[: max(1, k - 1)]}
    return [o for o in item.options if o in keep]


async def make_current(
    ctx: Ctx, learner: LearnerProfile, session: TrainingSession, item: ContentItem, speaker: str, rng: random.Random,
    item_state: dict[str, Any], retest_of: str | None = None,
) -> dict[str, Any]:
    pack: ContentPack = ctx.state.content
    plan = session.plan
    task, condition = plan["task"], plan["condition"]
    skills = await store.skills_for(ctx.db, learner.id)
    confusions = await store.confusion_map(ctx.db, learner.id)
    choices_row = await store.get_track(ctx.db, learner.id, TRACKS["choices"])
    k = int(choices_row.level) if choices_row else plan["choicesStart"]
    comparison = comparison_item = comparison_unit = None
    if task == "ax":
        foils = [o for o in item.options if o != item.target]
        if rng.random() < 0.5:
            comparison, answer = item.target, "same"
        else:
            foils.sort(key=lambda o: (-confusions.get((item.unit, item.option_units[o]), 0), item.options.index(o)))
            comparison, answer = foils[0], "different"
        comparison_unit = item.option_units[comparison]
        comparison_item = next(i.id for i in pack.items_by_set[item.set_id] if i.target == comparison)  # loader guarantees one
        options = ["same", "different"]
        option_units = {"same": item.unit, "different": comparison_unit if answer == "different" else None}
    else:
        options = choose_options(item, k, confusions)
        answer = item.target
        option_units = {o: item.option_units[o] for o in options}
    skey = store.skill_key(task, item.set_id, condition)
    srow = skills.get(skey)
    band_theta = band_start(plan["band"])["theta"]
    theta = srow.theta if srow else elo.theta0(band_theta, [r.theta for r in skills.values() if r.skill_key.startswith(task + ".")])
    ckey = store.condition_key(task, condition)
    rating = await store.get_rating(ctx.db, item.id, ckey, item.difficulty)
    c = elo.guess_rate(task, len(options))
    policy, hint_ui = policy_for(plan["band"], plan.get("lipsSetting"), store.skill_estimate(srow), store.skill_mastered(srow))
    snr = None
    noise = None
    if condition == "noise":
        snr_row = await store.get_track(ctx.db, learner.id, f"{task}.snr")
        snr = snr_row.level if snr_row else band_start(plan["band"])["snrStartDb"]
        noise = plan["noiseTypes"][session.state["served"] % len(plan["noiseTypes"])]
    rate = 1.0
    if plan["knob"] == "rate":
        from ..adaptive.engine.staircase import RATES

        rate_row = await store.get_track(ctx.db, learner.id, plan["track"])
        rate = RATES[int(rate_row.level)] if rate_row else 1.0
    served = session.state["served"]
    return {
        "key": f"{session.id.hex[:12]}.{served}.{item.id}.{speaker}{'.r' if retest_of else ''}",
        "itemId": item.id, "setId": item.set_id, "task": task, "answer": answer, "unit": item.unit,
        "options": options, "optionUnits": option_units, "comparison": comparison, "comparisonItemId": comparison_item,
        "comparisonUnit": comparison_unit, "speaker": speaker, "snrDb": snr, "noise": noise, "rate": rate,
        "step": item_state.get("step", "SOUND"), "replays": 0, "hinted": bool(item_state.get("hinted")),
        "usedLips": bool(item_state.get("usedLips")), "cardMade": bool(item_state.get("cardMade")), "chosen": None,
        "retestOf": retest_of, "policy": {"lips": policy.lips, "revealOnly": policy.reveal_only}, "hintUi": hint_ui,
        "p": elo.predict(theta, rating.b, c), "c": c, "skillKey": skey, "conditionKey": ckey,
    }


async def pick_new(ctx: Ctx, learner: LearnerProfile, session: TrainingSession, st: dict[str, Any], now: datetime,
                   rng: random.Random) -> ContentItem:
    pack: ContentPack = ctx.state.content
    plan = session.plan
    task, condition = plan["task"], plan["condition"]
    sets = list(plan["sets"])
    if task == "ax" and plan["knob"] == "ax":
        ax_row = await store.get_track(ctx.db, learner.id, TRACKS["ax"])
        level = int(ax_row.level) if ax_row else AX_RANGE[1]
        ok = [s for s in sets if pack.sets[s].contrast_level <= level]
        sets = ok or [s for s in sets if pack.sets[s].contrast_level == min(pack.sets[x].contrast_level for x in sets)]
    intro = st.get("intro")
    if intro and intro.get("left", 0) > 0 and intro["setId"] in sets:
        sets = [intro["setId"]]
    skills = await store.skills_for(ctx.db, learner.id)
    ratings = await store.ratings_for(ctx.db, store.condition_key(task, condition))
    confusions = await store.confusion_map(ctx.db, learner.id)
    due_items = set(
        (await ctx.db.execute(select(SrsCard.item_id).where(SrsCard.learner_id == learner.id, SrsCard.due_at <= now))).scalars()
    )
    choices_row = await store.get_track(ctx.db, learner.id, TRACKS["choices"])
    k = int(choices_row.level) if choices_row else plan["choicesStart"]
    band_theta = band_start(plan["band"])["theta"]
    same_task = [r.theta for r in skills.values() if r.skill_key.startswith(task + ".")]
    scored: list[tuple[str, float]] = []
    for set_id in sets:
        srow = skills.get(store.skill_key(task, set_id, condition))
        theta = srow.theta if srow else elo.theta0(band_theta, same_task)
        est = store.skill_estimate(srow)
        units = set(pack.sets[set_id].units)
        confused = any(n >= 2 for (t, ch), n in confusions.items() if t in units and ch in units)
        weak = (est is not None and est < 60) or confused
        for item in pack.items_by_set[set_id]:
            if item.role != "train":
                continue
            b = ratings[item.id].b if item.id in ratings else elo.b0(item.difficulty)
            n_opts = 2 if task == "ax" else min(k, len(item.options))
            p = elo.predict(theta, b, elo.guess_rate(task, n_opts))
            scored.append((item.id, pick_score(p, plan["targetP"], weak, item.id in due_items, item.id in st["recent"])))
    item = pack.items[pick(scored, rng)]
    if intro and intro.get("left", 0) > 0:
        intro["left"] -= 1
        st["intro"] = intro if intro["left"] > 0 else None
    elif item.set_id not in st["introduced"]:
        st["introduced"].append(item.set_id)
        if store.skill_key(task, item.set_id, condition) not in skills:
            st["intro"] = {"setId": item.set_id, "left": INTRO_BLOCK - 1}  # new contrast: 4 items together first
    return item


async def ensure_current(ctx: Ctx, learner: LearnerProfile, session: TrainingSession) -> dict[str, Any]:
    if session.status != "active":
        raise AppError(409, "SESSION_NOT_ACTIVE")
    if session.state.get("current"):
        return session.state["current"]
    pack: ContentPack = ctx.state.content
    now = utcnow()
    st = copy.deepcopy(session.state)
    rng = random.Random(f"{session.id}:{st['served']}:{len(st['retests'])}")
    speakers = list(pack.train_speakers)
    due = next((r for r in st["retests"] if r["dueAt"] <= st["served"]), None)
    if due is not None:
        st["retests"].remove(due)
        same_unit = sorted(
            (i for i in pack.items_by_set[due["setId"]] if i.unit == due["unit"] and i.id != due["originItemId"]),
            key=lambda i: i.id,
        )
        item = rng.choice(same_unit) if same_unit else pack.items[due["originItemId"]]
        others = [s for s in speakers if s != due["originSpeaker"]] or speakers
        speaker = others[st["speakerIdx"] % len(others)]
        session.state = st
        current = await make_current(ctx, learner, session, item, speaker, rng, due["itemState"], retest_of=due["originItemId"])
    else:
        item = await pick_new(ctx, learner, session, st, now, rng)
        speaker = speakers[st["speakerIdx"] % len(speakers)]
        st["recent"] = (st["recent"] + [item.id])[-RECENT_WINDOW:]
        session.state = st
        current = await make_current(ctx, learner, session, item, speaker, rng, {"step": "SOUND"})
    st["speakerIdx"] += 1
    st["current"] = current
    session.state = copy.deepcopy(st)
    session.last_activity_at = now
    await ctx.db.commit()
    return current


def present(session: TrainingSession, cur: dict[str, Any], pack: ContentPack) -> dict[str, Any]:
    plan = session.plan
    elapsed = (utcnow() - session.started_at).total_seconds()
    out: dict[str, Any] = {
        "sessionId": str(session.id),
        "itemKey": cur["key"],
        "itemId": cur["itemId"],
        "setId": cur["setId"],
        "setLabel": pack.sets[cur["setId"]].label,
        "task": cur["task"],
        "step": cur["step"],
        "isRetest": cur["retestOf"] is not None,
        "options": cur["options"],
        "audio": {
            "target": f"{cur['itemId']}@{cur['speaker']}",
            "comparison": f"{cur['comparisonItemId']}@{cur['speaker']}" if cur["comparison"] is not None else None,
            "speaker": cur["speaker"],
            "synthetic": True,  # labelled "기계 생성 음성" in the UI
        },
        "condition": {"snrDb": cur["snrDb"], "noise": cur["noise"], "rate": cur["rate"]},
        "hint": {**cur["hintUi"], "autoOpen": _auto_open(cur["step"], cur["hintUi"])},
        "progress": {"served": session.state["served"], "elapsedSeconds": int(elapsed),
                     "plannedSeconds": plan["plannedSeconds"], "timeUp": elapsed > plan["plannedSeconds"]},
    }
    if cur["step"] in HINT_STEPS:
        out["reveal"] = {"answer": cur["answer"], "chosen": cur["chosen"], "units": cur["optionUnits"],
                         "slow": cur["step"] == "SLOW_LIPS", "rate": 0.7 if cur["step"] == "SLOW_LIPS" else cur["rate"]}
    return out


def _auto_open(step: str, hint_ui: dict[str, Any]) -> bool:
    if step == "SOUND" or step == "RETEST":
        return False
    if hint_ui["mode"] in ("auto", "reveal_only"):
        return True
    return step == "SOUND_TEXT" and bool(hint_ui.get("autoOpenText"))


# ---- attempts ------------------------------------------------------------------------------------------------------
async def update_track(ctx: Ctx, learner_id: uuid.UUID, plan: dict[str, Any], r: float) -> dict[str, Any] | None:
    row = await store.get_track(ctx.db, learner_id, plan["track"])
    if row is None:
        return None
    knob = plan["knob"]
    if knob == "choices":
        store.store_updown(row, updown(store.updown_state(row), r >= 1.0, *CHOICES_RANGE))
    elif knob == "ax":
        store.store_updown(row, updown(store.updown_state(row), r >= 1.0, *AX_RANGE))
    elif knob == "snr":
        store.store_snr(row, weighted_snr(store.snr_state(row), r))
    else:
        store.store_speed(row, speed(store.speed_state(row), r >= 1.0))
    return store.track_out(row)


async def session_fatigue(ctx: Ctx, session: TrainingSession, now: datetime) -> Fatigue:
    rows = (
        await ctx.db.execute(
            select(Attempt)
            .where(Attempt.session_id == session.id, Attempt.ladder_step == "SOUND", Attempt.weight > 0)
            .order_by(Attempt.created_at, Attempt.id)
        )
    ).scalars().all()
    attempts = [FatigueAttempt(r=1.0 if a.correct else 0.0, p=a.p_expected or 0.0, rt_ms=a.rt_ms, replays=a.replays) for a in rows]
    return fatigue(attempts, (now - session.started_at).total_seconds(), session.plan["plannedSeconds"])


async def record_attempt(ctx: Ctx, learner: LearnerProfile, session: TrainingSession, body: AttemptIn) -> dict[str, Any]:
    existing = (
        await ctx.db.execute(
            select(Attempt).where(Attempt.learner_id == learner.id, Attempt.client_attempt_id == body.client_attempt_id)
        )
    ).scalar_one_or_none()
    if existing is not None:
        return {**existing.result, "replayed": True}
    if session.status != "active":
        raise AppError(409, "SESSION_NOT_ACTIVE")
    st = copy.deepcopy(session.state)
    cur = st.get("current")
    if cur is None or body.item_key != cur["key"]:
        raise AppError(409, "ITEM_MISMATCH")

    pack: ContentPack = ctx.state.content
    plan = session.plan
    now = utcnow()
    item = pack.items[cur["itemId"]]
    step = cur["step"]

    # 1. Server-side scoring of the event.
    response: str | None = None
    correct: bool | None = None
    if step == "REVEAL":
        kind, event = "confirm", Event("ANSWER", correct=True)
    elif body.kind == "confirm":
        raise AppError(422, "VALIDATION_FAILED", extra={"reason": "confirm is only for REVEAL"})
    elif body.kind == "ask_hint":
        kind, event = "ask_hint", Event("ASK_HINT")
    else:
        if body.response not in cur["options"]:
            raise AppError(422, "VALIDATION_FAILED", extra={"reason": "response is not one of the options"})
        kind, response = "answer", body.response
        correct = response == cur["answer"]
        event = Event("ANSWER", correct=correct)

    chosen_unit = None
    if kind == "answer" and not correct:
        chosen_unit = cur["comparisonUnit"] if cur["task"] == "ax" else cur["optionUnits"].get(response)
        if cur["task"] == "ax" and cur["answer"] == "same":
            chosen_unit = None  # heard a difference that was not there: no unit pair to learn from
    same_viseme = chosen_unit is not None and pack.viseme(cur["unit"]) == pack.viseme(chosen_unit)

    # 2. Ladder transition.
    before = ItemState(step=step, replays=cur["replays"] + body.replays, hinted=cur["hinted"], used_lips=cur["usedLips"])
    after = next_state(before, event, HintPolicy(lips=cur["policy"]["lips"], reveal_only=cur["policy"]["revealOnly"]), same_viseme)

    # 3. Ability and difficulty (Elo), first-try staircase, confusions, talkers.
    band_theta = band_start(plan["band"])["theta"]
    skill = await store.ensure_skill(ctx.db, learner.id, cur["skillKey"], band_theta)
    rating = await store.get_rating(ctx.db, item.id, cur["conditionKey"], item.difficulty)
    w = elo.step_weight(step) if kind in ("answer", "ask_hint") else 0.0
    r = 1.0 if correct else 0.0
    upd = elo.update(skill.theta, skill.n, rating.b, rating.n, r, w, cur["c"], update_b=item.role == "train")
    if w > 0:
        skill.theta, skill.n = upd.theta, upd.n
        rating.b, rating.n = upd.b, upd.m
    stair = None
    if step == "SOUND" and kind in ("answer", "ask_hint"):
        stair = await update_track(ctx, learner.id, plan, r)
    if chosen_unit is not None and step in ("SOUND", "RETEST"):
        await store.bump_confusion(ctx.db, learner.id, cur["unit"], chosen_unit)
    if step == "SOUND" and correct:
        skill.talkers = sorted(set(skill.talkers or []) | {cur["speaker"]})
    if after.hinted and not skill.hinted:
        skill.hinted = True
    if step == "RETEST" and kind in ("answer", "ask_hint"):
        skill.retests = (list(skill.retests or []) + [1 if correct else 0])[-5:]

    # 4. Review cards (§5.7): lip hints or REVEAL, or a missed retest.
    card_made = False
    missed_retest = step == "RETEST" and after.step == "DONE" and after.credit == 0
    if not cur["cardMade"] and (after.step in CARD_STEPS or missed_retest):
        await ensure_card_again(ctx.db, learner.id, item.id, now)
        cur["cardMade"] = card_made = True

    # 5. Item bookkeeping.
    credit = None
    item_done = after.step in ("DONE", "RETEST")
    if after.step == "DONE":
        credit = after.credit
        store.record_item_outcome(skill, credit or 0.0)
        st["served"] += 1
        st["current"] = None
    elif after.step == "RETEST":
        st["served"] += 1
        st["retests"].append({
            "dueAt": st["served"] + RETEST_GAP, "setId": item.set_id, "unit": cur["unit"], "originItemId": item.id,
            "originSpeaker": cur["speaker"],
            "itemState": {"step": "RETEST", "hinted": after.hinted, "usedLips": after.used_lips, "cardMade": cur["cardMade"]},
        })
        st["current"] = None
    else:
        cur.update(step=after.step, replays=after.replays, hinted=after.hinted, usedLips=after.used_lips,
                   chosen=response if response is not None else cur["chosen"])
        st["current"] = cur

    attempt = Attempt(
        id=uuid7(), session_id=session.id, learner_id=learner.id, item_id=item.id,
        client_attempt_id=body.client_attempt_id, task=cur["task"], skill_key=cur["skillKey"], ladder_step=step,
        condition={"snrDb": cur["snrDb"], "speaker": cur["speaker"], "rate": cur["rate"], "noise": cur["noise"]},
        response=response, correct=correct, score=credit, p_expected=upd.p, weight=w, rt_ms=body.rt_ms,
        replays=body.replays, result={},
    )
    ctx.db.add(attempt)
    session.state = st
    session.last_activity_at = now
    await ctx.db.flush()

    fat = await session_fatigue(ctx, session, now)
    if fat.suggest_stop:
        session.fatigue_flag = True
    elapsed = (now - session.started_at).total_seconds()
    result = {
        "attemptId": str(attempt.id),
        "itemKey": cur["key"],
        "kind": kind,
        "step": step,
        "nextStep": after.step,
        "correct": correct,
        "answer": cur["answer"],
        "chosen": response,
        "itemDone": item_done,
        "credit": credit,
        "hint": None if item_done else {**cur["hintUi"], "autoOpen": _auto_open(after.step, cur["hintUi"])},
        "reviewCard": card_made,
        "skill": store.skill_out(skill),
        "staircase": stair,
        "fatigue": {"score": fat.score, "suggestStop": fat.suggest_stop,
                    "signals": {"drop": fat.drop, "slow": fat.slow, "replay": fat.replay, "long": fat.long}},
        "elapsedSeconds": int(elapsed),
        "timeUp": elapsed > plan["plannedSeconds"],
        "replayed": False,
    }
    attempt.result = result
    try:
        await ctx.db.commit()
    except IntegrityError as exc:  # same client_attempt_id raced in
        await ctx.db.rollback()
        raise AppError(409, "CONFLICT") from exc
    return result


# ---- finishing -----------------------------------------------------------------------------------------------------
async def finish_session(ctx: Ctx, learner: LearnerProfile, session: TrainingSession, effort: int | None) -> dict[str, Any]:
    if session.status == "done":
        return {"sessionId": str(session.id), "status": "done", "effort": session.effort,
                "summary": session.state.get("summary"), "nextSession": next_session_adjust(await finished_history(ctx, learner.id))}
    if session.status != "active":
        raise AppError(409, "SESSION_NOT_ACTIVE")
    pack: ContentPack = ctx.state.content
    now = utcnow()
    rows = (
        await ctx.db.execute(
            select(Attempt).where(Attempt.session_id == session.id, Attempt.ladder_step == "SOUND", Attempt.weight > 0)
        )
    ).scalars().all()
    by_set: dict[str, dict[str, Any]] = {}
    for a in rows:
        set_id = pack.items[a.item_id].set_id if a.item_id in pack.items else "unknown"
        entry = by_set.setdefault(set_id, {"setId": set_id, "label": pack.sets[set_id].label if set_id in pack.sets else set_id,
                                           "correct": 0, "total": 0})
        entry["total"] += 1
        entry["correct"] += 1 if a.correct else 0
    total = len(rows)
    correct = sum(1 for a in rows if a.correct)
    st = copy.deepcopy(session.state)
    summary = {
        "items": st["served"],
        "firstTry": {"correct": correct, "total": total},
        "accuracy": round(correct / total, 4) if total else None,
        "bySet": sorted(by_set.values(), key=lambda e: (-e["total"], e["setId"])),
        "retestsLeft": len(st["retests"]),
        "fatigueFlag": session.fatigue_flag,
        "elapsedSeconds": int((now - session.started_at).total_seconds()),
    }
    st.update(summary=summary, current=None, retests=[])
    session.state = st
    session.status, session.effort, session.ended_at = "done", effort, now
    await ctx.db.flush()
    next_plan = next_session_adjust(await finished_history(ctx, learner.id))
    await ctx.db.commit()
    return {"sessionId": str(session.id), "status": "done", "effort": effort, "summary": summary, "nextSession": next_plan}
