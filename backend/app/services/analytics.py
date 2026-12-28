"""Financial analytics. All monetary results are converted to the user's base currency.

A transaction is converted with the manual rates valid on its date (see services/currency.py),
so editing a rate does not change past months. Balances use today's rates. Transfers between the
user's own wallets are neither income nor expense and are left out of every total here.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models import Budget, Category, Transaction, User, Wallet
from app.services.currency import Rates, convert, convert_on
from app.services.periods import add_months, days_in_month, format_month, month_bounds

ZERO = Decimal("0.00")
UNCATEGORIZED = {"name": "Без категории", "color": "#94a3b8", "icon": "circle-help"}


@dataclass(frozen=True)
class Flow:
    """A transaction reduced to what analytics needs, already in base currency."""

    id: uuid.UUID
    date: date
    kind: str
    amount_base: Decimal
    category_id: uuid.UUID | None
    description: str
    recurring: bool = False
    approximate: bool = False  # converted with a rate that is not known for that day


def load_flows(db: Session, user: User, rates: Rates, start: date, end: date) -> list[Flow]:
    rows = db.execute(
        select(
            Transaction.id,
            Transaction.date,
            Transaction.kind,
            Transaction.amount,
            Transaction.category_id,
            Transaction.description,
            Transaction.recurring_id,
            Wallet.currency,
        )
        .join(Wallet, Wallet.id == Transaction.wallet_id)
        .where(
            Transaction.user_id == user.id,
            Transaction.date >= start,
            Transaction.date <= end,
            Transaction.transfer_id.is_(None),
        )
    ).all()
    return [
        Flow(
            r.id,
            r.date,
            r.kind,
            convert_on(r.amount, r.currency, user.base_currency, rates, r.date),
            r.category_id,
            r.description,
            r.recurring_id is not None,
            rates.is_approximate(r.currency, user.base_currency, r.date),
        )
        for r in rows
    ]


def totals(flows: list[Flow]) -> tuple[Decimal, Decimal]:
    income = sum((f.amount_base for f in flows if f.kind == "income"), ZERO)
    expense = sum((f.amount_base for f in flows if f.kind == "expense"), ZERO)
    return income, expense


def wallet_balances(db: Session, user: User, rates: Rates, include_archived: bool = False) -> list[dict]:
    signed = case((Transaction.kind == "income", Transaction.amount), else_=-Transaction.amount)
    query = (
        select(Wallet, func.coalesce(func.sum(signed), 0).label("delta"), func.count(Transaction.id).label("cnt"))
        .outerjoin(Transaction, Transaction.wallet_id == Wallet.id)
        .where(Wallet.user_id == user.id)
        .group_by(Wallet.id)
        .order_by(Wallet.created_at)
    )
    if not include_archived:
        query = query.where(Wallet.archived.is_(False))
    result = []
    for wallet, delta, cnt in db.execute(query).all():
        balance = (Decimal(wallet.initial_balance) + Decimal(delta)).quantize(Decimal("0.01"))
        result.append(
            {
                "wallet": wallet,
                "balance": balance,
                "balance_base": convert(balance, wallet.currency, user.base_currency, rates),
                "transactions_count": int(cnt),
            }
        )
    return result


def savings_rate(income: Decimal, expense: Decimal) -> float | None:
    if income <= 0:
        return None
    return round(float((income - expense) / income) * 100, 1)


def summary(db: Session, user: User, rates: Rates, month: date) -> dict:
    first, last = month_bounds(month)
    prev_first, prev_last = month_bounds(add_months(first, -1))
    flows = load_flows(db, user, rates, first, last)
    income, expense = totals(flows)
    prev_income, prev_expense = totals(load_flows(db, user, rates, prev_first, prev_last))
    balances = wallet_balances(db, user, rates)
    return {
        "month": format_month(first),
        "base_currency": user.base_currency,
        "income": income,
        "expense": expense,
        "net": income - expense,
        "savings_rate": savings_rate(income, expense),
        "total_balance": sum((b["balance_base"] for b in balances), ZERO),
        "prev_income": prev_income,
        "prev_expense": prev_expense,
        "transactions_count": len(flows),
        "uncategorized_count": sum(1 for f in flows if f.category_id is None),
        "approximate_count": sum(1 for f in flows if f.approximate),
    }


def _category_meta(db: Session, user: User) -> dict[uuid.UUID, Category]:
    return {c.id: c for c in db.scalars(select(Category).where(Category.user_id == user.id))}


def category_totals(flows: list[Flow], categories: dict[uuid.UUID, Category], kind: str = "expense") -> list[dict]:
    sums: dict[uuid.UUID | None, Decimal] = defaultdict(lambda: ZERO)
    counts: dict[uuid.UUID | None, int] = defaultdict(int)
    for f in flows:
        if f.kind == kind:
            key = f.category_id if f.category_id in categories else None
            sums[key] += f.amount_base
            counts[key] += 1
    grand = sum(sums.values(), ZERO)
    rows = []
    for cid, total in sums.items():
        meta = categories.get(cid) if cid else None
        rows.append(
            {
                "category_id": cid,
                "name": meta.name if meta else UNCATEGORIZED["name"],
                "color": meta.color if meta else UNCATEGORIZED["color"],
                "icon": meta.icon if meta else UNCATEGORIZED["icon"],
                "total": total,
                "share": round(float(total / grand) * 100, 1) if grand else 0.0,
                "count": counts[cid],
            }
        )
    return sorted(rows, key=lambda r: r["total"], reverse=True)


def by_category(db: Session, user: User, rates: Rates, month: date, kind: str = "expense") -> list[dict]:
    first, last = month_bounds(month)
    return category_totals(load_flows(db, user, rates, first, last), _category_meta(db, user), kind)


def monthly_series(db: Session, user: User, rates: Rates, end_month: date, months: int) -> list[dict]:
    start = add_months(end_month, -(months - 1))
    _, end = month_bounds(end_month)
    buckets: dict[str, list[Decimal]] = {format_month(add_months(start, i)): [ZERO, ZERO] for i in range(months)}
    approximate: set[str] = set()
    for f in load_flows(db, user, rates, start, end):
        key = format_month(f.date)
        buckets[key][0 if f.kind == "income" else 1] += f.amount_base
        if f.approximate:
            approximate.add(key)
    return [
        {"month": m, "income": i, "expense": e, "net": i - e, "approximate": m in approximate}
        for m, (i, e) in buckets.items()
    ]


def daily(db: Session, user: User, rates: Rates, month: date) -> list[dict]:
    first, last = month_bounds(month)
    per_day: dict[date, list[Decimal]] = defaultdict(lambda: [ZERO, ZERO])
    for f in load_flows(db, user, rates, first, last):
        per_day[f.date][0 if f.kind == "income" else 1] += f.amount_base
    points, cumulative, day = [], ZERO, first
    while day <= last:
        income, expense = per_day.get(day, [ZERO, ZERO])
        cumulative += expense
        points.append({"date": day, "income": income, "expense": expense, "cumulative_expense": cumulative})
        day += timedelta(days=1)
    return points


def compare(db: Session, user: User, rates: Rates, month_a: date, month_b: date) -> dict:
    categories = _category_meta(db, user)
    rows_a = {r["category_id"]: r for r in by_category(db, user, rates, month_a)}
    rows_b = {r["category_id"]: r for r in by_category(db, user, rates, month_b)}
    rows = []
    for cid in rows_a.keys() | rows_b.keys():
        a = rows_a.get(cid, {}).get("total", ZERO)
        b = rows_b.get(cid, {}).get("total", ZERO)
        meta = rows_a.get(cid) or rows_b.get(cid) or {}
        rows.append(
            {
                "category_id": cid,
                "name": meta.get("name", categories[cid].name if cid in categories else UNCATEGORIZED["name"]),
                "color": meta.get("color", UNCATEGORIZED["color"]),
                "a": a,
                "b": b,
                "diff": b - a,
                "diff_percent": round(float((b - a) / a) * 100, 1) if a else None,
            }
        )
    rows.sort(key=lambda r: abs(r["diff"]), reverse=True)
    return {
        "month_a": format_month(month_a),
        "month_b": format_month(month_b),
        "total_a": sum((r["a"] for r in rows), ZERO),
        "total_b": sum((r["b"] for r in rows), ZERO),
        "rows": rows,
    }


def projected_spend(spent: Decimal, month: date, today: date, fixed: Decimal = ZERO) -> Decimal:
    """Month-end projection: fixed (recurring) payments count once, everyday spending is
    extrapolated linearly from the pace so far."""
    first, last = month_bounds(month)
    if today > last:
        return spent
    if today < first:
        return ZERO
    elapsed = (today - first).days + 1
    variable = spent - fixed
    return (fixed + variable / elapsed * days_in_month(first)).quantize(Decimal("0.01"))


def budget_status(db: Session, user: User, rates: Rates, month: date, today: date | None = None) -> list[dict]:
    today = today or date.today()
    first, last = month_bounds(month)
    flows = [f for f in load_flows(db, user, rates, first, last) if f.kind == "expense"]
    per_category: dict[uuid.UUID | None, Decimal] = defaultdict(lambda: ZERO)
    fixed_per_category: dict[uuid.UUID | None, Decimal] = defaultdict(lambda: ZERO)
    for f in flows:
        per_category[f.category_id] += f.amount_base
        if f.recurring:
            fixed_per_category[f.category_id] += f.amount_base
    total_spent = sum(per_category.values(), ZERO)
    total_fixed = sum(fixed_per_category.values(), ZERO)
    budgets = db.scalars(select(Budget).where(Budget.user_id == user.id, Budget.month == first))
    result = []
    for b in budgets:
        overall = b.category_id is None
        spent = total_spent if overall else per_category.get(b.category_id, ZERO)
        fixed = total_fixed if overall else fixed_per_category.get(b.category_id, ZERO)
        percent = round(float(spent / b.amount) * 100, 1)
        projected = projected_spend(spent, first, today, fixed)
        if spent > b.amount:
            status = "over"
        elif percent >= 80 or projected > b.amount:
            status = "warning"
        else:
            status = "ok"
        result.append(
            {
                "id": b.id,
                "month": format_month(first),
                "category_id": b.category_id,
                "amount": b.amount,
                "spent": spent,
                "remaining": b.amount - spent,
                "percent": percent,
                "projected": projected,
                "status": status,
            }
        )
    # Overall budget first, then by usage.
    return sorted(result, key=lambda r: (r["category_id"] is not None, -r["percent"]))
