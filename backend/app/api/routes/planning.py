"""Exchange rates, monthly budgets and financial goals."""

import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession, get_owned
from app.models import Budget, Category, ExchangeRate, Goal, RateHistory
from app.schemas import (
    BudgetCopyIn,
    BudgetIn,
    BudgetOut,
    GoalContributionIn,
    GoalIn,
    GoalOut,
    GoalUpdate,
    MonthQuery,
    RateHistoryOut,
    RateIn,
    RateOut,
)
from app.services import currency
from app.services.analytics import budget_status
from app.services.currency import load_rates
from app.services.periods import parse_month

router = APIRouter(tags=["planning"])


# ------------------------------------------------------------------ rates
@router.get("/rates", response_model=list[RateOut])
def list_rates(user: CurrentUser, db: DbSession) -> list[RateOut]:
    stored = {r.currency: r for r in db.scalars(select(ExchangeRate).where(ExchangeRate.user_id == user.id))}
    rates = load_rates(db, user)
    return [
        RateOut(
            currency=c,
            rate_to_uzs=rates[c],
            updated_at=stored[c].updated_at if c in stored else None,
            approximate=rates.is_approximate(c, "UZS", date.today()),
        )
        for c in ("USD", "EUR", "RUB")
    ]


@router.put("/rates", response_model=RateOut)
def set_rate(data: RateIn, user: CurrentUser, db: DbSession) -> ExchangeRate:
    """Sets a rate from ``valid_from`` (today by default). Transactions before that date keep the
    rates they had, so past months do not change."""
    today = date.today()
    currency.set_rate(db, user, data.currency, data.rate_to_uzs, data.valid_from or today, today)
    db.commit()
    rate = db.scalar(
        select(ExchangeRate).where(ExchangeRate.user_id == user.id, ExchangeRate.currency == data.currency)
    )
    assert rate is not None
    db.refresh(rate)
    return rate


@router.get("/rates/history", response_model=list[RateHistoryOut])
def rate_history(user: CurrentUser, db: DbSession) -> list[RateHistory]:
    return list(
        db.scalars(
            select(RateHistory)
            .where(RateHistory.user_id == user.id)
            .order_by(RateHistory.currency, RateHistory.valid_from.desc())
        )
    )


# ------------------------------------------------------------------ budgets
@router.get("/budgets", response_model=list[BudgetOut])
def list_budgets(user: CurrentUser, db: DbSession, month: MonthQuery) -> list[dict]:
    return budget_status(db, user, load_rates(db, user), parse_month(month))


@router.put("/budgets", response_model=BudgetOut)
def upsert_budget(data: BudgetIn, user: CurrentUser, db: DbSession) -> dict:
    month = parse_month(data.month)
    if data.category_id:
        category = get_owned(db, Category, data.category_id, user)
        if category.kind != "expense":
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Бюджет задаётся только для категорий расходов")
    existing = db.scalar(
        select(Budget).where(
            Budget.user_id == user.id,
            Budget.month == month,
            Budget.category_id.is_(None) if data.category_id is None else Budget.category_id == data.category_id,
        )
    )
    try:
        if existing:
            existing.amount = data.amount
            budget_id = existing.id
        else:
            budget = Budget(user_id=user.id, month=month, category_id=data.category_id, amount=data.amount)
            db.add(budget)
            db.flush()
            budget_id = budget.id
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Бюджет уже существует") from None
    return next(b for b in budget_status(db, user, load_rates(db, user), month) if b["id"] == budget_id)


@router.delete("/budgets/{budget_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_budget(budget_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    db.delete(get_owned(db, Budget, budget_id, user))
    db.commit()


@router.post("/budgets/copy")
def copy_budgets(data: BudgetCopyIn, user: CurrentUser, db: DbSession) -> dict[str, int]:
    source, target = parse_month(data.from_month), parse_month(data.to_month)
    if source == target:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Месяцы должны различаться")
    existing = {
        b.category_id for b in db.scalars(select(Budget).where(Budget.user_id == user.id, Budget.month == target))
    }
    copied = 0
    for b in db.scalars(select(Budget).where(Budget.user_id == user.id, Budget.month == source)):
        if b.category_id not in existing:
            db.add(Budget(user_id=user.id, month=target, category_id=b.category_id, amount=b.amount))
            copied += 1
    db.commit()
    return {"copied": copied}


# ------------------------------------------------------------------ goals
def goal_out(goal: Goal, today: date | None = None) -> GoalOut:
    today = today or date.today()
    remaining = max(Decimal(0), goal.target_amount - goal.saved_amount)
    months_left = monthly = None
    if goal.deadline:
        months_left = max(0, (goal.deadline.year - today.year) * 12 + goal.deadline.month - today.month)
        monthly = (remaining / max(1, months_left)).quantize(Decimal("0.01")) if remaining else Decimal(0)
    return GoalOut.model_validate(goal).model_copy(
        update={
            "percent": round(min(100.0, float(goal.saved_amount / goal.target_amount) * 100), 1),
            "monthly_needed": monthly,
            "months_left": months_left,
        }
    )


@router.get("/goals", response_model=list[GoalOut])
def list_goals(user: CurrentUser, db: DbSession) -> list[GoalOut]:
    goals = db.scalars(select(Goal).where(Goal.user_id == user.id).order_by(Goal.created_at))
    return [goal_out(g) for g in goals]


@router.post("/goals", response_model=GoalOut, status_code=status.HTTP_201_CREATED)
def create_goal(data: GoalIn, user: CurrentUser, db: DbSession) -> GoalOut:
    goal = Goal(user_id=user.id, **data.model_dump())
    db.add(goal)
    db.commit()
    return goal_out(goal)


@router.patch("/goals/{goal_id}", response_model=GoalOut)
def update_goal(goal_id: uuid.UUID, data: GoalUpdate, user: CurrentUser, db: DbSession) -> GoalOut:
    goal = get_owned(db, Goal, goal_id, user)
    for field, value in data.model_dump(exclude_none=True, exclude={"clear_deadline"}).items():
        setattr(goal, field, value)
    if data.clear_deadline:
        goal.deadline = None
    db.commit()
    return goal_out(goal)


@router.post("/goals/{goal_id}/contribute", response_model=GoalOut)
def contribute(goal_id: uuid.UUID, data: GoalContributionIn, user: CurrentUser, db: DbSession) -> GoalOut:
    goal = get_owned(db, Goal, goal_id, user)
    new_amount = goal.saved_amount + data.amount
    if new_amount < 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Нельзя снять больше, чем накоплено")
    if new_amount >= Decimal("1e14"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Слишком большая сумма")
    goal.saved_amount = new_amount
    db.commit()
    return goal_out(goal)


@router.delete("/goals/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(goal_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    db.delete(get_owned(db, Goal, goal_id, user))
    db.commit()
