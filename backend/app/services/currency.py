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
    """Today's rates (as a dict, for balances and forecasts) plus the dated history.

    ``approximate`` holds the start dates of entries that nobody entered for that date: the single
    rate carried over from the old format and the starting values of a new account.
    """

    def __init__(
        self,
        current: dict[str, Decimal],
        history: dict[str, list[tuple[date, Decimal]]] | None = None,
        approximate: dict[str, set[date]] | None = None,
    ):
        super().__init__(current)
        self.history = {c: sorted(entries) for c, entries in (history or {}).items()}
        self.approximate = approximate or {}

    def _entry(self, currency: str, day: date) -> tuple[date, Decimal] | None:
        entries = self.history.get(currency)
        if not entries:
            return None
        # Before the first entry: the earliest known.
        return entries[max(bisect_right([d for d, _ in entries], day) - 1, 0)]

    def on(self, day: date) -> dict[str, Decimal]:
        """The rates valid on ``day``. A currency without history keeps today's rate."""
        result = dict(self)
        for currency in self.history:
            entry = self._entry(currency, day)
            assert entry is not None  # history never holds an empty list
            result[currency] = entry[1]
        return result

    def is_approximate(self, from_currency: str, to_currency: str, day: date) -> bool:
        """True when a conversion on ``day`` rests on a rate that is not known for that day."""
        if from_currency == to_currency:
            return False
        for currency in {from_currency, to_currency} - {"UZS"}:
            entry = self._entry(currency, day)
            if entry is None or entry[0] > day or entry[0] in self.approximate.get(currency, set()):
                return True
        return False


def load_rates(db: Session, user: User, today: date | None = None) -> Rates:
    current: dict[str, Decimal] = {"UZS": Decimal("1"), **DEFAULT_RATES_TO_UZS}
    for row in db.scalars(select(ExchangeRate).where(ExchangeRate.user_id == user.id)):
        current[row.currency] = Decimal(row.rate_to_uzs)
    history: dict[str, list[tuple[date, Decimal]]] = {}
    approximate: dict[str, set[date]] = {}
    for entry in db.scalars(select(RateHistory).where(RateHistory.user_id == user.id)):
        history.setdefault(entry.currency, []).append((entry.valid_from, Decimal(entry.rate_to_uzs)))
        if entry.source != "manual":
            approximate.setdefault(entry.currency, set()).add(entry.valid_from)
    rates = Rates(current, history, approximate)
    # A rate entered in advance starts on its day: the history decides, not the row saved back then.
    rates.update(rates.on(today or date.today()))
    return rates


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
            db.add(
                RateHistory(user_id=user.id, currency=currency, rate_to_uzs=rate, valid_from=EPOCH, source="default")
            )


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
            db.add(
                RateHistory(user_id=user.id, currency=currency, rate_to_uzs=before, valid_from=EPOCH, source="migrated")
            )
    same_day = next((h for h in history if h.valid_from == valid_from), None)
    if same_day:
        same_day.rate_to_uzs = rate
        same_day.source = "manual"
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
