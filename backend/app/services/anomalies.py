"""Deterministic detection of unusual budget changes.

This is plain statistics (no AI). The AI layer may *explain* these findings, but the
findings themselves are reproducible and testable.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from statistics import median

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, User
from app.services.analytics import ZERO, Flow, budget_status, load_flows
from app.services.currency import Rates
from app.services.periods import add_months, format_month, month_bounds

BASELINE_MONTHS = 3
SPIKE_RATIO = Decimal("1.4")
CRITICAL_RATIO = Decimal("2")


def _fmt(value: Decimal) -> str:
    return f"{value:,.0f}".replace(",", " ")


def detect(
    flows_current: list[Flow],
    flows_baseline: list[Flow],
    categories: dict[uuid.UUID, Category],
    month: date,
    today: date,
    currency: str,
) -> list[dict]:
    findings: list[dict] = []
    _, last = month_bounds(month)
    month_complete = today > last
    baseline_months = {format_month(f.date) for f in flows_baseline} or {"none"}
    n_months = max(1, len(baseline_months))

    cur_by_cat: dict[uuid.UUID | None, Decimal] = defaultdict(lambda: ZERO)
    base_by_cat: dict[uuid.UUID | None, Decimal] = defaultdict(lambda: ZERO)
    base_tx_sizes: dict[uuid.UUID | None, list[Decimal]] = defaultdict(list)
    for f in flows_current:
        if f.kind == "expense":
            cur_by_cat[f.category_id] += f.amount_base
    for f in flows_baseline:
        if f.kind == "expense":
            base_by_cat[f.category_id] += f.amount_base
            base_tx_sizes[f.category_id].append(f.amount_base)

    base_total_expense = sum(base_by_cat.values(), ZERO) / n_months
    noise_floor = base_total_expense * Decimal("0.05")  # ignore changes under 5 % of a typical month

    def name(cid: uuid.UUID | None) -> str:
        return categories[cid].name if cid in categories else "Без категории"

    for cid, current in cur_by_cat.items():
        baseline = base_by_cat.get(cid, ZERO) / n_months
        if baseline == 0:
            total_current = sum(cur_by_cat.values(), ZERO)
            if (
                flows_baseline
                and total_current
                and current / total_current >= Decimal("0.05")
                and current > noise_floor
            ):
                findings.append(
                    {
                        "type": "new_category",
                        "severity": "info",
                        "title": f"Новая статья расходов: {name(cid)}",
                        "detail": f"{_fmt(current)} {currency} в этом месяце, раньше расходов не было.",
                        "category_id": cid,
                        "current": current,
                        "baseline": ZERO,
                    }
                )
            continue
        if current >= baseline * SPIKE_RATIO and current - baseline > noise_floor:
            ratio = current / baseline
            findings.append(
                {
                    "type": "category_spike",
                    "severity": "critical" if ratio >= CRITICAL_RATIO else "warning",
                    "title": f"Рост расходов: {name(cid)}",
                    "detail": (
                        f"{_fmt(current)} {currency} против среднего {_fmt(baseline)} {currency} "
                        f"за {n_months} мес. (+{(ratio - 1) * 100:.0f}%)."
                    ),
                    "category_id": cid,
                    "current": current,
                    "baseline": baseline.quantize(Decimal("0.01")),
                }
            )

    # Unusually large single expenses.
    for f in flows_current:
        if f.kind != "expense":
            continue
        sizes = base_tx_sizes.get(f.category_id) or []
        typical = Decimal(median(sizes)) if sizes else None
        if typical and f.amount_base >= typical * 3 and f.amount_base > base_total_expense * Decimal("0.15"):
            findings.append(
                {
                    "type": "large_transaction",
                    "severity": "warning",
                    "title": f"Крупная операция в категории «{name(f.category_id)}»",
                    # Raw merchant text is user/third-party controlled: shown in the UI only, never sent to the AI.
                    "description": f.description[:80],
                    "detail": (
                        f"{_fmt(f.amount_base)} {currency} {f.date:%d.%m} — примерно в "
                        f"{f.amount_base / typical:.0f} раз больше обычной операции в этой категории."
                    ),
                    "category_id": f.category_id,
                    "current": f.amount_base,
                    "baseline": typical,
                }
            )

    # Income drop — only meaningful once the month is (nearly) over.
    base_income = [f.amount_base for f in flows_baseline if f.kind == "income"]
    if base_income and (month_complete or today.day >= 25):
        baseline_income = sum(base_income, ZERO) / n_months
        current_income = sum((f.amount_base for f in flows_current if f.kind == "income"), ZERO)
        if current_income < baseline_income * Decimal("0.7"):
            findings.append(
                {
                    "type": "income_drop",
                    "severity": "warning",
                    "title": "Доходы ниже обычного",
                    "detail": f"{_fmt(current_income)} {currency} против среднего {_fmt(baseline_income)} {currency}.",
                    "current": current_income,
                    "baseline": baseline_income.quantize(Decimal("0.01")),
                }
            )
    return findings


def find_anomalies(db: Session, user: User, rates: Rates, month: date, today: date | None = None) -> list[dict]:
    today = today or date.today()
    first, last = month_bounds(month)
    base_start = add_months(first, -BASELINE_MONTHS)
    current = load_flows(db, user, rates, first, last)
    baseline = load_flows(db, user, rates, base_start, first - timedelta(days=1))
    categories = {c.id: c for c in db.scalars(select(Category).where(Category.user_id == user.id))}
    findings = detect(current, baseline, categories, first, today, user.base_currency)

    for b in budget_status(db, user, rates, first, today):
        label = categories[b["category_id"]].name if b["category_id"] in categories else "Общий бюджет"
        if b["status"] == "over":
            findings.append(
                {
                    "type": "budget_pace",
                    "severity": "critical",
                    "title": f"Бюджет превышен: {label}",
                    "detail": f"Потрачено {_fmt(b['spent'])} из {_fmt(b['amount'])} {user.base_currency} ({b['percent']:.0f}%).",
                    "category_id": b["category_id"],
                    "current": b["spent"],
                    "baseline": b["amount"],
                }
            )
        elif b["projected"] > b["amount"] and today <= last:
            findings.append(
                {
                    "type": "budget_pace",
                    "severity": "warning",
                    "title": f"Риск превышения бюджета: {label}",
                    "detail": (
                        f"При текущем темпе к концу месяца будет ~{_fmt(b['projected'])} "
                        f"из {_fmt(b['amount'])} {user.base_currency}."
                    ),
                    "category_id": b["category_id"],
                    "current": b["projected"],
                    "baseline": b["amount"],
                }
            )
    order = {"critical": 0, "warning": 1, "info": 2}
    return sorted(findings, key=lambda f: order[f["severity"]])
