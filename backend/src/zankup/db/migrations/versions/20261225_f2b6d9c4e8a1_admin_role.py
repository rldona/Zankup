"""The admin role (OS-802): `users.is_admin`, given to the instance's owner (its first account).

Revision ID: f2b6d9c4e8a1
Revises: a1f4c8e2b7d5
Create Date: 2026-12-25 00:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f2b6d9c4e8a1"
down_revision: str | None = "a1f4c8e2b7d5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_admin",
            sa.Boolean(),
            server_default="false",
            nullable=False,
            comment="The instance's owner: its settings and service keys are theirs",
        ),
    )
    op.execute("UPDATE users SET is_admin = true WHERE id = (SELECT min(id) FROM users)")
    op.create_index(
        "uq_users_one_admin", "users", ["is_admin"], unique=True, postgresql_where=sa.text("is_admin")
    )


def downgrade() -> None:
    op.drop_index("uq_users_one_admin", table_name="users", postgresql_where=sa.text("is_admin"))
    op.drop_column("users", "is_admin")
