"""Import every table so ``Base.metadata`` is complete (Alembic, tests, purge)."""
from __future__ import annotations

from .db import Base
from .jobs.models import Job
from .modules.adaptive.models import Confusion, ItemRating, SkillEstimate, Staircase
from .modules.attempts.models import AttemptRecord
from .modules.auth.models import (
    AppAuthCode,
    AuthIdentity,
    EmailToken,
    AuthSession,
    LoginAttempt,
    OAuthState,
    RefreshToken,
    User,
)
from .modules.content.models import Item, ItemPhoneme, Phoneme
from .modules.billing.models import BillingEvent
from .modules.feedback.models import Feedback
from .modules.entitlements.models import EntitlementGrant, EntitlementWouldBlock, FeatureFlag, UsageCount
from .modules.hearing.models import HearingProfile, SoundCheck
from .modules.homework.models import Homework
from .modules.learners.models import LearnerProfile
from .modules.notices.models import Notice
from .modules.practice.models import PracticeLogDigest, PracticeLogSession
from .modules.privacy.models import Consent, DeletionRequest
from .modules.rank.models import RankProfile, RankRound, RankTier
from .modules.review.models import SrsCard
from .modules.reviewstate.models import ReviewState
from .modules.sharing.models import CareLink, LinkCode
from .modules.support.models import SupportAttachment, SupportMessage, SupportTicket
from .modules.training.models import Attempt, TrainingSession
from .modules.usage.models import UsageDaily, UsageEvent
from .security.audit import AuditLog
from .security.keyring import KeyRingEntry
from .security.seclog import SecurityCounter

__all__ = [
    "AppAuthCode",
    "AttemptRecord",
    "EmailToken",
    "RefreshToken",
    "Attempt",
    "AuditLog",
    "AuthIdentity",
    "AuthSession",
    "BillingEvent",
    "Base",
    "CareLink",
    "Confusion",
    "Consent",
    "DeletionRequest",
    "EntitlementGrant",
    "EntitlementWouldBlock",
    "FeatureFlag",
    "Feedback",
    "HearingProfile",
    "Homework",
    "Item",
    "ItemPhoneme",
    "ItemRating",
    "Job",
    "KeyRingEntry",
    "LearnerProfile",
    "LinkCode",
    "LoginAttempt",
    "OAuthState",
    "Notice",
    "Phoneme",
    "PracticeLogDigest",
    "PracticeLogSession",
    "RankProfile",
    "RankRound",
    "RankTier",
    "ReviewState",
    "SecurityCounter",
    "SkillEstimate",
    "SoundCheck",
    "SrsCard",
    "Staircase",
    "SupportAttachment",
    "SupportMessage",
    "SupportTicket",
    "TrainingSession",
    "User",
    "UsageCount",
    "UsageDaily",
    "UsageEvent",
]

# Learner-scoped tables, deleted when a learner is deleted (children before parents).
LEARNER_TABLES = (
    Homework, Attempt, TrainingSession, ReviewState, AttemptRecord, UsageEvent, PracticeLogDigest, PracticeLogSession, SrsCard, SkillEstimate, Staircase, Confusion, SoundCheck, HearingProfile,
)
