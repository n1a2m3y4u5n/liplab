"""App usage events (docs/ops/usage-log.md) and their long-term daily counts.

Runs as the schema owner (``LIPLAB_MIGRATE_DATABASE_URL`` → liplab_owner when the least-privilege split is on). The app
account only needs row rights on these two tables: ``ALTER DEFAULT PRIVILEGES`` from ``db-least-privilege.ps1`` covers
tables created later by the owner; when that script has not been applied, nothing extra is needed.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-14 23:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "usage_events",
        sa.Column("t", sa.DateTime(timezone=True), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("name", sa.String(length=24), nullable=False),
        sa.Column("screen", sa.String(length=64), nullable=True),
        sa.Column("props", sa.JSON().with_variant(sa.dialects.postgresql.JSONB(), "postgresql"), nullable=False),
        sa.Column("session_id", sa.String(length=40), nullable=False),
        sa.Column("device_id", sa.String(length=40), nullable=False),
        sa.Column("level", sa.String(length=8), nullable=False),
        sa.Column("learner_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["learner_id"], ["learner_profiles.id"], name=op.f("fk_usage_events_learner_id_learner_profiles"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_usage_events")),
    )
    with op.batch_alter_table("usage_events", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_usage_events_t"), ["t"], unique=False)
        batch_op.create_index(batch_op.f("ix_usage_events_name_t"), ["name", "t"], unique=False)
        batch_op.create_index(batch_op.f("ix_usage_events_learner_id"), ["learner_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_usage_events_device_id"), ["device_id"], unique=False)
    op.create_table(
        "usage_daily",
        sa.Column("day", sa.String(length=10), nullable=False),
        sa.Column("metric", sa.String(length=16), nullable=False),
        sa.Column("k1", sa.String(length=96), nullable=False),
        sa.Column("k2", sa.String(length=96), nullable=False),
        sa.Column("n", sa.BigInteger(), nullable=False),
        sa.Column("total", sa.BigInteger(), nullable=False),
        sa.PrimaryKeyConstraint("day", "metric", "k1", "k2", name=op.f("pk_usage_daily")),
    )


def downgrade() -> None:
    op.drop_table("usage_daily")
    with op.batch_alter_table("usage_events", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_usage_events_device_id"))
        batch_op.drop_index(batch_op.f("ix_usage_events_learner_id"))
        batch_op.drop_index(batch_op.f("ix_usage_events_name_t"))
        batch_op.drop_index(batch_op.f("ix_usage_events_t"))
    op.drop_table("usage_events")
