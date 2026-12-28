"""Pydantic request/response schemas. All user input is validated here on the server."""

from __future__ import annotations

import uuid
from datetime import date as Day
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import Query
from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    PlainSerializer,
    StringConstraints,
    field_validator,
    model_validator,
)

Currency = Literal["UZS", "USD", "EUR", "RUB"]
Kind = Literal["income", "expense"]
WalletType = Literal["cash", "card", "bank", "savings"]
Frequency = Literal["daily", "weekly", "monthly", "yearly"]
HexColor = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
IconName = Annotated[str, StringConstraints(pattern=r"^[a-z0-9-]{1,40}$")]
MONTH_PATTERN = r"^20\d{2}-(0[1-9]|1[0-2])$"  # 2000-01 … 2099-12
MonthStr = Annotated[str, StringConstraints(pattern=MONTH_PATTERN)]
PositiveMoney = Annotated[Decimal, Field(gt=0, max_digits=16, decimal_places=2)]
Money = Annotated[Decimal, Field(max_digits=16, decimal_places=2)]
# Output money: exact Decimal internally, JSON number on the wire (frontend uses Intl formatting).
Amount = Annotated[Decimal, PlainSerializer(float, return_type=float, when_used="json")]


def _sane_day(value: Day | None) -> Day | None:
    if value is not None and not (2000 <= value.year <= 2100):
        raise ValueError("Дата вне допустимого диапазона (2000–2100)")
    return value


def _password_strength(value: str) -> str:
    if not any(c.isdigit() for c in value) or not any(c.isalpha() for c in value):
        raise ValueError("Пароль должен содержать буквы и цифры")
    return value


def NameStr(max_length: int) -> type[str]:
    return Annotated[str, StringConstraints(min_length=1, max_length=max_length, strip_whitespace=True)]  # type: ignore[return-value]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------- auth
class RegisterIn(BaseModel):
    email: EmailStr
    name: NameStr(80)  # type: ignore[valid-type]
    password: str = Field(min_length=8, max_length=128)
    base_currency: Currency = "UZS"

    _strong = field_validator("password")(_password_strength)

    @field_validator("email")
    @classmethod
    def _lower(cls, value: str) -> str:
        return value.lower()


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(ORM):
    id: uuid.UUID
    email: str
    name: str
    base_currency: Currency
    is_demo: bool
    created_at: datetime


class UserUpdate(BaseModel):
    name: NameStr(80) | None = None  # type: ignore[valid-type]
    base_currency: Currency | None = None


class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    _strong = field_validator("new_password")(_password_strength)


# ---------------------------------------------------------------- wallets
class WalletIn(BaseModel):
    name: NameStr(60)  # type: ignore[valid-type]
    type: WalletType = "card"
    currency: Currency
    initial_balance: Money = Decimal("0")
    color: HexColor = "#6366f1"


class WalletUpdate(BaseModel):
    name: NameStr(60) | None = None  # type: ignore[valid-type]
    type: WalletType | None = None
    initial_balance: Money | None = None
    color: HexColor | None = None
    archived: bool | None = None


class WalletOut(ORM):
    id: uuid.UUID
    name: str
    type: WalletType
    currency: Currency
    initial_balance: Amount
    color: str
    archived: bool
    balance: Amount = Decimal("0")
    balance_base: Amount = Decimal("0")
    transactions_count: int = 0


# ---------------------------------------------------------------- categories
class CategoryIn(BaseModel):
    name: NameStr(50)  # type: ignore[valid-type]
    kind: Kind
    icon: IconName = "circle"
    color: HexColor = "#64748b"


class CategoryUpdate(BaseModel):
    name: NameStr(50) | None = None  # type: ignore[valid-type]
    icon: IconName | None = None
    color: HexColor | None = None


class CategoryOut(ORM):
    id: uuid.UUID
    name: str
    kind: Kind
    icon: str
    color: str


# ---------------------------------------------------------------- transactions
class TransactionIn(BaseModel):
    wallet_id: uuid.UUID
    category_id: uuid.UUID | None = None
    kind: Kind
    amount: PositiveMoney
    date: Day
    description: Annotated[str, StringConstraints(max_length=200, strip_whitespace=True)] = ""
    note: Annotated[str, StringConstraints(max_length=1000)] = ""

    _sane = field_validator("date")(_sane_day)


class TransactionUpdate(BaseModel):
    wallet_id: uuid.UUID | None = None
    category_id: uuid.UUID | None = None
    kind: Kind | None = None
    amount: PositiveMoney | None = None
    date: Day | None = None
    description: Annotated[str, StringConstraints(max_length=200, strip_whitespace=True)] | None = None
    note: Annotated[str, StringConstraints(max_length=1000)] | None = None
    clear_category: bool = False

    _sane = field_validator("date")(_sane_day)


