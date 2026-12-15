import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession, get_owned
from app.models import Category
from app.schemas import CategoryIn, CategoryOut, CategoryUpdate

router = APIRouter(prefix="/categories", tags=["categories"])
DUPLICATE = "Категория с таким названием уже существует"


@router.get("", response_model=list[CategoryOut])
def list_categories(user: CurrentUser, db: DbSession) -> list[Category]:
    return list(db.scalars(select(Category).where(Category.user_id == user.id).order_by(Category.kind, Category.name)))


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(data: CategoryIn, user: CurrentUser, db: DbSession) -> Category:
    if (db.scalar(select(func.count()).select_from(Category).where(Category.user_id == user.id)) or 0) >= 100:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Достигнут лимит категорий (100)")
    category = Category(user_id=user.id, **data.model_dump())
    db.add(category)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, DUPLICATE) from None
    return category


@router.patch("/{category_id}", response_model=CategoryOut)
def update_category(category_id: uuid.UUID, data: CategoryUpdate, user: CurrentUser, db: DbSession) -> Category:
    category = get_owned(db, Category, category_id, user)
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(category, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, DUPLICATE) from None
    return category


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    """Transactions keep existing and become uncategorised (FK ON DELETE SET NULL)."""
    db.delete(get_owned(db, Category, category_id, user))
    db.commit()
