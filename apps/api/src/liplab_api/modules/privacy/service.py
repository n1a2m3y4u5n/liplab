"""Consents (append-only), JSON export, account deletion (lock → 7-day grace → purge + DEK destruction)."""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ...ids import utcnow
from ...jobs.models import Job
from ...models import LEARNER_TABLES
from ...security.keyring import OWNER_LEARNER, OWNER_USER, KeyRing
from ..adaptive.models import Confusion, SkillEstimate, Staircase
from ..auth.models import AppAuthCode, AuthIdentity, EmailToken, AuthSession, LoginAttempt, OAuthState, RefreshToken, User
from ..billing.models import BillingEvent
from ..entitlements.models import EntitlementGrant, EntitlementWouldBlock, UsageCount
from ..hearing.models import HearingProfile, SoundCheck
from ..homework.models import Homework
from ..learners.models import LearnerProfile
from ..learners.service import comm_mode_of
from ..attempts.service import export_rows as export_attempts
from ..practice.service import learner_rows, open_session
from ..review.models import SrsCard
from ..sharing.models import CareLink, LinkCode
from ..feedback.service import export_user_feedback, purge_user_feedback
from ..rank.service import export_user_rank, purge_user_rank
from ..support.models import SupportAttachment, SupportTicket
from ..support.service import export_user_tickets, purge_ticket
from ...security.keyring import OWNER_ATTACHMENT, OWNER_LEARNER, OWNER_USER, KeyRing
from ..training.models import Attempt, TrainingSession
from ..usage.models import UsageEvent
from ..usage.service import purge_for_learners as purge_usage_for_learners
from .models import Consent

PURGE_JOB = "account.purge"
EXPORT_FORMAT = "liplab-export"
EXPORT_VERSION = 1


# ---- consents ------------------------------------------------------------------------------------------------------
async def record_consent(
    db: AsyncSession, user_id: uuid.UUID, kind: str, version: str, granted: bool, learner_id: uuid.UUID | None = None
) -> Consent:
    row = Consent(user_id=user_id, learner_id=learner_id, kind=kind, version=version, granted=granted, created_at=utcnow())
    db.add(row)
    await db.flush()
    return row


async def latest_consents(db: AsyncSession, user_id: uuid.UUID) -> list[Consent]:
    rows = (
        await db.execute(select(Consent).where(Consent.user_id == user_id).order_by(Consent.created_at, Consent.id))
    ).scalars().all()
    latest: dict[tuple[str, uuid.UUID | None], Consent] = {}
    for row in rows:
        latest[(row.kind, row.learner_id)] = row
    return list(latest.values())


