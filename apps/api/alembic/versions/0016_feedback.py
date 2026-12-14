"""Feedback: opinions that need no answer (mood tap, free note, problem report), free text sealed.

Revision ID: 0016
Revises: 0014
Create Date: 2026-12-14 22:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "feedback",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("mood", sa.SmallInteger(), nullable=True),
        sa.Column("reason", sa.String(length=16), nullable=True),
        sa.Column("screen", sa.String(length=120), nullable=True),
        sa.Column("item_id", sa.String(length=120), nullable=True),
        sa.Column("practice_kind", sa.String(length=16), nullable=True),
        sa.Column("entry", sa.String(length=16), nullable=True),
        sa.Column("app_build", sa.String(length=32), nullable=True),
        sa.Column("body_enc", sa.Text(), nullable=True),
        sa.Column("device_enc", sa.Text(), nullable=True),
        sa.Column("retention_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_feedback_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_feedback")),
    )
    with op.batch_alter_table("feedback", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_feedback_user_id"), ["user_id"], unique=False)
        batch_op.create_index("ix_feedback_created_at", ["created_at"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("feedback", schema=None) as batch_op:
        batch_op.drop_index("ix_feedback_created_at")
        batch_op.drop_index(batch_op.f("ix_feedback_user_id"))
    op.drop_table("feedback")
