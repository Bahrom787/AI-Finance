import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession, get_owned
from app.core.config import get_settings
from app.core.rate_limit import enforce
from app.models import AIReport, User
from app.schemas import (
    AIBudgetPlanIn,
    AICategorizeIn,
    AICategorizeResult,
    AIExplainIn,
    AIPeriodIn,
    AIReportOut,
    AIStatus,
)
from app.services.ai.service import AIService
from app.services.currency import load_rates
from app.services.periods import parse_month

router = APIRouter(prefix="/ai", tags=["ai"])
settings = get_settings()


def ai_limited(user: CurrentUser) -> User:
    enforce(f"ai:{user.id}", settings.rate_limit_ai_per_minute)
    return user


AIUser = Depends(ai_limited)


def _service(db: DbSession, user: User) -> AIService:
    return AIService(db, user, load_rates(db, user))


@router.get("/status", response_model=AIStatus)
def ai_status(_: CurrentUser) -> AIStatus:
    return AIStatus(enabled=settings.ai_enabled, model=settings.openrouter_model if settings.ai_enabled else None)


@router.post("/categorize", response_model=AICategorizeResult)
def categorize(data: AICategorizeIn, db: DbSession, user: User = AIUser) -> dict:
    return _service(db, user).categorize(data.transaction_ids)


@router.post("/spending-analysis", response_model=AIReportOut)
def spending_analysis(data: AIPeriodIn, db: DbSession, user: User = AIUser) -> AIReport:
    return _service(db, user).spending_analysis(parse_month(data.month))


@router.post("/anomalies", response_model=AIReportOut)
def explain_anomalies(data: AIPeriodIn, db: DbSession, user: User = AIUser) -> AIReport:
    return _service(db, user).explain_anomalies(parse_month(data.month))


@router.post("/monthly-report", response_model=AIReportOut)
def monthly_report(data: AIPeriodIn, db: DbSession, user: User = AIUser) -> AIReport:
    return _service(db, user).monthly_report(parse_month(data.month))


@router.post("/explain", response_model=AIReportOut)
def explain(data: AIExplainIn, db: DbSession, user: User = AIUser) -> AIReport:
    return _service(db, user).explain_metric(data.metric, parse_month(data.month))


@router.post("/budget-plan", response_model=AIReportOut)
def budget_plan(data: AIBudgetPlanIn, db: DbSession, user: User = AIUser) -> AIReport:
    return _service(db, user).budget_plan(parse_month(data.month), data.monthly_income, data.priorities)


@router.get("/reports", response_model=list[AIReportOut])
def list_reports(
    user: CurrentUser,
    db: DbSession,
    kind: str | None = Query(default=None, max_length=20),
    limit: int = Query(default=30, ge=1, le=100),
) -> list[AIReport]:
    query = select(AIReport).where(AIReport.user_id == user.id)
    if kind:
        query = query.where(AIReport.kind == kind)
    return list(db.scalars(query.order_by(AIReport.created_at.desc()).limit(limit)))


@router.delete("/reports/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_report(report_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    db.delete(get_owned(db, AIReport, report_id, user))
    db.commit()
