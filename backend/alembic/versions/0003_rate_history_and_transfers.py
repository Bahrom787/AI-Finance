"""rates valid from a date; transfers between own wallets

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-28

Adds a table and a column, and changes no existing row. Each current rate is copied into the
history as valid since 1900-01-01, so every past total stays exactly what it was before this
migration; only later rate edits are dated. Back up first (docs/MIGRATION_0003.md).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "rate_history",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("rate_to_uzs", sa.Numeric(18, 6), nullable=False),
        sa.Column("valid_from", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("currency IN ('USD','EUR','RUB')", name="ck_rate_history_currency"),
        sa.CheckConstraint("rate_to_uzs > 0", name="ck_rate_history_positive"),
        sa.UniqueConstraint("user_id", "currency", "valid_from", name="uq_rate_history_user_currency_day"),
    )
    op.create_index("ix_rate_history_user_id", "rate_history", ["user_id"])
    op.execute(
        """
        INSERT INTO rate_history (id, user_id, currency, rate_to_uzs, valid_from, created_at)
        SELECT gen_random_uuid(), user_id, currency, rate_to_uzs, DATE '1900-01-01', now()
        FROM exchange_rates
        """
    )
    op.add_column("transactions", sa.Column("transfer_id", sa.Uuid(), nullable=True))
    op.create_index("ix_transactions_transfer_id", "transactions", ["transfer_id"])


def downgrade() -> None:
    op.drop_index("ix_transactions_transfer_id", table_name="transactions")
    op.drop_column("transactions", "transfer_id")
    op.drop_index("ix_rate_history_user_id", table_name="rate_history")
    op.drop_table("rate_history")
