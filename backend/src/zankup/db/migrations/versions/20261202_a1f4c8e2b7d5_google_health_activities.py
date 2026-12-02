"""Activities from Google Health (source `google_health`): a longer `source` and its check.

Revision ID: a1f4c8e2b7d5
Revises: e7a2c4f9b1d3
Create Date: 2026-12-02 00:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a1f4c8e2b7d5"
down_revision: str | None = "e7a2c4f9b1d3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME = "ck_activities_source"


def upgrade() -> None:
    op.drop_constraint(op.f(NAME), "activities", type_="check")
    op.alter_column("activities", "source", type_=sa.String(length=20), existing_type=sa.String(length=10))
    op.create_check_constraint(
        op.f(NAME), "activities", "source IN ('garmin', 'strava', 'file', 'google_health')"
    )


def downgrade() -> None:
    op.drop_constraint(op.f(NAME), "activities", type_="check")
    op.execute("UPDATE activities SET source = 'file' WHERE source = 'google_health'")
    op.alter_column("activities", "source", type_=sa.String(length=10), existing_type=sa.String(length=20))
    op.create_check_constraint(op.f(NAME), "activities", "source IN ('garmin', 'strava', 'file')")
