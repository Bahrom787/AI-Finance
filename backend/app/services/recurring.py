"""Recurring operations: occurrence maths, posting due operations, monthly cost."""

from __future__ import annotations

from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import RecurringRule, Transaction, User
from app.services.currency import Rates, convert
from app.services.periods import add_months

# Safety cap: never create more than this many transactions for one rule in one run.
MAX_CATCH_UP = 400


def occurrence(rule: RecurringRule, n: int) -> date:
    """The n-th (0-based) occurrence, always computed from ``start_date`` to avoid day drift."""
    step = n * rule.interval_count
    if rule.frequency == "daily":
        return rule.start_date + timedelta(days=step)
    if rule.frequency == "weekly":
        return rule.start_date + timedelta(weeks=step)
    if rule.frequency == "monthly":
        return add_months(rule.start_date, step, anchor_day=rule.start_date.day)
    return add_months(rule.start_date, 12 * step, anchor_day=rule.start_date.day)


def occurrences_between(rule: RecurringRule, start: date, end: date) -> Iterator[date]:
    """Occurrences within [start, end] (inclusive), respecting ``end_date``."""
    n = 0
    while n < 100_000:
        current = occurrence(rule, n)
        if current > end or (rule.end_date and current > rule.end_date):
            return
        if current >= start:
            yield current
        n += 1


def next_date(rule: RecurringRule, today: date | None = None) -> date | None:
    """Next occurrence that has not been posted yet (may be in the past if overdue)."""
    if not rule.active:
        return None
    after = rule.last_posted_date + timedelta(days=1) if rule.last_posted_date else rule.start_date
    horizon = max(after, today or date.today()) + timedelta(days=800)
    return next(occurrences_between(rule, after, horizon), None)


def build_transaction(rule: RecurringRule, on: date) -> Transaction:
    return Transaction(
        user_id=rule.user_id,
        wallet_id=rule.wallet_id,
        category_id=rule.category_id,
        recurring_id=rule.id,
        kind=rule.kind,
        amount=rule.amount,
        date=on,
        description=rule.name,
        source="recurring",
    )


def process_due(db: Session, user: User, today: date | None = None) -> int:
    """Create transactions for every due, auto-posted occurrence. Idempotent.

    Rows are locked (SELECT ... FOR UPDATE) so concurrent calls cannot double-post.
    """
    today = today or date.today()
    rules = db.scalars(
        select(RecurringRule)
        .where(
            RecurringRule.user_id == user.id,
            RecurringRule.active.is_(True),
            RecurringRule.auto_post.is_(True),
            RecurringRule.start_date <= today,
        )
        .with_for_update(of=RecurringRule)
    ).unique()
    created = 0
    for rule in rules:
        after = rule.last_posted_date + timedelta(days=1) if rule.last_posted_date else rule.start_date
        due = list(occurrences_between(rule, after, today))[:MAX_CATCH_UP]
        for on in due:
            db.add(build_transaction(rule, on))
            created += 1
        if due:
            rule.last_posted_date = due[-1]
    db.commit()
    return created


_PER_MONTH = {
    "daily": Decimal("30.4375"),
    "weekly": Decimal("4.348125"),
    "monthly": Decimal("1"),
    "yearly": Decimal(1) / 12,
}


def monthly_cost(rule: RecurringRule, base_currency: str, rates: Rates) -> Decimal:
    per_month = rule.amount * _PER_MONTH[rule.frequency] / rule.interval_count
    return convert(per_month, rule.wallet.currency, base_currency, rates)