class TransactionOut(ORM):
    id: uuid.UUID
    wallet_id: uuid.UUID
    category_id: uuid.UUID | None
    recurring_id: uuid.UUID | None
    kind: Kind
    amount: Amount
    currency: Currency
    amount_base: Amount
    # amount_base uses a rate that is not known for this date (carried over or a starting value)
    rate_approximate: bool = False
    date: Day
    description: str
    note: str
    source: str
    ai_categorized: bool
    transfer_id: uuid.UUID | None = None
    created_at: datetime


class TransactionPage(BaseModel):
    items: list[TransactionOut]
    total: int
    page: int
    page_size: int


class BulkDeleteIn(BaseModel):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=500)


# ---------------------------------------------------------------- rates
class TransferIn(BaseModel):
    """Money moved between two of the user's own wallets. ``to_amount`` is what arrives (needed when
    the currencies differ and the bank's rate is known); without it the rates valid on ``date`` are used."""

    from_wallet_id: uuid.UUID
    to_wallet_id: uuid.UUID
    amount: PositiveMoney
    to_amount: PositiveMoney | None = None
    date: Day
    description: Annotated[str, StringConstraints(max_length=200, strip_whitespace=True)] = ""

    _sane = field_validator("date")(_sane_day)


class TransferOut(BaseModel):
    transfer_id: uuid.UUID
    outgoing: TransactionOut
    incoming: TransactionOut


class RateIn(BaseModel):
    currency: Literal["USD", "EUR", "RUB"]
    rate_to_uzs: Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=6)]
    # From which day the rate applies; today when omitted. Earlier transactions keep their rates.
    valid_from: Day | None = None

    _sane = field_validator("valid_from")(_sane_day)


class RateHistoryOut(ORM):
    currency: str
    rate_to_uzs: Amount
    valid_from: Day
    source: Literal["manual", "migrated", "default"]


class RateOut(ORM):
    currency: str
    rate_to_uzs: Amount
    updated_at: datetime | None = None
    approximate: bool = False


# ---------------------------------------------------------------- budgets
class BudgetIn(BaseModel):
    month: MonthStr
    category_id: uuid.UUID | None = None
    amount: PositiveMoney


class BudgetOut(BaseModel):
    id: uuid.UUID
    month: MonthStr
    category_id: uuid.UUID | None
    amount: Amount
    spent: Amount
    remaining: Amount
    percent: float
    projected: Amount
    status: Literal["ok", "warning", "over"]


class BudgetCopyIn(BaseModel):
    from_month: MonthStr
    to_month: MonthStr


# ---------------------------------------------------------------- goals
class GoalIn(BaseModel):
    name: NameStr(80)  # type: ignore[valid-type]
    target_amount: PositiveMoney
    saved_amount: Annotated[Decimal, Field(ge=0, max_digits=16, decimal_places=2)] = Decimal("0")
    currency: Currency
    deadline: Day | None = None
    icon: IconName = "target"
    color: HexColor = "#10b981"

    _sane = field_validator("deadline")(_sane_day)


class GoalUpdate(BaseModel):
    name: NameStr(80) | None = None  # type: ignore[valid-type]
    target_amount: PositiveMoney | None = None
    deadline: Day | None = None
    clear_deadline: bool = False
    icon: IconName | None = None
    color: HexColor | None = None


class GoalContributionIn(BaseModel):
    # Negative = withdrawal. Cannot be zero.
    amount: Annotated[Decimal, Field(max_digits=16, decimal_places=2)]

    @field_validator("amount")
    @classmethod
    def _non_zero(cls, value: Decimal) -> Decimal:
        if value == 0:
            raise ValueError("Сумма не может быть нулевой")
        return value


class GoalOut(ORM):
    id: uuid.UUID
    name: str
    target_amount: Amount
    saved_amount: Amount
    currency: Currency
    deadline: Day | None
    icon: str
    color: str
    percent: float = 0
    monthly_needed: Amount | None = None
    months_left: int | None = None


# ---------------------------------------------------------------- recurring
class RecurringIn(BaseModel):
    name: NameStr(80)  # type: ignore[valid-type]
    wallet_id: uuid.UUID
    category_id: uuid.UUID | None = None
    kind: Kind = "expense"
    amount: PositiveMoney
    frequency: Frequency = "monthly"
    interval_count: int = Field(default=1, ge=1, le=12)
    start_date: Day
    end_date: Day | None = None
    auto_post: bool = True
    is_subscription: bool = False

    _sane = field_validator("start_date", "end_date")(_sane_day)

    @model_validator(mode="after")
    def _dates(self) -> RecurringIn:
        if self.end_date and self.end_date < self.start_date:
            raise ValueError("Дата окончания раньше даты начала")
        return self


class RecurringUpdate(BaseModel):
    name: NameStr(80) | None = None  # type: ignore[valid-type]
    category_id: uuid.UUID | None = None
    amount: PositiveMoney | None = None
    end_date: Day | None = None
    auto_post: bool | None = None
    active: bool | None = None

    _sane = field_validator("end_date")(_sane_day)


