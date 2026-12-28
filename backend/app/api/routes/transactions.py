import uuid
from datetime import date
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import Select, delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbSession, get_owned
from app.models import Category, Transaction, User, Wallet
from app.schemas import BulkDeleteIn, TransactionIn, TransactionOut, TransactionPage, TransactionUpdate
from app.services.currency import Rates, convert_on, load_rates

router = APIRouter(prefix="/transactions", tags=["transactions"])


def to_out(txn: Transaction, user: User, rates: Rates) -> TransactionOut:
    return TransactionOut(
        id=txn.id,
        wallet_id=txn.wallet_id,
        category_id=txn.category_id,
        recurring_id=txn.recurring_id,
        kind=txn.kind,
        amount=txn.amount,
        currency=txn.wallet.currency,  # type: ignore[arg-type]
        amount_base=convert_on(txn.amount, txn.wallet.currency, user.base_currency, rates, txn.date),
        rate_approximate=rates.is_approximate(txn.wallet.currency, user.base_currency, txn.date),
        date=txn.date,
        description=txn.description,
        note=txn.note,
        source=txn.source,
        ai_categorized=txn.ai_categorized,
        transfer_id=txn.transfer_id,
        created_at=txn.created_at,
    )


def validate_refs(db: Session, user: User, wallet_id: uuid.UUID, category_id: uuid.UUID | None, kind: str) -> None:
    get_owned(db, Wallet, wallet_id, user)
    if category_id is not None:
        category = get_owned(db, Category, category_id, user)
        if category.kind != kind:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Тип категории не совпадает с типом операции")


def _filtered(
    user: User,
    *,
    date_from: date | None,
    date_to: date | None,
    wallet_id: uuid.UUID | None,
    category_id: uuid.UUID | None,
    kind: str | None,
    q: str | None,
    uncategorized: bool,
) -> Select:
    query = select(Transaction).where(Transaction.user_id == user.id)
    if date_from:
        query = query.where(Transaction.date >= date_from)
    if date_to:
        query = query.where(Transaction.date <= date_to)
    if wallet_id:
        query = query.where(Transaction.wallet_id == wallet_id)
    if category_id:
        query = query.where(Transaction.category_id == category_id)
    if uncategorized:
        # Transfers between own wallets have no category by design.
        query = query.where(Transaction.category_id.is_(None), Transaction.transfer_id.is_(None))
    if kind:
        query = query.where(Transaction.kind == kind)
    if q:
        # Escape the escape character first, then LIKE wildcards.
        escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        query = query.where(
            or_(Transaction.description.ilike(pattern, escape="\\"), Transaction.note.ilike(pattern, escape="\\"))
        )
    return query


@router.get("", response_model=TransactionPage)
def list_transactions(
    user: CurrentUser,
    db: DbSession,
    date_from: date | None = None,
    date_to: date | None = None,
    wallet_id: uuid.UUID | None = None,
    category_id: uuid.UUID | None = None,
    kind: Literal["income", "expense"] | None = None,
    q: str | None = Query(default=None, max_length=100),
    uncategorized: bool = False,
    sort: Literal["date_desc", "date_asc", "amount_desc", "amount_asc"] = "date_desc",
    page: int = Query(default=1, ge=1, le=10_000),
    page_size: int = Query(default=25, ge=1, le=200),
) -> TransactionPage:
    base = _filtered(
        user,
        date_from=date_from,
        date_to=date_to,
        wallet_id=wallet_id,
        category_id=category_id,
        kind=kind,
        q=q,
        uncategorized=uncategorized,
    )
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    order = {
        "date_desc": (Transaction.date.desc(), Transaction.created_at.desc()),
        "date_asc": (Transaction.date.asc(), Transaction.created_at.asc()),
        "amount_desc": (Transaction.amount.desc(),),
        "amount_asc": (Transaction.amount.asc(),),
    }[sort]
    rows = db.scalars(base.order_by(*order).offset((page - 1) * page_size).limit(page_size)).unique()
    rates = load_rates(db, user)
    return TransactionPage(items=[to_out(t, user, rates) for t in rows], total=total, page=page, page_size=page_size)


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(data: TransactionIn, user: CurrentUser, db: DbSession) -> TransactionOut:
    validate_refs(db, user, data.wallet_id, data.category_id, data.kind)
    txn = Transaction(user_id=user.id, source="manual", **data.model_dump())
    db.add(txn)
    db.commit()
    db.refresh(txn)
    return to_out(txn, user, load_rates(db, user))


@router.get("/{transaction_id}", response_model=TransactionOut)
def get_transaction(transaction_id: uuid.UUID, user: CurrentUser, db: DbSession) -> TransactionOut:
    return to_out(get_owned(db, Transaction, transaction_id, user), user, load_rates(db, user))


@router.patch("/{transaction_id}", response_model=TransactionOut)
def update_transaction(
    transaction_id: uuid.UUID, data: TransactionUpdate, user: CurrentUser, db: DbSession
) -> TransactionOut:
    txn = get_owned(db, Transaction, transaction_id, user)
    changes = data.model_dump(exclude_none=True, exclude={"clear_category"})
    if txn.transfer_id is not None and set(changes) - {"description", "note"}:
        # Changing one leg alone would make money appear or vanish between the wallets.
        raise HTTPException(status.HTTP_409_CONFLICT, "Это часть перевода: удалите перевод и создайте его заново")
    if data.clear_category:
        changes["category_id"] = None
    wallet_id = changes.get("wallet_id", txn.wallet_id)
    category_id = changes.get("category_id", txn.category_id)
    kind = changes.get("kind", txn.kind)
    validate_refs(db, user, wallet_id, category_id, kind)
    if "category_id" in changes:
        changes["ai_categorized"] = False  # a manual choice overrides the AI one
    for field, value in changes.items():
        setattr(txn, field, value)
    db.commit()
    db.refresh(txn)
    return to_out(txn, user, load_rates(db, user))


@router.delete("/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(transaction_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    txn = get_owned(db, Transaction, transaction_id, user)
    if txn.transfer_id is not None:  # a transfer goes as a whole: both legs
        db.execute(
            delete(Transaction).where(Transaction.user_id == user.id, Transaction.transfer_id == txn.transfer_id)
        )
    else:
        db.delete(txn)
    db.commit()


@router.post("/bulk-delete")
def bulk_delete(data: BulkDeleteIn, user: CurrentUser, db: DbSession) -> dict[str, int]:
    transfers = select(Transaction.transfer_id).where(
        Transaction.user_id == user.id, Transaction.id.in_(data.ids), Transaction.transfer_id.is_not(None)
    )
    result = db.execute(
        delete(Transaction).where(
            Transaction.user_id == user.id,
            or_(Transaction.id.in_(data.ids), Transaction.transfer_id.in_(transfers)),
        )
    )
    db.commit()
    return {"deleted": result.rowcount or 0}  # type: ignore[attr-defined]


class BulkCategoryIn(BaseModel):
    ids: list[uuid.UUID] = Field(min_length=1, max_length=500)
    category_id: uuid.UUID


@router.post("/bulk-category")
def bulk_category(data: BulkCategoryIn, user: CurrentUser, db: DbSession) -> dict[str, int]:
    category = get_owned(db, Category, data.category_id, user)
    result = db.execute(
        update(Transaction)
        .where(
            Transaction.user_id == user.id,
            Transaction.id.in_(data.ids),
            Transaction.kind == category.kind,
            Transaction.transfer_id.is_(None),
        )
        .values(category_id=category.id, ai_categorized=False)
    )
    db.commit()
    return {"updated": result.rowcount or 0}  # type: ignore[attr-defined]
