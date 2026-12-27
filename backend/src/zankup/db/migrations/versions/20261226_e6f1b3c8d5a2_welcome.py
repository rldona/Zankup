"""The Welcome: the sports a person does and when they finished it (OS-808).

Revision ID: e6f1b3c8d5a2
Revises: d5e9a2b7c4f1
Create Date: 2026-12-26 21:30:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "e6f1b3c8d5a2"
down_revision: str | None = "d5e9a2b7c4f1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "sports",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
            comment="The sports they do, from the Welcome",
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "welcomed_at",
            sa.DateTime(timezone=True),
            nullable=True,
            comment="When they finished the Welcome (OS-808); null shows it",
        ),
    )
    # Whoever already has an account knows their way around: the Welcome is for new ones.
    op.execute("UPDATE users SET welcomed_at = now()")


def downgrade() -> None:
    op.drop_column("users", "welcomed_at")
    op.drop_column("users", "sports")
