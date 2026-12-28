"""SQLAlchemy ORM models.

Every user-owned table carries ``user_id`` with ON DELETE CASCADE, and every query in the
API layer filters by it (see ``app.api.deps.get_owned``).
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from datetime import date as Day
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

CURRENCIES = ("UZS", "USD", "EUR", "RUB")
_CURRENCY_CHECK = "currency IN ('UZS','USD','EUR','RUB')"

Money = Numeric(18, 2)


def _now() -> datetime:
    return datetime.now(UTC)


def _uuid() -> uuid.UUID:
    return uuid.uuid4()


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)


class User(TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("base_currency IN ('UZS','USD','EUR','RUB')", name="ck_users_base_currency"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    base_currency: Mapped[str] = mapped_column(String(3), default="UZS", nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Incremented on logout-everywhere / password change to invalidate issued sessions.
    token_version: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class Wallet(TimestampMixin, Base):
    __tablename__ = "wallets"
    __table_args__ = (
        CheckConstraint(_CURRENCY_CHECK, name="ck_wallets_currency"),
        CheckConstraint("type IN ('cash','card','bank','savings')", name="ck_wallets_type"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    type: Mapped[str] = mapped_column(String(10), default="card", nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    initial_balance: Mapped[Decimal] = mapped_column(Money, default=Decimal("0"), nullable=False)
    color: Mapped[str] = mapped_column(String(7), default="#6366f1", nullable=False)
    archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class Category(TimestampMixin, Base):
    __tablename__ = "categories"
    __table_args__ = (
        CheckConstraint("kind IN ('income','expense')", name="ck_categories_kind"),
        UniqueConstraint("user_id", "kind", "name", name="uq_categories_user_kind_name"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(50), nullable=False)
    kind: Mapped[str] = mapped_column(String(7), nullable=False)
    icon: Mapped[str] = mapped_column(String(40), default="circle", nullable=False)
    color: Mapped[str] = mapped_column(String(7), default="#64748b", nullable=False)


class Transaction(TimestampMixin, Base):
    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("kind IN ('income','expense')", name="ck_transactions_kind"),
        CheckConstraint("amount > 0", name="ck_transactions_amount_positive"),
        CheckConstraint("source IN ('manual','csv','recurring','demo')", name="ck_transactions_source"),
        Index("ix_transactions_user_date", "user_id", "date"),
        # Prevents importing the same bank-statement row twice.
        Index(
            "uq_transactions_user_import_hash",
            "user_id",
            "import_hash",
            unique=True,
            postgresql_where="import_hash IS NOT NULL",
            sqlite_where="import_hash IS NOT NULL",
        ),
        # A recurring rule can post at most one transaction per occurrence date (guards against races).
        Index(
            "uq_transactions_recurring_date",
            "recurring_id",
            "date",
            unique=True,
            postgresql_where="recurring_id IS NOT NULL",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    wallet_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("wallets.id", ondelete="CASCADE"), index=True)
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True, nullable=True
    )
    recurring_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("recurring_rules.id", ondelete="SET NULL"), nullable=True
    )
    kind: Mapped[str] = mapped_column(String(7), nullable=False)
    # Always positive; direction is given by ``kind``. Currency equals the wallet's currency.
    amount: Mapped[Decimal] = mapped_column(Money, nullable=False)
    date: Mapped[Day] = mapped_column(Date, nullable=False)
    description: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    source: Mapped[str] = mapped_column(String(10), default="manual", nullable=False)
    import_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    ai_categorized: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Both legs of a transfer between the user's own wallets share this id. Transfer legs move
    # money between wallets: they change balances but are neither income nor expense in analytics.
    transfer_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True, index=True)

    wallet: Mapped[Wallet] = relationship(lazy="joined")
    category: Mapped[Category | None] = relationship(lazy="joined")


class RateHistory(Base):
    """A manual rate valid from ``valid_from`` until the next entry for the same currency.

    A transaction is converted with the rates valid on its date, so editing a rate today never
    changes the totals of past months. ``exchange_rates`` keeps the rate valid today.
    """

    __tablename__ = "rate_history"
    __table_args__ = (
        CheckConstraint("currency IN ('USD','EUR','RUB')", name="ck_rate_history_currency"),
        CheckConstraint("rate_to_uzs > 0", name="ck_rate_history_positive"),
        CheckConstraint("source IN ('manual','migrated','default')", name="ck_rate_history_source"),
        UniqueConstraint("user_id", "currency", "valid_from", name="uq_rate_history_user_currency_day"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    rate_to_uzs: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    valid_from: Mapped[Day] = mapped_column(Date, nullable=False)
    # manual: entered by the user for this date. migrated: the only rate the old format kept, not known
    # to be right for the past. default: the starting value of a new account. The last two are approximate.
    source: Mapped[str] = mapped_column(String(10), default="manual", server_default="manual", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)


class ExchangeRate(Base):
    """Manual exchange rate: how many UZS one unit of ``currency`` is worth.

    UZS is the fixed pivot, so changing the display (base) currency never requires
    re-entering rates. UZS itself is implicitly 1.
    """

    __tablename__ = "exchange_rates"
    __table_args__ = (
        CheckConstraint("currency IN ('USD','EUR','RUB')", name="ck_rates_currency"),
        CheckConstraint("rate_to_uzs > 0", name="ck_rates_positive"),
        UniqueConstraint("user_id", "currency", name="uq_rates_user_currency"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    rate_to_uzs: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


class Budget(TimestampMixin, Base):
    """Monthly limit in the user's base currency. ``category_id`` NULL = overall monthly limit."""

    __tablename__ = "budgets"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_budgets_amount_positive"),
        UniqueConstraint("user_id", "month", "category_id", name="uq_budgets_user_month_category"),
        # Postgres treats NULLs as distinct, so enforce a single overall budget per month separately.
        Index(
            "uq_budgets_user_month_overall",
            "user_id",
            "month",
            unique=True,
            postgresql_where="category_id IS NULL",
            sqlite_where="category_id IS NULL",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    month: Mapped[Day] = mapped_column(Date, nullable=False)  # first day of month
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="CASCADE"), nullable=True
    )
    amount: Mapped[Decimal] = mapped_column(Money, nullable=False)


