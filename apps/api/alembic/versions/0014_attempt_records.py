"""Question records (attempt record v1) backed up per learner, sealed.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-14 21:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "attempt_records",
        sa.Column("learner_id", sa.Uuid(), nullable=False),
        sa.Column("client_id", sa.String(length=64), nullable=False),
        sa.Column("t", sa.DateTime(timezone=True), nullable=False),
        sa.Column("payload_mac", sa.String(length=64), nullable=False),
        sa.Column("payload_enc", sa.Text(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["learner_id"], ["learner_profiles.id"], name=op.f("fk_attempt_records_learner_id_learner_profiles"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_attempt_records")),
        sa.UniqueConstraint("learner_id", "client_id", name=op.f("uq_attempt_records_learner_id_client_id")),
    )
    with op.batch_alter_table("attempt_records", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_attempt_records_learner_id_t"), ["learner_id", "t"], unique=False)
        batch_op.create_index(batch_op.f("ix_attempt_records_learner_id_id"), ["learner_id", "id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("attempt_records", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_attempt_records_learner_id_id"))
        batch_op.drop_index(batch_op.f("ix_attempt_records_learner_id_t"))
    op.drop_table("attempt_records")
