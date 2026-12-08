"""security review 2026-12-09: practice-log digest (H3), audit chain can't fork (M3), comm_mode sealed and one 'self'
learner per account (L4, L3)

- practice_log_digests: the derived state the read paths need, sealed with the learner's DEK (one row per learner).
- audit_log.prev_hash UNIQUE: two writers (processes) can't both append to the same row.
- learner_profiles.comm_mode (plaintext) -> comm_mode_enc (sealed). Alembic has no keys, so existing values are not
  carried over: the API was never deployed, the same value lives sealed in the hearing profile, and the next
  hearing-profile save writes it again. Downgrade likewise brings the column back empty.
- uq_learner_profiles_one_self: at most one kind='self' profile per account (partial unique index).

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-09 18:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0007'
down_revision: str | None = '0006'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SELF_ONLY = sa.text("kind = 'self'")


def upgrade() -> None:
    op.create_table('practice_log_digests',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('sessions', sa.Integer(), nullable=False),
    sa.Column('high_id', sa.Uuid(), nullable=False),
    sa.Column('payload_enc', sa.Text(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_practice_log_digests_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('learner_id', name=op.f('pk_practice_log_digests'))
    )
    with op.batch_alter_table('audit_log', schema=None) as batch_op:
        batch_op.create_unique_constraint(batch_op.f('uq_audit_log_prev_hash'), ['prev_hash'])
    with op.batch_alter_table('learner_profiles', schema=None) as batch_op:
        batch_op.add_column(sa.Column('comm_mode_enc', sa.Text(), nullable=True))
        batch_op.drop_column('comm_mode')
        batch_op.create_index('uq_learner_profiles_one_self', ['owner_user_id'], unique=True, sqlite_where=SELF_ONLY, postgresql_where=SELF_ONLY)


def downgrade() -> None:
    with op.batch_alter_table('learner_profiles', schema=None) as batch_op:
        batch_op.drop_index('uq_learner_profiles_one_self', sqlite_where=SELF_ONLY, postgresql_where=SELF_ONLY)
        batch_op.add_column(sa.Column('comm_mode', sa.String(length=16), nullable=True))
        batch_op.drop_column('comm_mode_enc')
    with op.batch_alter_table('audit_log', schema=None) as batch_op:
        batch_op.drop_constraint(batch_op.f('uq_audit_log_prev_hash'), type_='unique')
    op.drop_table('practice_log_digests')
