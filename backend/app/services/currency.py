"""Currency conversion based on the user's manually entered rates (UZS is the pivot)."""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ExchangeRate, User

CENT = Decimal("0.01")

# Reasonable starting values so a new account works out of the box.
# They are explicitly editable in Settings → Exchange rates and are NOT live market data.
DEFAULT_RATES_TO_UZS: dict[str, Decimal] = {
    "USD": Decimal("12800"),
    "EUR": Decimal("13900"),
    "RUB": Decimal("140"),
}

Rates = dict[str, Decimal]


def load_rates(db: Session, user: User) -> Rates:
    rates: Rates = {"UZS": Decimal("1"), **DEFAULT_RATES_TO_UZS}
    for row in db.scalars(select(ExchangeRate).where(ExchangeRate.user_id == user.id)):
        rates[row.currency] = Decimal(row.rate_to_uzs)
    return rates


def convert(amount: Decimal, from_currency: str, to_currency: str, rates: Rates) -> Decimal:
    if from_currency == to_currency:
        return Decimal(amount).quantize(CENT, rounding=ROUND_HALF_UP)
    in_uzs = Decimal(amount) * rates[from_currency]
    return (in_uzs / rates[to_currency]).quantize(CENT, rounding=ROUND_HALF_UP)


def ensure_default_rates(db: Session, user: User) -> None:
    existing = set(db.scalars(select(ExchangeRate.currency).where(ExchangeRate.user_id == user.id)))
    for currency, rate in DEFAULT_RATES_TO_UZS.items():
        if currency not in existing:
            db.add(ExchangeRate(user_id=user.id, currency=currency, rate_to_uzs=rate))
