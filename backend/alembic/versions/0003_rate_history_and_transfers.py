"""rates valid from a date; transfers between own wallets

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-28

Adds a table and a column, and changes no existing row, so every past total stays exactly what
it was; only later rate edits are dated.

The old format kept one current rate and no history, so what a currency was really worth on a
past date is unknown. The current rate is copied to 1900-01-01 marked ``migrated``: totals built
on it are shown as approximate. A rate that the user entered (it differs from the starting value)
is also recorded as ``manual`` from the day it was last saved: from then on it is a known rate.

A database that already has users needs a checked backup first (docs/MIGRATION_0003.md). The
migration refuses to run on it until MIGRATION_CONFIRMED=0003 is set, because AUTO_MIGRATE and the
Docker image start migrations on their own.
"""

import os
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _require_backup() -> None:
    if context.is_offline_mode() or os.environ.get("MIGRATION_CONFIRMED", "").strip() == revision:
        return
    if op.get_bind().execute(sa.text("SELECT EXISTS (SELECT 1 FROM users)")).scalar():
        raise RuntimeError(
            "Migration 0003 was not applied: this database has data. Make a backup and check it "
            "(docs/MIGRATION_0003.md), then set MIGRATION_CONFIRMED=0003 and start again."
        )


def upgrade() -> None:
    _require_backup()
    op.create_table(
        "rate_history",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("rate_to_uzs", sa.Numeric(18, 6), nullable=False),
        sa.Column("valid_from", sa.Date(), nullable=False),
        sa.Column("source", sa.String(10), nullable=False, server_default="manual"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("currency IN ('USD','EUR','RUB')", name="ck_rate_history_currency"),
        sa.CheckConstraint("rate_to_uzs > 0", name="ck_rate_history_positive"),
        sa.CheckConstraint("source IN ('manual','migrated','default')", name="ck_rate_history_source"),
        sa.UniqueConstraint("user_id", "currency", "valid_from", name="uq_rate_history_user_currency_day"),
    )
    op.create_index("ix_rate_history_user_id", "rate_history", ["user_id"])
    op.execute(
        """
        INSERT INTO rate_history (id, user_id, currency, rate_to_uzs, valid_from, source, created_at)
        SELECT gen_random_uuid(), user_id, currency, rate_to_uzs, DATE '1900-01-01', 'migrated', now()
        FROM exchange_rates
        """
    )
    op.execute(
        """
        INSERT INTO rate_history (id, user_id, currency, rate_to_uzs, valid_from, source, created_at)
        SELECT gen_random_uuid(), user_id, currency, rate_to_uzs, (updated_at AT TIME ZONE 'UTC')::date, 'manual', now()
        FROM exchange_rates
        WHERE (currency, rate_to_uzs) NOT IN (('USD', 12800), ('EUR', 13900), ('RUB', 140))
        """
    )
    op.add_column("transactions", sa.Column("transfer_id", sa.Uuid(), nullable=True))
    op.create_index("ix_transactions_transfer_id", "transactions", ["transfer_id"])


def downgrade() -> None:
    op.drop_index("ix_transactions_transfer_id", table_name="transactions")
    op.drop_column("transactions", "transfer_id")
    op.drop_index("ix_rate_history_user_id", table_name="rate_history")
    op.drop_table("rate_history")
