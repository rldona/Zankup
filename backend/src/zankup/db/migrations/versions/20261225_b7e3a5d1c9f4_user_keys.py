"""Service keys of the people who are not the admin (OS-803). The admin's stay in instance_keys.

Revision ID: b7e3a5d1c9f4
Revises: f2b6d9c4e8a1
Create Date: 2026-12-25 18:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7e3a5d1c9f4"
down_revision: str | None = "f2b6d9c4e8a1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "user_keys",
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.String(length=20), nullable=False),
        sa.Column("secret", sa.LargeBinary(), nullable=False),
        sa.Column(
            "last4", sa.String(length=4), nullable=False, comment="The key's last characters, to recognise it"
        ),
        sa.Column("expires_on", sa.Date(), nullable=True, comment="When the key stops working, if known"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("name IN ('garmin', 'anthropic', 'resend')", name=op.f("ck_user_keys_name")),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_user_keys_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "name", name=op.f("pk_user_keys")),
    )


def downgrade() -> None:
    op.drop_table("user_keys")
