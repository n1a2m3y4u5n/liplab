"""랭킹전 서버 순위(작업 RANK, 2026-12-15): 한 판 기록, 주마다 리그 단계, 순위표 별명.

모두 users 에 CASCADE 로 매인다(계정 삭제 때 같이 지워짐). 앱 계정은 ``ALTER DEFAULT PRIVILEGES``(db-least-privilege.ps1)로
새 표의 행 권한을 받는다.

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-15 12:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0022"
down_revision: str | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSONType = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "rank_rounds",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("game", sa.String(length=12), nullable=False),
        sa.Column("round_key", sa.String(length=40), nullable=False),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("kst_day", sa.String(length=10), nullable=False),
        sa.Column("score", sa.SmallInteger(), nullable=False),
        sa.Column("time_ms", sa.Integer(), nullable=False),
        sa.Column("items", JSONType, nullable=False),
        sa.Column("played_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_rank_rounds_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rank_rounds")),
        sa.UniqueConstraint("user_id", "round_key", name="uq_rank_rounds_user_round"),
    )
    with op.batch_alter_table("rank_rounds", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_rank_rounds_user_id"), ["user_id"], unique=False)
        batch_op.create_index("ix_rank_rounds_game_week", ["game", "week_start"], unique=False)
        batch_op.create_index("ix_rank_rounds_user_game_day", ["user_id", "game", "kst_day"], unique=False)
    op.create_table(
        "rank_tiers",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("game", sa.String(length=12), nullable=False),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("tier", sa.SmallInteger(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_rank_tiers_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "game", "week_start", name=op.f("pk_rank_tiers")),
    )
    with op.batch_alter_table("rank_tiers", schema=None) as batch_op:
        batch_op.create_index("ix_rank_tiers_game_week_tier", ["game", "week_start", "tier"], unique=False)
    op.create_table(
        "rank_profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("nick", sa.String(length=14), nullable=True),
        sa.Column("show", JSONType, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_rank_profiles_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_rank_profiles")),
    )


def downgrade() -> None:
    op.drop_table("rank_profiles")
    with op.batch_alter_table("rank_tiers", schema=None) as batch_op:
        batch_op.drop_index("ix_rank_tiers_game_week_tier")
    op.drop_table("rank_tiers")
    with op.batch_alter_table("rank_rounds", schema=None) as batch_op:
        batch_op.drop_index("ix_rank_rounds_user_game_day")
        batch_op.drop_index("ix_rank_rounds_game_week")
        batch_op.drop_index(batch_op.f("ix_rank_rounds_user_id"))
    op.drop_table("rank_rounds")
