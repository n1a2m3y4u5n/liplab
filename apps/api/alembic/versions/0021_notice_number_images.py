"""Notices get a public number (공지 #3) and a photo list (작업 NOTICE, 2026-12-15).

``seq`` is filled for existing rows in creation order, then made required and unique. ``images`` is a JSON list
``[{src, alt, w, h}]`` (files live in the notice photo folder, see tools/notice.py).

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-15 09:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0021"
down_revision: str | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("notices", schema=None) as batch_op:
        batch_op.add_column(sa.Column("seq", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("images", sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql"), nullable=True))
    conn = op.get_bind()
    ids = conn.execute(sa.text("SELECT id FROM notices ORDER BY created_at, id")).scalars().all()
    for i, nid in enumerate(ids, start=1):
        conn.execute(sa.text("UPDATE notices SET seq = :s WHERE id = :i"), {"s": i, "i": nid})
    with op.batch_alter_table("notices", schema=None) as batch_op:
        batch_op.alter_column("seq", existing_type=sa.Integer(), nullable=False)
        batch_op.create_unique_constraint(batch_op.f("uq_notices_seq"), ["seq"])


def downgrade() -> None:
    with op.batch_alter_table("notices", schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f("uq_notices_seq"), type_="unique")
        batch_op.drop_column("images")
        batch_op.drop_column("seq")