async def has_consent(db: AsyncSession, user_id: uuid.UUID, kind: str, learner_id: uuid.UUID | None = None) -> bool:
    row = (
        await db.execute(
            select(Consent.granted)
            .where(Consent.user_id == user_id, Consent.kind == kind, Consent.learner_id == learner_id)
            .order_by(Consent.created_at.desc(), Consent.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    return bool(row)


# ---- export --------------------------------------------------------------------------------------------------------
_SECRET_COLUMNS = {"password_hash", "token_hash", "csrf_secret", "dek_wrapped", "code_hash"}


async def _homework(keys: KeyRing, hw: Homework, *, viewer: bool = False) -> dict[str, Any]:
    """``viewer``: the copy in the giver's export leaves out ``hidden``, the learner's own screen choice, which the API
    never shows the viewer either (security review L1)."""
    async def opened(column: str) -> str | None:
        blob = getattr(hw, column)
        return None if blob is None else await keys.open(OWNER_LEARNER, hw.learner_id, "homework", column, hw.id, blob)

    out = {**_plain(hw), "focus": await opened("focus_enc"), "note": await opened("note_enc")}
    if viewer:
        out.pop("hidden", None)
    return out


# A viewer's own export lists their links with what GET /shared shows them and no more (security review L1): while a
# link is pending, nothing about the learner (no id); the learner's side of the link (their label, a guardian's
# consent) is never included.
_VIEWER_LINK_FIELDS = ("id", "role", "status", "scopes", "created_at", "updated_at", "approved_at")


def _viewer_link(c: CareLink) -> dict[str, Any]:
    plain = _plain(c)
    out = {k: plain.get(k) for k in _VIEWER_LINK_FIELDS}
    active = c.status == "active"
    out["learner_id"] = plain["learner_id"] if active else None
    if not active:
        out["scopes"], out["approved_at"] = [], None
    return out


def _plain(row: Any, skip: set[str] | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for col in row.__table__.columns:
        name = col.key
        if name in _SECRET_COLUMNS or name.endswith("_enc") or (skip and name in skip):
            continue
        value = getattr(row, name)
        if isinstance(value, uuid.UUID):
            value = str(value)
        elif isinstance(value, (datetime, date)):
            value = value.isoformat()
        out[name] = value
    return out


async def _review_state(db: AsyncSession, keys: KeyRing, learner_id: uuid.UUID) -> list[dict[str, Any]]:
    import json

    from ..reviewstate.models import ReviewState

    row = await db.get(ReviewState, learner_id)
    if row is None:
        return []
    return json.loads(await keys.open(OWNER_LEARNER, learner_id, "review_states", "payload_enc", learner_id, row.payload_enc))


async def export_user(db: AsyncSession, keys: KeyRing, user: User) -> dict[str, Any]:
    from ..auth.service import is_placeholder_email  # here, not at the top: auth.service imports this module

    email = await keys.open(OWNER_USER, user.id, "users", "email_enc", user.id, user.email_enc)
    learners_out = []
    learners = (await db.execute(select(LearnerProfile).where(LearnerProfile.owner_user_id == user.id))).scalars().all()
    for learner in learners:
        lid = learner.id
        name = await keys.open(OWNER_LEARNER, lid, "learner_profiles", "display_name_enc", lid, learner.display_name_enc)
        profiles = []
        for hp in (await db.execute(select(HearingProfile).where(HearingProfile.learner_id == lid).order_by(HearingProfile.version))).scalars():
            profiles.append({
                **_plain(hp),
                "profile": await keys.open_json(OWNER_LEARNER, lid, "hearing_profiles", "payload_enc", hp.id, hp.payload_enc),
                "band": await keys.open_json(OWNER_LEARNER, lid, "hearing_profiles", "band_enc", hp.id, hp.band_enc),
            })
        checks = []
        for sc in (await db.execute(select(SoundCheck).where(SoundCheck.learner_id == lid).order_by(SoundCheck.created_at))).scalars():
            checks.append({**_plain(sc), "result": await keys.open_json(OWNER_LEARNER, lid, "sound_checks", "result_enc", sc.id, sc.result_enc)})

        async def rows(model: Any, order: Any) -> list[dict[str, Any]]:
            return [_plain(r) for r in (await db.execute(select(model).where(model.learner_id == lid).order_by(order))).scalars()]

        learners_out.append({
            **_plain(learner),
            "display_name": name,
            "comm_mode": await comm_mode_of(keys, learner),
            "hearing_profiles": profiles,
            "sound_checks": checks,
            "training_sessions": await rows(TrainingSession, TrainingSession.started_at),
            "attempts": await rows(Attempt, Attempt.created_at),
            "skill_estimates": await rows(SkillEstimate, SkillEstimate.skill_key),
            "staircases": await rows(Staircase, Staircase.track_key),
            "confusions": await rows(Confusion, Confusion.target_unit),
            "srs_cards": await rows(SrsCard, SrsCard.card_key),
            # The review list (wrong items, counts, times, solved/hidden/deleted), decrypted.
            "review_state": await _review_state(db, keys, lid),
            # Every question record backed up by sync (docs/app/attempt-record.md), decrypted.
            "attempt_records": await export_attempts(keys, db, lid),
            # App usage events from this account (docs/ops/usage-log.md): what the app sent while signed in, newest 50,000.
            "usage_events": [
                _plain(r, skip={"learner_id"}) for r in reversed((await db.execute(
                    select(UsageEvent).where(UsageEvent.learner_id == lid).order_by(UsageEvent.t.desc()).limit(50_000)
                )).scalars().all())
            ],
            # On-device practice sessions backed up by sync, decrypted into the web SessionLog shape (re-importable).
            "practice_log": [
                {**_plain(r, skip={"payload_mac"}), "session": await open_session(keys, r)} for r in await learner_rows(db, lid)
            ],
            # Who this learner shares with (decision 0010): each link, its scopes and how the viewer introduced themselves.
            "care_links": [
                {**_plain(c), "viewer_name": await keys.open(OWNER_USER, c.viewer_user_id, "care_links", "viewer_name_enc", c.id,
                                                             c.viewer_name_enc)}
                for c in (await db.execute(select(CareLink).where(CareLink.learner_id == lid).order_by(CareLink.created_at))).scalars()
            ],
            "link_codes": await rows(LinkCode, LinkCode.created_at),  # id, times, use — never the code or its hash
            # Homework given to this learner (decision 0010 addendum): target, dates, and the sealed focus and note.
            "homework": [await _homework(keys, hw) for hw in (
                await db.execute(select(Homework).where(Homework.learner_id == lid).order_by(Homework.created_at))
            ).scalars()],
        })
    consents = (await db.execute(select(Consent).where(Consent.user_id == user.id).order_by(Consent.created_at))).scalars()
    grants = (await db.execute(select(EntitlementGrant).where(EntitlementGrant.user_id == user.id))).scalars()
    usage = (await db.execute(select(UsageCount).where(UsageCount.user_id == user.id).order_by(UsageCount.day))).scalars()
    billing = (await db.execute(select(BillingEvent).where(BillingEvent.user_id == user.id).order_by(BillingEvent.created_at))).scalars()
    sessions = (await db.execute(select(AuthSession).where(AuthSession.user_id == user.id))).scalars()
    identities_rows = (
        await db.execute(select(AuthIdentity).where(AuthIdentity.user_id == user.id).order_by(AuthIdentity.created_at))
    ).scalars().all()
    identities_out = [
        {
            **_plain(i, skip={"subject_bidx"}),
            "email": (
                await keys.open(OWNER_USER, user.id, "auth_identities", "email_enc", i.id, i.email_enc)
                if i.email_enc is not None
                else None
            ),
        }
        for i in identities_rows
    ]
    # Learners who share with this account (as a therapist or guardian): the link only, never their data.
    viewing = [
        {
            **_viewer_link(c),
            "my_name": await keys.open(OWNER_USER, user.id, "care_links", "viewer_name_enc", c.id, c.viewer_name_enc),
            # homework this account gave through the link: what it wrote, not the learner's progress or private choices
            "homework_given": [await _homework(keys, hw, viewer=True) for hw in (
                await db.execute(select(Homework).where(Homework.link_id == c.id).order_by(Homework.created_at))
            ).scalars()],
        }
        for c in (await db.execute(select(CareLink).where(CareLink.viewer_user_id == user.id).order_by(CareLink.created_at))).scalars()
    ]
    return {
        "format": EXPORT_FORMAT,
        "version": EXPORT_VERSION,
        "exported_at": utcnow().isoformat(),
        "account": {**_plain(user, skip={"email_bidx"}), "email": None if is_placeholder_email(email) else email},  # 이메일 없는 소셜 가입의 자리표시 주소는 내보내지 않는다
        "consents": [_plain(c) for c in consents],
        "entitlement_grants": [_plain(g) for g in grants],
        "usage_counts": [_plain(u) for u in usage],
        "billing_events": [_plain(b) for b in billing],
        "auth_sessions": [_plain(s) for s in sessions],
        "auth_identities": identities_out,
        "support_tickets": await export_user_tickets(db, keys, user.id),
        "feedback": await export_user_feedback(db, keys, user.id),
        "rank": await export_user_rank(db, user.id),
        "learners": learners_out,
        "shared_with_me": viewing,
    }


# ---- deletion ------------------------------------------------------------------------------------------------------
async def request_deletion(db: AsyncSession, user: User, grace_days: int) -> datetime:
    now = utcnow()
    purge_at = now + timedelta(days=grace_days)
    user.status = "deleting"
    user.delete_after = purge_at
    await db.execute(
        update(AuthSession).where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None)).values(revoked_at=now)
    )
    db.add(Job(kind=PURGE_JOB, payload={"user_id": str(user.id)}, run_after=purge_at))
    await db.flush()
    return purge_at


async def cancel_deletion(db: AsyncSession, user: User) -> None:
    user.status = "active"
    user.delete_after = None
    jobs = (await db.execute(select(Job).where(Job.kind == PURGE_JOB, Job.status == "queued"))).scalars().all()
    for job in jobs:
        if job.payload.get("user_id") == str(user.id):
            job.status = "cancelled"
    await db.flush()


async def purge_learner(db: AsyncSession, keys: KeyRing, learner_id: uuid.UUID) -> None:
    """Delete every learner-scoped row and destroy the learner's DEK (crypto-shredding covers backups)."""
    for model in LEARNER_TABLES:
        await db.execute(delete(model).where(model.learner_id == learner_id))
    await db.execute(delete(Consent).where(Consent.learner_id == learner_id))
    await db.execute(delete(LearnerProfile).where(LearnerProfile.id == learner_id))
    await keys.destroy(OWNER_LEARNER, learner_id)
    await db.flush()


async def purge_account(db: AsyncSession, keys: KeyRing, user_id: uuid.UUID) -> bool:
    user = await db.get(User, user_id)
    if user is None:
        return False
    learner_ids = (await db.execute(select(LearnerProfile.id).where(LearnerProfile.owner_user_id == user_id))).scalars().all()
    await purge_usage_for_learners(db, list(learner_ids))  # before the learners: also the same devices' earlier trial-time events
    for lid in learner_ids:
        await purge_learner(db, keys, lid)
    ticket_ids = (await db.execute(select(SupportTicket.id).where(SupportTicket.user_id == user_id))).scalars().all()
    for tid in ticket_ids:
        await purge_ticket(db, keys, tid)
    await purge_user_feedback(db, keys, user_id)
    await purge_user_rank(db, user_id)
    unattached = (
        await db.execute(select(SupportAttachment.id).where(SupportAttachment.uploader_user_id == user_id))
    ).scalars().all()
    for aid in unattached:
        await keys.destroy(OWNER_ATTACHMENT, aid)
    if unattached:
        await db.execute(delete(SupportAttachment).where(SupportAttachment.uploader_user_id == user_id))
    await db.execute(delete(LoginAttempt).where(LoginAttempt.key == user.email_bidx))
    for model in (RefreshToken, AppAuthCode, EmailToken, AuthIdentity, AuthSession, OAuthState, Consent, EntitlementGrant, EntitlementWouldBlock):
        await db.execute(delete(model).where(model.user_id == user_id))
    await db.execute(delete(User).where(User.id == user_id))
    await keys.destroy(OWNER_USER, user_id)
    await db.flush()
    return True


async def count_user_rows(db: AsyncSession, user_id: uuid.UUID) -> int:
    return (await db.execute(select(func.count()).select_from(User).where(User.id == user_id))).scalar_one()