class Goal(TimestampMixin, Base):
    __tablename__ = "goals"
    __table_args__ = (
        CheckConstraint(_CURRENCY_CHECK, name="ck_goals_currency"),
        CheckConstraint("target_amount > 0", name="ck_goals_target_positive"),
        CheckConstraint("saved_amount >= 0", name="ck_goals_saved_non_negative"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    target_amount: Mapped[Decimal] = mapped_column(Money, nullable=False)
    saved_amount: Mapped[Decimal] = mapped_column(Money, default=Decimal("0"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    deadline: Mapped[Day | None] = mapped_column(Date, nullable=True)
    icon: Mapped[str] = mapped_column(String(40), default="target", nullable=False)
    color: Mapped[str] = mapped_column(String(7), default="#10b981", nullable=False)


class RecurringRule(TimestampMixin, Base):
    """A repeating operation. Subscriptions are recurring expenses with ``is_subscription``."""

    __tablename__ = "recurring_rules"
    __table_args__ = (
        CheckConstraint("kind IN ('income','expense')", name="ck_recurring_kind"),
        CheckConstraint("frequency IN ('daily','weekly','monthly','yearly')", name="ck_recurring_frequency"),
        CheckConstraint("interval_count BETWEEN 1 AND 12", name="ck_recurring_interval"),
        CheckConstraint("amount > 0", name="ck_recurring_amount_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    wallet_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("wallets.id", ondelete="CASCADE"))
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    kind: Mapped[str] = mapped_column(String(7), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Money, nullable=False)
    frequency: Mapped[str] = mapped_column(String(8), nullable=False)
    interval_count: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    start_date: Mapped[Day] = mapped_column(Date, nullable=False)
    end_date: Mapped[Day | None] = mapped_column(Date, nullable=True)
    # Last occurrence date that has been turned into a transaction (or marked as paid).
    last_posted_date: Mapped[Day | None] = mapped_column(Date, nullable=True)
    auto_post: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_subscription: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    wallet: Mapped[Wallet] = relationship(lazy="joined")
    category: Mapped[Category | None] = relationship(lazy="joined")


class AIReport(TimestampMixin, Base):
    """Stored AI-generated texts (monthly reports, analyses) so users can revisit them."""

    __tablename__ = "ai_reports"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('monthly_report','spending_analysis','anomalies','explain','budget_plan')",
            name="ck_ai_reports_kind",
        ),
        Index("ix_ai_reports_user_created", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(20), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    period: Mapped[str | None] = mapped_column(String(7), nullable=True)  # YYYY-MM
    content: Mapped[str] = mapped_column(Text, nullable=False)
    model: Mapped[str] = mapped_column(String(120), nullable=False)


__all__ = [
    "CURRENCIES",
    "AIReport",
    "Base",
    "Budget",
    "Category",
    "ExchangeRate",
    "Goal",
    "RecurringRule",
    "Transaction",
    "User",
    "Wallet",
]
