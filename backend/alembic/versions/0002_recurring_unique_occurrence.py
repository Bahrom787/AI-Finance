"""one transaction per recurring occurrence

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-15
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "uq_transactions_recurring_date",
        "transactions",
        ["recurring_id", "date"],
        unique=True,
        postgresql_where="recurring_id IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_index("uq_transactions_recurring_date", table_name="transactions")
