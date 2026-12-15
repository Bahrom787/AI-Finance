import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession, get_owned
from app.models import RecurringRule, Transaction, Wallet
from app.schemas import WalletIn, WalletOut, WalletUpdate
from app.services.analytics import wallet_balances
from app.services.currency import load_rates

router = APIRouter(prefix="/wallets", tags=["wallets"])


def _out(row: dict) -> WalletOut:
    return WalletOut.model_validate(row["wallet"]).model_copy(
        update={k: row[k] for k in ("balance", "balance_base", "transactions_count")}
    )


@router.get("", response_model=list[WalletOut])
def list_wallets(user: CurrentUser, db: DbSession, include_archived: bool = False) -> list[WalletOut]:
    return [_out(r) for r in wallet_balances(db, user, load_rates(db, user), include_archived)]


@router.post("", response_model=WalletOut, status_code=status.HTTP_201_CREATED)
def create_wallet(data: WalletIn, user: CurrentUser, db: DbSession) -> WalletOut:
    if (db.scalar(select(func.count()).select_from(Wallet).where(Wallet.user_id == user.id)) or 0) >= 30:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Достигнут лимит кошельков (30)")
    wallet = Wallet(user_id=user.id, **data.model_dump())
    db.add(wallet)
    db.commit()
    return _single(user, db, wallet.id)


def _single(user: CurrentUser, db: DbSession, wallet_id: uuid.UUID) -> WalletOut:
    rows = wallet_balances(db, user, load_rates(db, user), include_archived=True)
    return _out(next(r for r in rows if r["wallet"].id == wallet_id))


@router.patch("/{wallet_id}", response_model=WalletOut)
def update_wallet(wallet_id: uuid.UUID, data: WalletUpdate, user: CurrentUser, db: DbSession) -> WalletOut:
    wallet = get_owned(db, Wallet, wallet_id, user)
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(wallet, field, value)
    db.commit()
    return _single(user, db, wallet.id)


@router.delete("/{wallet_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_wallet(wallet_id: uuid.UUID, user: CurrentUser, db: DbSession, force: bool = False) -> None:
    """Deleting a wallet removes its transactions; without ``force`` this is refused if any exist."""
    wallet = get_owned(db, Wallet, wallet_id, user)
    used = db.scalar(select(func.count()).select_from(Transaction).where(Transaction.wallet_id == wallet.id))
    rules = db.scalar(select(func.count()).select_from(RecurringRule).where(RecurringRule.wallet_id == wallet.id))
    if (used or rules) and not force:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"В кошельке {used} операций и {rules} повторяющихся платежей. Архивируйте его или удалите принудительно.",
        )
    db.delete(wallet)
    db.commit()
