"""Transfers between the user's own wallets: two linked transactions (out of one, into the other).

They change wallet balances but are neither income nor expense, so analytics, budgets, anomalies
and AI reports leave them out. A transfer is created and deleted as a whole.
"""

import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, select

from app.api.deps import CurrentUser, DbSession, get_owned
from app.api.routes.transactions import to_out
from app.models import Transaction, Wallet
from app.schemas import TransferIn, TransferOut
from app.services.currency import convert_on, load_rates

router = APIRouter(prefix="/transfers", tags=["transfers"])


@router.post("", response_model=TransferOut, status_code=status.HTTP_201_CREATED)
def create_transfer(data: TransferIn, user: CurrentUser, db: DbSession) -> TransferOut:
    source = get_owned(db, Wallet, data.from_wallet_id, user)
    target = get_owned(db, Wallet, data.to_wallet_id, user)
    if source.id == target.id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Выберите два разных кошелька")
    rates = load_rates(db, user)
    arrives = data.to_amount
    if arrives is None:
        arrives = convert_on(data.amount, source.currency, target.currency, rates, data.date)
    elif source.currency == target.currency and arrives != data.amount:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "В одной валюте сумма списания и зачисления совпадает"
        )
    if arrives <= 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Сумма зачисления слишком мала")
    transfer_id = uuid.uuid4()
    description = data.description or f"Перевод: {source.name} → {target.name}"
    legs = [
        Transaction(
            user_id=user.id,
            wallet_id=source.id,
            kind="expense",
            amount=data.amount,
            date=data.date,
            description=description,
            source="manual",
            transfer_id=transfer_id,
        ),
        Transaction(
            user_id=user.id,
            wallet_id=target.id,
            kind="income",
            amount=arrives,
            date=data.date,
            description=description,
            source="manual",
            transfer_id=transfer_id,
        ),
    ]
    db.add_all(legs)
    db.commit()
    for leg in legs:
        db.refresh(leg)
    return TransferOut(
        transfer_id=transfer_id, outgoing=to_out(legs[0], user, rates), incoming=to_out(legs[1], user, rates)
    )


@router.delete("/{transfer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transfer(transfer_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    found = db.scalar(
        select(Transaction.id).where(Transaction.user_id == user.id, Transaction.transfer_id == transfer_id)
    )
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Перевод не найден")
    db.execute(delete(Transaction).where(Transaction.user_id == user.id, Transaction.transfer_id == transfer_id))
    db.commit()
