"""Each person's own Coach settings: model, monthly budget and the hour of Monday's report (OS-805).

Revision ID: a4c7e1d9b3f6
Revises: e6f1b3c8d5a2
Create Date: 2026-12-27 09:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a4c7e1d9b3f6"
down_revision: str | None = "e6f1b3c8d5a2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "settings",
        sa.Column(
            "coach",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
            comment="Their Coach's model, budget and hour (OS-805); missing keys use the defaults",
        ),
    )


def downgrade() -> None:
    op.drop_column("settings", "coach")