class RecurringOut(ORM):
    id: uuid.UUID
    name: str
    wallet_id: uuid.UUID
    category_id: uuid.UUID | None
    kind: Kind
    amount: Amount
    currency: Currency
    frequency: Frequency
    interval_count: int
    start_date: Day
    end_date: Day | None
    last_posted_date: Day | None
    next_date: Day | None
    auto_post: bool
    is_subscription: bool
    active: bool
    monthly_cost_base: Amount


class ProcessResult(BaseModel):
    created: int


class PostOccurrenceIn(BaseModel):
    date: Day


class CalendarItem(BaseModel):
    date: Day
    rule_id: uuid.UUID
    name: str
    kind: Kind
    amount: Amount
    currency: Currency
    amount_base: Amount
    is_subscription: bool
    status: Literal["posted", "upcoming", "overdue"]


# ---------------------------------------------------------------- analytics
class WalletBalance(BaseModel):
    wallet_id: uuid.UUID
    name: str
    currency: Currency
    balance: Amount
    balance_base: Amount


class Summary(BaseModel):
    month: MonthStr
    base_currency: Currency
    income: Amount
    expense: Amount
    net: Amount
    savings_rate: float | None
    total_balance: Amount
    prev_income: Amount
    prev_expense: Amount
    transactions_count: int
    uncategorized_count: int
    approximate_count: int = 0  # transactions converted with a rate not known for their date


class CategoryTotal(BaseModel):
    category_id: uuid.UUID | None
    name: str
    color: str
    icon: str
    total: Amount
    share: float
    count: int


class MonthTotals(BaseModel):
    month: MonthStr
    income: Amount
    expense: Amount
    net: Amount
    approximate: bool = False


class DailyPoint(BaseModel):
    date: Day
    expense: Amount
    income: Amount
    cumulative_expense: Amount


class CompareRow(BaseModel):
    category_id: uuid.UUID | None
    name: str
    color: str
    a: Amount
    b: Amount
    diff: Amount
    diff_percent: float | None


class Comparison(BaseModel):
    month_a: MonthStr
    month_b: MonthStr
    total_a: Amount
    total_b: Amount
    rows: list[CompareRow]


class Anomaly(BaseModel):
    type: Literal["category_spike", "new_category", "budget_pace", "large_transaction", "income_drop"]
    severity: Literal["info", "warning", "critical"]
    title: str
    detail: str
    category_id: uuid.UUID | None = None
    description: str | None = None
    current: Amount | None = None
    baseline: Amount | None = None


# ---------------------------------------------------------------- import
class CsvMapping(BaseModel):
    date: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=100)
    amount: str | None = Field(default=None, max_length=100)
    debit: str | None = Field(default=None, max_length=100)
    credit: str | None = Field(default=None, max_length=100)
    invert_sign: bool = False

    @model_validator(mode="after")
    def _amount_columns(self) -> CsvMapping:
        if not self.amount and not (self.debit or self.credit):
            raise ValueError("Укажите колонку суммы или колонки расход/приход")
        return self


class CsvPreviewRow(BaseModel):
    line: int
    date: Day | None
    description: str
    amount: Amount | None
    kind: Kind | None
    error: str | None = None


class CsvPreview(BaseModel):
    headers: list[str]
    delimiter: str
    total_rows: int
    mapping: CsvMapping | None
    rows: list[CsvPreviewRow]


class CsvImportResult(BaseModel):
    imported: int
    duplicates: int
    errors: int
    auto_categorized: int
    transaction_ids: list[uuid.UUID]


# ---------------------------------------------------------------- ai
class AIStatus(BaseModel):
    enabled: bool
    model: str | None


class AICategorizeIn(BaseModel):
    transaction_ids: list[uuid.UUID] | None = Field(default=None, max_length=100)


class AICategorizeResult(BaseModel):
    processed: int
    applied: int
    skipped: int
    model: str


class AIPeriodIn(BaseModel):
    month: MonthStr


class AIExplainIn(BaseModel):
    metric: Literal["savings_rate", "net_cashflow", "budget_usage", "category_share", "month_change", "goal_progress"]
    month: MonthStr


class AIBudgetPlanIn(BaseModel):
    month: MonthStr
    monthly_income: PositiveMoney | None = None
    priorities: Annotated[str, StringConstraints(max_length=500, strip_whitespace=True)] = ""


class AIReportOut(ORM):
    id: uuid.UUID
    kind: str
    title: str
    period: str | None
    content: str
    model: str
    created_at: datetime


__all__ = [name for name in dir() if not name.startswith("_")]


# Query-parameter variant (FastAPI applies the pattern only when declared via Query).
MonthQuery = Annotated[str, Query(pattern=MONTH_PATTERN, examples=["2026-12"])]
