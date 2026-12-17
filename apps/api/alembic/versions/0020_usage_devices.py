"""Trial device ownership proof for usage records (RED 2026-12-15, U1): ``usage_devices`` keeps the SHA-256 of a random
key the app stores locally, so 'delete my usage records' for a trial device must present the matching key.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-15 04:20:00
"""
from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0020"
down_revision: str | None = "0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "usage_devices",
        sa.Column("device_id", sa.String(length=40), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("first_seen", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("device_id", name=op.f("pk_usage_devices")),
    )


def downgrade() -> None:
    op.drop_table("usage_devices")
