"""Currency conversion based on the user's manually entered rates (UZS is the pivot).

Rates have a history: an entry is valid from its date until the next entry for that currency.
A transaction is converted with the rates valid on its date, so editing a rate never changes
past totals. Balances and forecasts ("how much is it worth now") use today's rates.
"""

from __future__ import annotations

from bisect import bisect_right
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ExchangeRate, RateHistory, User

CENT = Decimal("0.01")
EPOCH = date(1900, 1, 1)  # "valid since always": the rate a currency had before any dated edit

# Reasonable starting values so a new account works out of the box.
# They are explicitly editable in Settings → Exchange rates and are NOT live market data.
DEFAULT_RATES_TO_UZS: dict[str, Decimal] = {
    "USD": Decimal("12800"),
    "EUR": Decimal("13900"),
    "RUB": Decimal("140"),
}


class Rates(dict[str, Decimal]):
    """Today's rates (as a dict, for balances and forecasts) plus the dated history."""

    def __init__(self, current: dict[str, Decimal], history: dict[str, list[tuple[date, Decimal]]] | None = None):
        super().__init__(current)
        self.history = {c: sorted(entries) for c, entries in (history or {}).items()}

    def on(self, day: date) -> dict[str, Decimal]:
        """The rates valid on ``day``. A currency without history keeps today's rate."""
        result = dict(self)
        for currency, entries in self.history.items():
            index = bisect_right([d for d, _ in entries], day) - 1
            result[currency] = entries[max(index, 0)][1]  # before the first entry: the earliest known
        return result


def load_rates(db: Session, user: User) -> Rates:
    current: dict[str, Decimal] = {"UZS": Decimal("1"), **DEFAULT_RATES_TO_UZS}
    for row in db.scalars(select(ExchangeRate).where(ExchangeRate.user_id == user.id)):
        current[row.currency] = Decimal(row.rate_to_uzs)
    history: dict[str, list[tuple[date, Decimal]]] = {}
    for entry in db.scalars(select(RateHistory).where(RateHistory.user_id == user.id)):
        history.setdefault(entry.currency, []).append((entry.valid_from, Decimal(entry.rate_to_uzs)))
    return Rates(current, history)


def convert(amount: Decimal, from_currency: str, to_currency: str, rates: dict[str, Decimal]) -> Decimal:
    if from_currency == to_currency:
        return Decimal(amount).quantize(CENT, rounding=ROUND_HALF_UP)
    in_uzs = Decimal(amount) * rates[from_currency]
    return (in_uzs / rates[to_currency]).quantize(CENT, rounding=ROUND_HALF_UP)


def convert_on(amount: Decimal, from_currency: str, to_currency: str, rates: dict[str, Decimal], day: date) -> Decimal:
    """Converts with the rates valid on ``day`` (a transaction's date)."""
    on = rates.on(day) if isinstance(rates, Rates) else rates
    return convert(amount, from_currency, to_currency, on)


def ensure_default_rates(db: Session, user: User) -> None:
    existing = set(db.scalars(select(ExchangeRate.currency).where(ExchangeRate.user_id == user.id)))
    for currency, rate in DEFAULT_RATES_TO_UZS.items():
        if currency not in existing:
            db.add(ExchangeRate(user_id=user.id, currency=currency, rate_to_uzs=rate))
            db.add(RateHistory(user_id=user.id, currency=currency, rate_to_uzs=rate, valid_from=EPOCH))


def set_rate(db: Session, user: User, currency: str, rate: Decimal, valid_from: date, today: date) -> None:
    """Records a rate valid from ``valid_from``. Past transactions before that date keep their rates."""
    history = list(
        db.scalars(select(RateHistory).where(RateHistory.user_id == user.id, RateHistory.currency == currency))
    )
    current = db.scalar(select(ExchangeRate).where(ExchangeRate.user_id == user.id, ExchangeRate.currency == currency))
    if not history:
        # An account from before dated rates, or a currency never set: what it used until now stays valid until now.
        before = Decimal(current.rate_to_uzs) if current else DEFAULT_RATES_TO_UZS[currency]
        if valid_from > EPOCH:
            db.add(RateHistory(user_id=user.id, currency=currency, rate_to_uzs=before, valid_from=EPOCH))
    same_day = next((h for h in history if h.valid_from == valid_from), None)
    if same_day:
        same_day.rate_to_uzs = rate
    else:
        db.add(RateHistory(user_id=user.id, currency=currency, rate_to_uzs=rate, valid_from=valid_from))
    db.flush()
    valid_today = Rates(
        {},
        {
            currency: [
                (h.valid_from, Decimal(h.rate_to_uzs))
                for h in db.scalars(
                    select(RateHistory).where(RateHistory.user_id == user.id, RateHistory.currency == currency)
                )
            ]
        },
    ).on(today)[currency]
    if current is None:
        db.add(ExchangeRate(user_id=user.id, currency=currency, rate_to_uzs=valid_today))
    else:
        current.rate_to_uzs = valid_today
