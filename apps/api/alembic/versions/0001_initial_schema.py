"""initial schema: accounts, sessions, key ring, learners, hearing, content mirror, training, adaptive state,
review, entitlements, consents, audit log, jobs (05-architecture §4)

Revision ID: 0001
Revises: 
Create Date: 2026-12-09 00:54:08.914787
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0001'
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('audit_log',
    sa.Column('ts', sa.DateTime(timezone=True), nullable=False),
    sa.Column('actor_id', sa.Uuid(), nullable=True),
    sa.Column('action', sa.String(length=48), nullable=False),
    sa.Column('target', sa.String(length=80), nullable=True),
    sa.Column('learner_id', sa.Uuid(), nullable=True),
    sa.Column('ip_hmac', sa.String(length=64), nullable=True),
    sa.Column('outcome', sa.String(length=16), nullable=False),
    sa.Column('detail', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=True),
    sa.Column('prev_hash', sa.String(length=64), nullable=False),
    sa.Column('hash', sa.String(length=64), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_log')),
    sa.UniqueConstraint('hash', name=op.f('uq_audit_log_hash'))
    )
    with op.batch_alter_table('audit_log', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_audit_log_actor_id_ts'), ['actor_id', 'ts'], unique=False)
        batch_op.create_index(batch_op.f('ix_audit_log_ts'), ['ts'], unique=False)

    op.create_table('feature_flags',
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('value', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('key', name=op.f('pk_feature_flags'))
    )
    op.create_table('item_ratings',
    sa.Column('item_id', sa.String(length=80), nullable=False),
    sa.Column('condition_key', sa.String(length=48), nullable=False),
    sa.Column('b', sa.Float(), nullable=False),
    sa.Column('n', sa.Integer(), nullable=False),
    sa.PrimaryKeyConstraint('item_id', 'condition_key', name=op.f('pk_item_ratings'))
    )
    op.create_table('items',
    sa.Column('id', sa.String(length=80), nullable=False),
    sa.Column('kind', sa.String(length=16), nullable=False),
    sa.Column('unit_id', sa.String(length=48), nullable=False),
    sa.Column('pack_version', sa.String(length=32), nullable=False),
    sa.Column('review_status', sa.String(length=16), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_items'))
    )
    with op.batch_alter_table('items', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_items_unit_id'), ['unit_id'], unique=False)

    op.create_table('jobs',
    sa.Column('kind', sa.String(length=48), nullable=False),
    sa.Column('payload', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('run_after', sa.DateTime(timezone=True), nullable=False),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('attempts', sa.Integer(), nullable=False),
    sa.Column('last_error', sa.Text(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_jobs'))
    )
    with op.batch_alter_table('jobs', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_jobs_status_run_after'), ['status', 'run_after'], unique=False)

    op.create_table('key_ring',
    sa.Column('owner_type', sa.String(length=16), nullable=False),
    sa.Column('owner_id', sa.Uuid(), nullable=False),
    sa.Column('dek_wrapped', sa.LargeBinary(length=128), nullable=True),
    sa.Column('kek_version', sa.String(length=16), nullable=True),
    sa.Column('destroyed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_key_ring')),
    sa.UniqueConstraint('owner_type', 'owner_id', name=op.f('uq_key_ring_owner_type_owner_id'))
    )
    op.create_table('login_attempts',
    sa.Column('key', sa.String(length=64), nullable=False),
    sa.Column('attempts', sa.Integer(), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('key', name=op.f('pk_login_attempts'))
    )
    op.create_table('phonemes',
    sa.Column('jamo', sa.String(length=4), nullable=False),
    sa.Column('viseme_group', sa.String(length=16), nullable=False),
    sa.Column('freq_band', sa.String(length=8), nullable=False),
    sa.Column('manner', sa.String(length=16), nullable=False),
    sa.PrimaryKeyConstraint('jamo', name=op.f('pk_phonemes'))
    )
    op.create_table('users',
    sa.Column('email_bidx', sa.String(length=64), nullable=False),
    sa.Column('email_enc', sa.Text(), nullable=False),
    sa.Column('password_hash', sa.String(length=255), nullable=False),
    sa.Column('kind', sa.String(length=16), nullable=False),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('tz', sa.String(length=64), nullable=False),
    sa.Column('delete_after', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_users')),
    sa.UniqueConstraint('email_bidx', name=op.f('uq_users_email_bidx'))
    )
    op.create_table('auth_sessions',
    sa.Column('token_hash', sa.String(length=64), nullable=False),
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('client', sa.String(length=16), nullable=False),
    sa.Column('csrf_secret', sa.LargeBinary(length=32), nullable=False),
    sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('idle_expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_auth_sessions_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_auth_sessions')),
    sa.UniqueConstraint('token_hash', name=op.f('uq_auth_sessions_token_hash'))
    )
    with op.batch_alter_table('auth_sessions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_auth_sessions_user_id'), ['user_id'], unique=False)

    op.create_table('entitlement_grants',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('plan', sa.String(length=16), nullable=False),
    sa.Column('source', sa.String(length=16), nullable=False),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('starts_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('ends_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_entitlement_grants_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_entitlement_grants'))
    )
    with op.batch_alter_table('entitlement_grants', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_entitlement_grants_user_id_status'), ['user_id', 'status'], unique=False)

    op.create_table('entitlement_would_block',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('feature', sa.String(length=64), nullable=False),
    sa.Column('day', sa.String(length=10), nullable=False),
    sa.Column('n', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_entitlement_would_block_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('user_id', 'feature', 'day', name=op.f('pk_entitlement_would_block'))
    )
    op.create_table('item_phonemes',
    sa.Column('item_id', sa.String(length=80), nullable=False),
    sa.Column('jamo', sa.String(length=4), nullable=False),
    sa.Column('position', sa.String(length=8), nullable=False),
    sa.ForeignKeyConstraint(['item_id'], ['items.id'], name=op.f('fk_item_phonemes_item_id_items'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['jamo'], ['phonemes.jamo'], name=op.f('fk_item_phonemes_jamo_phonemes')),
    sa.PrimaryKeyConstraint('item_id', 'jamo', 'position', name=op.f('pk_item_phonemes'))
    )
    op.create_table('learner_profiles',
    sa.Column('owner_user_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=16), nullable=False),
    sa.Column('display_name_enc', sa.Text(), nullable=False),
    sa.Column('comm_mode', sa.String(length=16), nullable=True),
    sa.Column('settings', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['owner_user_id'], ['users.id'], name=op.f('fk_learner_profiles_owner_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_learner_profiles'))
    )
    with op.batch_alter_table('learner_profiles', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_learner_profiles_owner_user_id'), ['owner_user_id'], unique=False)

    op.create_table('confusions',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('target_unit', sa.String(length=8), nullable=False),
    sa.Column('chosen_unit', sa.String(length=8), nullable=False),
    sa.Column('n', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_confusions_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('learner_id', 'target_unit', 'chosen_unit', name=op.f('pk_confusions'))
    )
    op.create_table('consents',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('learner_id', sa.Uuid(), nullable=True),
    sa.Column('kind', sa.String(length=32), nullable=False),
    sa.Column('version', sa.String(length=32), nullable=False),
    sa.Column('granted', sa.Boolean(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_consents_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_consents_user_id_users'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_consents'))
    )
    with op.batch_alter_table('consents', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_consents_user_id_learner_id_kind_created_at'), ['user_id', 'learner_id', 'kind', 'created_at'], unique=False)

    op.create_table('hearing_profiles',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('version', sa.Integer(), nullable=False),
    sa.Column('payload_enc', sa.Text(), nullable=False),
    sa.Column('band_enc', sa.Text(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_hearing_profiles_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_hearing_profiles')),
    sa.UniqueConstraint('learner_id', 'version', name=op.f('uq_hearing_profiles_learner_id_version'))
    )
    op.create_table('skill_estimates',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('skill_key', sa.String(length=80), nullable=False),
    sa.Column('theta', sa.Float(), nullable=False),
    sa.Column('n', sa.Integer(), nullable=False),
    sa.Column('ewma_raw', sa.Float(), nullable=False),
    sa.Column('ewma_n', sa.Integer(), nullable=False),
    sa.Column('mastered_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('talkers', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('retests', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('hinted', sa.Boolean(), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_skill_estimates_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('learner_id', 'skill_key', name=op.f('pk_skill_estimates'))
    )
    op.create_table('sound_checks',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=16), nullable=False),
    sa.Column('result_enc', sa.Text(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_sound_checks_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_sound_checks'))
    )
    with op.batch_alter_table('sound_checks', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_sound_checks_learner_id_created_at'), ['learner_id', 'created_at'], unique=False)

    op.create_table('srs_cards',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('card_key', sa.String(length=96), nullable=False),
    sa.Column('item_id', sa.String(length=80), nullable=True),
    sa.Column('state', sa.Integer(), nullable=False),
    sa.Column('step', sa.Integer(), nullable=True),
    sa.Column('stability', sa.Float(), nullable=True),
    sa.Column('difficulty', sa.Float(), nullable=True),
    sa.Column('due_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('last_review_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('reps', sa.Integer(), nullable=False),
    sa.Column('lapses', sa.Integer(), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_srs_cards_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_srs_cards')),
    sa.UniqueConstraint('learner_id', 'card_key', name=op.f('uq_srs_cards_learner_id_card_key'))
    )
    with op.batch_alter_table('srs_cards', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_srs_cards_learner_id_due_at'), ['learner_id', 'due_at'], unique=False)

    op.create_table('staircases',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('track_key', sa.String(length=48), nullable=False),
    sa.Column('level', sa.Float(), nullable=False),
    sa.Column('reversals', sa.Integer(), nullable=False),
    sa.Column('last_dir', sa.Integer(), nullable=False),
    sa.Column('threshold_est', sa.Float(), nullable=True),
    sa.Column('state', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_staircases_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('learner_id', 'track_key', name=op.f('pk_staircases'))
    )
    op.create_table('training_sessions',
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('kind', sa.String(length=16), nullable=False),
    sa.Column('plan', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('state', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('status', sa.String(length=16), nullable=False),
    sa.Column('effort', sa.Integer(), nullable=True),
    sa.Column('fatigue_flag', sa.Boolean(), nullable=False),
    sa.Column('engine_version', sa.String(length=16), nullable=False),
    sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('last_activity_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('ended_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_training_sessions_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_training_sessions'))
    )
    with op.batch_alter_table('training_sessions', schema=None) as batch_op:
        # One active session per learner (partial unique index, SQLite and Postgres).
        batch_op.create_index('uq_training_sessions_active_learner', ['learner_id'], unique=True, sqlite_where=sa.text("status = 'active'"), postgresql_where=sa.text("status = 'active'"))
    op.create_index('ix_training_sessions_learner_started', 'training_sessions', ['learner_id', sa.text('started_at DESC')], unique=False)

    op.create_table('attempts',
    sa.Column('session_id', sa.Uuid(), nullable=True),
    sa.Column('learner_id', sa.Uuid(), nullable=False),
    sa.Column('item_id', sa.String(length=80), nullable=False),
    sa.Column('client_attempt_id', sa.String(length=64), nullable=False),
    sa.Column('task', sa.String(length=16), nullable=False),
    sa.Column('skill_key', sa.String(length=80), nullable=False),
    sa.Column('ladder_step', sa.String(length=16), nullable=False),
    sa.Column('condition', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('response', sa.String(length=32), nullable=True),
    sa.Column('correct', sa.Boolean(), nullable=True),
    sa.Column('score', sa.Float(), nullable=True),
    sa.Column('p_expected', sa.Float(), nullable=True),
    sa.Column('weight', sa.Float(), nullable=False),
    sa.Column('rt_ms', sa.Integer(), nullable=True),
    sa.Column('replays', sa.Integer(), nullable=False),
    sa.Column('result', sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql'), nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    sa.ForeignKeyConstraint(['learner_id'], ['learner_profiles.id'], name=op.f('fk_attempts_learner_id_learner_profiles'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['session_id'], ['training_sessions.id'], name=op.f('fk_attempts_session_id_training_sessions'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_attempts')),
    sa.UniqueConstraint('learner_id', 'client_attempt_id', name=op.f('uq_attempts_learner_id_client_attempt_id'))
    )
    with op.batch_alter_table('attempts', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_attempts_learner_id_item_id_created_at'), ['learner_id', 'item_id', 'created_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_attempts_session_id'), ['session_id'], unique=False)



def downgrade() -> None:
    with op.batch_alter_table('attempts', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_attempts_session_id'))
        batch_op.drop_index(batch_op.f('ix_attempts_learner_id_item_id_created_at'))

    op.drop_table('attempts')
    with op.batch_alter_table('training_sessions', schema=None) as batch_op:
        batch_op.drop_index('uq_training_sessions_active_learner', sqlite_where=sa.text("status = 'active'"), postgresql_where=sa.text("status = 'active'"))

    op.drop_index('ix_training_sessions_learner_started', table_name='training_sessions')
    op.drop_table('training_sessions')
    op.drop_table('staircases')
    with op.batch_alter_table('srs_cards', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_srs_cards_learner_id_due_at'))

    op.drop_table('srs_cards')
    with op.batch_alter_table('sound_checks', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_sound_checks_learner_id_created_at'))

    op.drop_table('sound_checks')
    op.drop_table('skill_estimates')
    op.drop_table('hearing_profiles')
    with op.batch_alter_table('consents', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_consents_user_id_learner_id_kind_created_at'))

    op.drop_table('consents')
    op.drop_table('confusions')
    with op.batch_alter_table('learner_profiles', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_learner_profiles_owner_user_id'))

    op.drop_table('learner_profiles')
    op.drop_table('item_phonemes')
    op.drop_table('entitlement_would_block')
    with op.batch_alter_table('entitlement_grants', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_entitlement_grants_user_id_status'))

    op.drop_table('entitlement_grants')
    with op.batch_alter_table('auth_sessions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_auth_sessions_user_id'))

    op.drop_table('auth_sessions')
    op.drop_table('users')
    op.drop_table('phonemes')
    op.drop_table('login_attempts')
    op.drop_table('key_ring')
    with op.batch_alter_table('jobs', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_jobs_status_run_after'))

    op.drop_table('jobs')
    with op.batch_alter_table('items', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_items_unit_id'))

    op.drop_table('items')
    op.drop_table('item_ratings')
    op.drop_table('feature_flags')
    with op.batch_alter_table('audit_log', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_audit_log_ts'))
        batch_op.drop_index(batch_op.f('ix_audit_log_actor_id_ts'))

    op.drop_table('audit_log')
