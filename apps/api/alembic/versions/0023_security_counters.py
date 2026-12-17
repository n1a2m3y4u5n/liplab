"""보안 카운터 표(작업 SECLOG, 2026-12-17): 막힌·이상 요청을 시간별로 모은 줄.

한 줄 = 한 시간(UTC 정각) × 종류(rate_limited·csrf·origin·big·probe·notfound, 시간 합계는 'all') × 경로 묶음.
ip_top 은 감사 기록과 같은 방식의 ip_hmac 상위 5개(원래 IP 는 저장하지 않는다). users 와 이어지지 않는 독립 표라
계정 삭제와 무관하다. 앱 계정은 ``ALTER DEFAULT PRIVILEGES``(db-least-privilege.ps1)로 새 표의 행 권한을 받는다 —
이 이전은 반드시 migrate 역할(liplab_owner, secrets 폴더의 migrate.env)로 돌아야 한다(앱 계정은 CREATE 권한이 없다).

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-17 10:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

JSONType = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "security_counters",
        sa.Column("hour_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("kind", sa.String(length=16), nullable=False),
        sa.Column("path_group", sa.String(length=80), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("ip_count", sa.Integer(), nullable=False),
        sa.Column("ip_top", JSONType, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_security_counters")),
    )
    with op.batch_alter_table("security_counters", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_security_counters_hour_start_kind"), ["hour_start", "kind"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("security_counters", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_security_counters_hour_start_kind"))
    op.drop_table("security_counters")
