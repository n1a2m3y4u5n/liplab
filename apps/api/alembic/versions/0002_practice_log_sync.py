"""practice log sync: on-device practice sessions backed up append-only, payload sealed with the learner DEK
(decision 0006)

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-09 02:04:06.129236
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0002'
down_revision: str | None = '0001'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('practice_log_sessions',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('client_id', sa.String(length=64), nullable=False),
    sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('ended_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('trial_count', sa.Integer(), nullable=False),
    sa.Column('payload_mac', sa.String(length=64), nullable=False),
    sa.Column('payload_enc', sa.Text(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_practice_log_sessions_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_practice_log_sessions')),
    sa.UniqueConstraint('learner_id', 'client_id', name=op.f('uq_practice_log_sessions_learner_id_client_id'))
    )
    with op.batch_alter_table('practice_log_sessions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_practice_log_sessions_learner_id_id'), ['learner_id', 'id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('practice_log_sessions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_practice_log_sessions_learner_id_id'))

    op.drop_table('practice_log_sessions')
