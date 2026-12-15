"""Default data created for every new account."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import Category, User
from app.services.currency import ensure_default_rates

# (name, icon (lucide), color)
DEFAULT_EXPENSE_CATEGORIES: list[tuple[str, str, str]] = [
    ("Продукты", "shopping-cart", "#22c55e"),
    ("Кафе и рестораны", "utensils", "#f97316"),
    ("Транспорт", "car", "#3b82f6"),
    ("Жильё и ЖКУ", "home", "#8b5cf6"),
    ("Связь и интернет", "wifi", "#06b6d4"),
    ("Подписки", "repeat", "#ec4899"),
    ("Здоровье", "heart-pulse", "#ef4444"),
    ("Одежда", "shirt", "#a855f7"),
    ("Развлечения", "gamepad-2", "#eab308"),
    ("Образование", "graduation-cap", "#14b8a6"),
    ("Электроника", "laptop", "#6366f1"),
    ("Подарки", "gift", "#f43f5e"),
    ("Прочее", "ellipsis", "#64748b"),
]

DEFAULT_INCOME_CATEGORIES: list[tuple[str, str, str]] = [
    ("Зарплата", "briefcase", "#10b981"),
    ("Фриланс", "laptop", "#0ea5e9"),
    ("Кэшбэк и проценты", "percent", "#84cc16"),
    ("Подарки", "gift", "#f43f5e"),
    ("Прочие доходы", "plus-circle", "#64748b"),
]


def create_defaults(db: Session, user: User) -> None:
    for name, icon, color in DEFAULT_EXPENSE_CATEGORIES:
        db.add(Category(user_id=user.id, name=name, kind="expense", icon=icon, color=color))
    for name, icon, color in DEFAULT_INCOME_CATEGORIES:
        db.add(Category(user_id=user.id, name=name, kind="income", icon=icon, color=color))
    ensure_default_rates(db, user)
