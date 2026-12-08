"""usage counts: per-day uses of quota keys with nothing else to count (speaking reference scores)

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-09 05:10:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0003'
down_revision: str | None = '0002'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('usage_counts',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('feature', sa.String(length=64), nullable=False),
    sa.Column('day', sa.String(length=10), nullable=False),
    sa.Column('n', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_usage_counts_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('user_id', 'feature', 'day', name=op.f('pk_usage_counts'))
    )


def downgrade() -> None:
    op.drop_table('usage_counts')
