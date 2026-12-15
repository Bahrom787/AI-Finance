from typing import Literal

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession
from app.schemas import Anomaly, CategoryTotal, Comparison, DailyPoint, MonthQuery, MonthTotals, Summary
from app.services import analytics
from app.services.anomalies import find_anomalies
from app.services.currency import load_rates
from app.services.periods import parse_month

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary", response_model=Summary)
def summary(user: CurrentUser, db: DbSession, month: MonthQuery) -> dict:
    return analytics.summary(db, user, load_rates(db, user), parse_month(month))


@router.get("/by-category", response_model=list[CategoryTotal])
def by_category(
    user: CurrentUser, db: DbSession, month: MonthQuery, kind: Literal["income", "expense"] = "expense"
) -> list[dict]:
    return analytics.by_category(db, user, load_rates(db, user), parse_month(month), kind)


@router.get("/monthly", response_model=list[MonthTotals])
def monthly(
    user: CurrentUser, db: DbSession, end: MonthQuery, months: int = Query(default=12, ge=1, le=36)
) -> list[dict]:
    return analytics.monthly_series(db, user, load_rates(db, user), parse_month(end), months)


@router.get("/daily", response_model=list[DailyPoint])
def daily(user: CurrentUser, db: DbSession, month: MonthQuery) -> list[dict]:
    return analytics.daily(db, user, load_rates(db, user), parse_month(month))


@router.get("/compare", response_model=Comparison)
def compare(user: CurrentUser, db: DbSession, a: MonthQuery, b: MonthQuery) -> dict:
    return analytics.compare(db, user, load_rates(db, user), parse_month(a), parse_month(b))


@router.get("/anomalies", response_model=list[Anomaly])
def anomalies(user: CurrentUser, db: DbSession, month: MonthQuery) -> list[dict]:
    return find_anomalies(db, user, load_rates(db, user), parse_month(month))
