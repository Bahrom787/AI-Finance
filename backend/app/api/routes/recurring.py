"""Recurring operations, subscriptions and the payment calendar."""

import uuid
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession, get_owned
from app.api.routes.transactions import validate_refs
from app.models import RecurringRule, Transaction, User
from app.schemas import (
    CalendarItem,
    MonthQuery,
    PostOccurrenceIn,
    ProcessResult,
    RecurringIn,
    RecurringOut,
    RecurringUpdate,
)
from app.services.currency import Rates, convert, load_rates
from app.services.periods import month_bounds, parse_month
from app.services.recurring import build_transaction, monthly_cost, next_date, occurrences_between, process_due

router = APIRouter(tags=["recurring"])


def rule_out(rule: RecurringRule, user: User, rates: Rates) -> RecurringOut:
    fields = {
        name: getattr(rule, name)
        for name in RecurringOut.model_fields
        if name not in {"currency", "next_date", "monthly_cost_base"}
    }
    return RecurringOut(
        **fields,
        currency=rule.wallet.currency,
        next_date=next_date(rule),
        monthly_cost_base=monthly_cost(rule, user.base_currency, rates),
    )


def _rules(db: DbSession, user: User) -> list[RecurringRule]:
    return list(
        db.scalars(
            select(RecurringRule).where(RecurringRule.user_id == user.id).order_by(RecurringRule.created_at)
        ).unique()
    )


@router.get("/recurring", response_model=list[RecurringOut])
def list_recurring(user: CurrentUser, db: DbSession, subscriptions_only: bool = False) -> list[RecurringOut]:
    rates = load_rates(db, user)
    return [rule_out(r, user, rates) for r in _rules(db, user) if r.is_subscription or not subscriptions_only]


@router.post("/recurring", response_model=RecurringOut, status_code=status.HTTP_201_CREATED)
def create_recurring(data: RecurringIn, user: CurrentUser, db: DbSession) -> RecurringOut:
    validate_refs(db, user, data.wallet_id, data.category_id, data.kind)
    if (db.scalar(select(func.count()).select_from(RecurringRule).where(RecurringRule.user_id == user.id)) or 0) >= 200:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Достигнут лимит регулярных операций (200)")
    rule = RecurringRule(user_id=user.id, **data.model_dump())
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule_out(rule, user, load_rates(db, user))


@router.patch("/recurring/{rule_id}", response_model=RecurringOut)
def update_recurring(rule_id: uuid.UUID, data: RecurringUpdate, user: CurrentUser, db: DbSession) -> RecurringOut:
    rule = get_owned(db, RecurringRule, rule_id, user)
    changes = data.model_dump(exclude_none=True)
    if "category_id" in changes:
        validate_refs(db, user, rule.wallet_id, changes["category_id"], rule.kind)
    if "end_date" in changes and changes["end_date"] < rule.start_date:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Дата окончания раньше даты начала")
    if changes.get("active") is True and not rule.active:
        # A paused rule did not happen: skip occurrences before today instead of backfilling the pause.
        since = rule.last_posted_date + timedelta(days=1) if rule.last_posted_date else rule.start_date
        missed = list(occurrences_between(rule, since, date.today() - timedelta(days=1)))
        if missed:
            rule.last_posted_date = missed[-1]
    for field, value in changes.items():
        setattr(rule, field, value)
    db.commit()
    db.refresh(rule)
    return rule_out(rule, user, load_rates(db, user))


@router.delete("/recurring/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_recurring(rule_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    """Already created transactions are kept (FK ON DELETE SET NULL)."""
    db.delete(get_owned(db, RecurringRule, rule_id, user))
    db.commit()


@router.post("/recurring/process", response_model=ProcessResult)
def process(user: CurrentUser, db: DbSession) -> ProcessResult:
    """Post all due auto-operations up to today. Safe to call repeatedly."""
    return ProcessResult(created=process_due(db, user))


@router.post("/recurring/{rule_id}/post", status_code=status.HTTP_201_CREATED)
def post_occurrence(rule_id: uuid.UUID, data: PostOccurrenceIn, user: CurrentUser, db: DbSession) -> dict[str, str]:
    """Mark a (manual) occurrence as paid: creates the transaction for that date."""
    rule = db.scalar(
        select(RecurringRule)
        .where(RecurringRule.id == rule_id, RecurringRule.user_id == user.id)
        .with_for_update(of=RecurringRule)
    )
    if rule is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Объект не найден")
    if data.date not in set(occurrences_between(rule, data.date, data.date)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "На эту дату платёж по правилу не запланирован")
    if rule.last_posted_date and data.date <= rule.last_posted_date:
        raise HTTPException(status.HTTP_409_CONFLICT, "Этот платёж уже проведён")
    if data.date != next_date(rule):
        raise HTTPException(status.HTTP_409_CONFLICT, "Сначала проведите более ранний платёж по этому правилу")
    if data.date > date.today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Нельзя провести будущий платёж")
    txn: Transaction = build_transaction(rule, data.date)
    db.add(txn)
    rule.last_posted_date = data.date
    db.commit()
    return {"transaction_id": str(txn.id)}


@router.get("/calendar", response_model=list[CalendarItem])
def calendar(user: CurrentUser, db: DbSession, month: MonthQuery) -> list[CalendarItem]:
    first, last = month_bounds(parse_month(month))
    today = date.today()
    rates = load_rates(db, user)
    items: list[CalendarItem] = []
    for rule in _rules(db, user):
        if not rule.active:
            continue
        for day in occurrences_between(rule, first, last):
            posted = rule.last_posted_date is not None and day <= rule.last_posted_date
            items.append(
                CalendarItem(
                    date=day,
                    rule_id=rule.id,
                    name=rule.name,
                    kind=rule.kind,  # type: ignore[arg-type]
                    amount=rule.amount,
                    currency=rule.wallet.currency,  # type: ignore[arg-type]
                    amount_base=convert(rule.amount, rule.wallet.currency, user.base_currency, rates),
                    is_subscription=rule.is_subscription,
                    status="posted" if posted else ("overdue" if day < today else "upcoming"),
                )
            )
    return sorted(items, key=lambda i: (i.date, i.name))
