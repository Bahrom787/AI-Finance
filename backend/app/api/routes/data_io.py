"""CSV import of bank statements and CSV export of transactions / monthly reports."""

import csv
import io
import json
import uuid
from collections import Counter
from datetime import date

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.api.deps import CurrentUser, DbSession, get_owned
from app.core.config import get_settings
from app.models import Category, Transaction, User, Wallet
from app.schemas import CsvImportResult, CsvMapping, CsvPreview, CsvPreviewRow, MonthQuery
from app.services import analytics
from app.services.csv_import import (
    CsvError,
    decode,
    guess_mapping,
    normalize_description,
    parse_rows,
    read_table,
    row_hashes,
)
from app.services.currency import convert_on, load_rates
from app.services.periods import parse_month

router = APIRouter(tags=["import-export"])
settings = get_settings()

PREVIEW_ROWS = 50


async def _read_upload(file: UploadFile) -> str:
    if file.filename and not file.filename.lower().endswith((".csv", ".txt")):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Поддерживаются только файлы .csv")
    raw = await file.read(settings.max_csv_bytes + 1)
    if len(raw) > settings.max_csv_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Файл больше 2 МБ")
    if not raw.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Файл пуст")
    try:
        return decode(raw)
    except CsvError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from None


def _mapping_from_form(raw: str | None) -> CsvMapping | None:
    if not raw:
        return None
    try:
        return CsvMapping.model_validate(json.loads(raw))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Некорректное сопоставление колонок: {exc}"
        ) from None


@router.post("/imports/csv/preview", response_model=CsvPreview)
async def preview_csv(
    user: CurrentUser, file: UploadFile = File(...), mapping: str | None = Form(default=None)
) -> CsvPreview:
    text = await _read_upload(file)
    try:
        delimiter, headers, body = read_table(text, settings.max_csv_rows)
        chosen = _mapping_from_form(mapping) or guess_mapping(headers)
        rows = parse_rows(headers, body[:PREVIEW_ROWS], chosen) if chosen else []
    except CsvError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from None
    return CsvPreview(
        headers=headers,
        delimiter=delimiter,
        total_rows=len(body),
        mapping=chosen,
        rows=[
            CsvPreviewRow(
                line=r.line, date=r.date, description=r.description, amount=r.amount, kind=r.kind, error=r.error
            )
            for r in rows
        ],  # type: ignore[arg-type]
    )


def _learned_categories(db: DbSession, user: User) -> dict[tuple[str, str], uuid.UUID | None]:
    """Map (kind, normalised description) -> most frequent category from the user's own history.
    Deterministic, not AI."""
    counts: Counter[tuple[str, str, uuid.UUID | None]] = Counter()
    rows = db.execute(
        select(Transaction.kind, Transaction.description, Transaction.category_id)
        .where(Transaction.user_id == user.id, Transaction.category_id.is_not(None))
        .order_by(Transaction.date.desc())
        .limit(5000)
    ).all()
    for kind, description, category_id in rows:
        key = normalize_description(description)
        if key:
            counts[(kind, key, category_id)] += 1
    learned: dict[tuple[str, str], uuid.UUID | None] = {}
    for (kind, key, category_id), _ in counts.most_common():
        learned.setdefault((kind, key), category_id)
    return learned


@router.post("/imports/csv/commit", response_model=CsvImportResult)
async def commit_csv(
    user: CurrentUser,
    db: DbSession,
    file: UploadFile = File(...),
    wallet_id: uuid.UUID = Form(...),
    mapping: str = Form(...),
) -> CsvImportResult:
    wallet = get_owned(db, Wallet, wallet_id, user)
    chosen = _mapping_from_form(mapping)
    text = await _read_upload(file)
    try:
        _, headers, body = read_table(text, settings.max_csv_rows)
        rows = parse_rows(headers, body, chosen)  # type: ignore[arg-type]
    except CsvError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from None

    valid = [r for r in rows if r.error is None]
    hashes = row_hashes(user.id, wallet.id, valid)
    learned = _learned_categories(db, user)
    values, auto = [], 0
    for row, fingerprint in zip(valid, hashes, strict=True):
        category_id = learned.get((row.kind, normalize_description(row.description)))  # type: ignore[arg-type]
        auto += category_id is not None
        values.append(
            {
                "id": uuid.uuid4(),
                "user_id": user.id,
                "wallet_id": wallet.id,
                "category_id": category_id,
                "kind": row.kind,
                "amount": row.amount,
                "date": row.date,
                "description": row.description,
                "note": "",
                "source": "csv",
                "import_hash": fingerprint,
                "ai_categorized": False,
            }
        )
    inserted: list[uuid.UUID] = []
    if values:
        # ON CONFLICT DO NOTHING on the partial unique index makes re-imports idempotent.
        stmt = (
            pg_insert(Transaction)
            .values(values)
            .on_conflict_do_nothing(
                index_elements=["user_id", "import_hash"], index_where=Transaction.import_hash.is_not(None)
            )
            .returning(Transaction.id, Transaction.category_id)
        )
        result = db.execute(stmt).all()
        inserted = [r.id for r in result]
        auto = sum(1 for r in result if r.category_id is not None)
        db.commit()
    return CsvImportResult(
        imported=len(inserted),
        duplicates=len(valid) - len(inserted),
        errors=len(rows) - len(valid),
        auto_categorized=auto,
        transaction_ids=inserted,
    )


FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def safe_text(value: str) -> str:
    """Neutralise spreadsheet formula injection in user-controlled text (descriptions, notes, names).
    Numeric columns are left untouched so they stay numbers in Excel."""
    return f"'{value}" if value and value.startswith(FORMULA_PREFIXES) else value


def _csv_response(rows: list[list[object]], filename: str) -> Response:
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    for row in rows:
        writer.writerow(row)
    # BOM so Excel opens Cyrillic correctly.
    return Response(
        content="﻿" + buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/reports/transactions.csv")
def export_transactions(
    user: CurrentUser,
    db: DbSession,
    date_from: date = Query(...),
    date_to: date = Query(...),
    wallet_id: uuid.UUID | None = None,
) -> Response:
    if date_to < date_from or (date_to - date_from).days > 3660:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Некорректный период")
    query = (
        select(Transaction)
        .where(Transaction.user_id == user.id, Transaction.date >= date_from, Transaction.date <= date_to)
        .order_by(Transaction.date, Transaction.created_at)
    )
    if wallet_id:
        query = query.where(Transaction.wallet_id == get_owned(db, Wallet, wallet_id, user).id)
    rates = load_rates(db, user)
    rows: list[list[object]] = [
        [
            "Дата",
            "Тип",
            "Сумма",
            "Валюта",
            f"Сумма ({user.base_currency})",
            "Кошелёк",
            "Категория",
            "Описание",
            "Заметка",
            "Источник",
            "Курс",  # last, so that the columns people already use stay where they were
        ]
    ]
    for t in db.scalars(query).unique():
        sign = 1 if t.kind == "income" else -1
        rows.append(
            [
                t.date.isoformat(),
                "Перевод" if t.transfer_id else ("Доход" if t.kind == "income" else "Расход"),
                f"{sign * t.amount:.2f}",
                t.wallet.currency,
                f"{sign * convert_on(t.amount, t.wallet.currency, user.base_currency, rates, t.date):.2f}",
                safe_text(t.wallet.name),
                safe_text(t.category.name) if t.category else "",
                safe_text(t.description),
                safe_text(t.note),
                t.source,
                "приблизительный" if rates.is_approximate(t.wallet.currency, user.base_currency, t.date) else "",
            ]
        )
    return _csv_response(rows, f"transactions_{date_from}_{date_to}.csv")


@router.get("/reports/monthly.csv")
def export_monthly(user: CurrentUser, db: DbSession, month: MonthQuery) -> Response:
    first = parse_month(month)
    rates = load_rates(db, user)
    s = analytics.summary(db, user, rates, first)
    rows: list[list[object]] = [
        ["Отчёт Smart Finance", month],
        ["Валюта", user.base_currency],
        *([["Операций по приблизительному курсу", s["approximate_count"]]] if s["approximate_count"] else []),
        [],
        ["Показатель", "Значение"],
        ["Доходы", f"{s['income']:.2f}"],
        ["Расходы", f"{s['expense']:.2f}"],
        ["Баланс месяца", f"{s['net']:.2f}"],
        ["Норма сбережений, %", s["savings_rate"] if s["savings_rate"] is not None else "—"],
        ["Общий остаток на счетах", f"{s['total_balance']:.2f}"],
        [],
        ["Категория расходов", "Сумма", "Доля, %", "Операций"],
    ]
    rows += [
        [safe_text(r["name"]), f"{r['total']:.2f}", r["share"], r["count"]]
        for r in analytics.by_category(db, user, rates, first)
    ]
    rows += [[], ["Категория доходов", "Сумма", "Доля, %", "Операций"]]
    rows += [
        [safe_text(r["name"]), f"{r['total']:.2f}", r["share"], r["count"]]
        for r in analytics.by_category(db, user, rates, first, "income")
    ]
    categories = {c.id: c.name for c in db.scalars(select(Category).where(Category.user_id == user.id))}
    budgets = analytics.budget_status(db, user, rates, first)
    if budgets:
        rows += [[], ["Бюджет", "Лимит", "Потрачено", "Использовано, %"]]
        rows += [
            [
                safe_text(categories.get(b["category_id"], "Общий")),
                f"{b['amount']:.2f}",
                f"{b['spent']:.2f}",
                b["percent"],
            ]
            for b in budgets
        ]
    return _csv_response(rows, f"report_{month}.csv")
