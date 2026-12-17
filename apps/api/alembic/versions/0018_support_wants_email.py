"""Support: the email address becomes optional (answers are read in the app); wants_email, mailed_at, status 'closed'.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-15 12:00:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("support_tickets", schema=None) as batch_op:
        batch_op.alter_column("email_bidx", existing_type=sa.String(length=64), nullable=True)
        batch_op.alter_column("email_enc", existing_type=sa.Text(), nullable=True)
        batch_op.add_column(sa.Column("wants_email", sa.Boolean(), server_default=sa.false(), nullable=False))
        batch_op.add_column(sa.Column("mailed_at", sa.DateTime(timezone=True), nullable=True))
    # 지금까지의 문의는 모두 메일 주소를 적어 보낸 것이라 '메일로도 답 받기'를 원한 것으로 본다.
    op.execute("UPDATE support_tickets SET wants_email = true WHERE email_enc IS NOT NULL")


def downgrade() -> None:
    # 주소가 없는 문의는 되돌릴 칸이 없어 빈 글로 채운다(주소 없음).
    op.execute("UPDATE support_tickets SET email_enc = '' WHERE email_enc IS NULL")
    op.execute("UPDATE support_tickets SET email_bidx = '' WHERE email_bidx IS NULL")
    with op.batch_alter_table("support_tickets", schema=None) as batch_op:
        batch_op.drop_column("mailed_at")
        batch_op.drop_column("wants_email")
        batch_op.alter_column("email_enc", existing_type=sa.Text(), nullable=False)
        batch_op.alter_column("email_bidx", existing_type=sa.String(length=64), nullable=False)
