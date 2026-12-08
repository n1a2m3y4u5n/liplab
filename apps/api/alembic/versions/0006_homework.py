"""homework: a linked teacher or guardian gives the learner a curriculum target per week; progress is counted from the
practice log, never stored (decision 0010 addendum)

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-09 12:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0006'
down_revision: str | None = '0005'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('homework',
    sa.Column('link_id', sa.Uuid(), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('target', sa.String(length=40), nullable=False),
    sa.Column('focus_enc', sa.Text(), nullable=True),
    sa.Column('per_week', sa.Integer(), nullable=False),
    sa.Column('start_on', sa.Date(), nullable=False),
    sa.Column('due_on', sa.Date(), nullable=False),
    sa.Column('note_enc', sa.Text(), nullable=True),
    sa.Column('declined_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('hidden', sa.Boolean(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_homework_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['link_id'], ['care_links.id'], name=op.f('fk_homework_link_id_care_links'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_homework'))
    )
    with op.batch_alter_table('homework', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_homework_learner_id'), ['learner_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_homework_link_id'), ['link_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('homework', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_homework_link_id'))
        batch_op.drop_index(batch_op.f('ix_homework_learner_id'))

    op.drop_table('homework')
