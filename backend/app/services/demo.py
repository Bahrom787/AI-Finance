"""Demo data generator. Everything created here belongs to an account flagged ``is_demo``,
and the UI labels such accounts with a visible "Demo data" badge."""

from __future__ import annotations

import random
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Budget, Category, Goal, RecurringRule, Transaction, User, Wallet
from app.services.periods import add_months, current_month
from app.services.recurring import process_due

# (category, merchants, monthly count range, amount range in UZS)
_EXPENSE_PATTERNS: list[tuple[str, list[str], tuple[int, int], tuple[int, int]]] = [
    ("Продукты", ["Korzinka", "Makro", "Havas", "Carrefour Samarqand Darvoza"], (8, 12), (80_000, 450_000)),
    ("Кафе и рестораны", ["Evos", "Bon!", "Les Ailes", "Chaikhana №1", "Coffee Lab"], (5, 9), (45_000, 220_000)),
    ("Транспорт", ["Yandex Go", "Метро Ташкент", "UzAuto заправка"], (6, 10), (15_000, 180_000)),
    ("Здоровье", ["Аптека Dori-Darmon", "Клиника Akfa Medline"], (0, 2), (60_000, 400_000)),
    ("Одежда", ["LC Waikiki", "Zara Tashkent City Mall"], (0, 2), (250_000, 900_000)),
    ("Развлечения", ["Кинотеатр Magic Cinema", "Боулинг", "Steam"], (1, 3), (60_000, 300_000)),
]


def _rand_amount(rng: random.Random, low: int, high: int) -> Decimal:
    return Decimal(rng.randrange(low, high, 1000))


def seed_demo_account(db: Session, user: User, today: date | None = None, months: int = 6) -> None:
    """Fill a fresh account (defaults already created) with ~6 months of realistic data."""
    today = today or date.today()
    rng = random.Random(42)
    cats = {(c.kind, c.name): c for c in db.scalars(select(Category).where(Category.user_id == user.id))}

    def cat(name: str, kind: str = "expense") -> Category:
        return cats[(kind, name)]

    main = Wallet(
        user_id=user.id,
        name="Uzcard основная",
        type="card",
        currency="UZS",
        initial_balance=Decimal("4500000"),
        color="#6366f1",
    )
    cash = Wallet(
        user_id=user.id,
        name="Наличные",
        type="cash",
        currency="UZS",
        initial_balance=Decimal("3500000"),
        color="#10b981",
    )
    visa = Wallet(
        user_id=user.id, name="Visa USD", type="card", currency="USD", initial_balance=Decimal("850"), color="#0ea5e9"
    )
    savings = Wallet(
        user_id=user.id,
        name="Накопления EUR",
        type="savings",
        currency="EUR",
        initial_balance=Decimal("2300"),
        color="#f59e0b",
    )
    db.add_all([main, cash, visa, savings])
    db.flush()

    start = add_months(current_month(today), -(months - 1))

    # Recurring rules generate their own history via process_due below.
    rules = [
        RecurringRule(
            user_id=user.id,
            wallet_id=main.id,
            category_id=cat("Зарплата", "income").id,
            name="Зарплата",
            kind="income",
            amount=Decimal("14500000"),
            frequency="monthly",
            start_date=start.replace(day=5),
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=main.id,
            category_id=cat("Жильё и ЖКУ").id,
            name="Аренда квартиры",
            kind="expense",
            amount=Decimal("4200000"),
            frequency="monthly",
            start_date=start.replace(day=1),
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=main.id,
            category_id=cat("Жильё и ЖКУ").id,
            name="Коммунальные услуги",
            kind="expense",
            amount=Decimal("380000"),
            frequency="monthly",
            start_date=start.replace(day=12),
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=main.id,
            category_id=cat("Связь и интернет").id,
            name="Beeline + домашний интернет",
            kind="expense",
            amount=Decimal("210000"),
            frequency="monthly",
            start_date=start.replace(day=3),
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=visa.id,
            category_id=cat("Подписки").id,
            name="Netflix",
            kind="expense",
            amount=Decimal("9.99"),
            frequency="monthly",
            start_date=start.replace(day=18),
            is_subscription=True,
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=visa.id,
            category_id=cat("Подписки").id,
            name="Spotify Premium",
            kind="expense",
            amount=Decimal("5.99"),
            frequency="monthly",
            start_date=start.replace(day=9),
            is_subscription=True,
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=visa.id,
            category_id=cat("Подписки").id,
            name="iCloud+ 200 ГБ",
            kind="expense",
            amount=Decimal("2.99"),
            frequency="monthly",
            start_date=start.replace(day=22),
            is_subscription=True,
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=visa.id,
            category_id=cat("Образование").id,
            name="Coursera Plus",
            kind="expense",
            amount=Decimal("399"),
            frequency="yearly",
            start_date=add_months(today, 1).replace(day=10),
            is_subscription=True,
        ),
        RecurringRule(
            user_id=user.id,
            wallet_id=main.id,
            category_id=cat("Подписки").id,
            name="Яндекс Плюс",
            kind="expense",
            amount=Decimal("39000"),
            frequency="monthly",
            start_date=current_month(today).replace(day=min(27, max(1, today.day - 2))),
            is_subscription=True,
            auto_post=False,
        ),
    ]
    db.add_all(rules)
    db.flush()

    txns: list[Transaction] = []
    for m in range(months):
        month_start = add_months(start, m)
        last_day = min(today, add_months(month_start, 1) - timedelta(days=1))
        span = (last_day - month_start).days + 1
        is_current = month_start == current_month(today)
        for name, merchants, (lo, hi), (amin, amax) in _EXPENSE_PATTERNS:
            count = rng.randint(lo, hi)
            if is_current:
                count = max(0, round(count * span / 30))
            # Current month: deliberately inflated cafe spending so anomaly detection has something real to find.
            boost = Decimal("2.3") if is_current and name == "Кафе и рестораны" else Decimal(1)
            for _ in range(count):
                txns.append(
                    Transaction(
                        user_id=user.id,
                        # Cash is used only for small everyday spending.
                        wallet_id=cash.id
                        if name in {"Кафе и рестораны", "Транспорт"} and rng.random() < 0.3
                        else main.id,
                        category_id=cat(name).id,
                        kind="expense",
                        amount=(_rand_amount(rng, amin, amax) * boost).quantize(Decimal("1")),
                        date=month_start + timedelta(days=rng.randrange(span)),
                        description=rng.choice(merchants),
                        source="demo",
                    )
                )
        if m % 2 == 1:
            txns.append(
                Transaction(
                    user_id=user.id,
                    wallet_id=visa.id,
                    category_id=cat("Фриланс", "income").id,
                    kind="income",
                    amount=Decimal(rng.randrange(300, 900)),
                    date=month_start + timedelta(days=min(span - 1, 20)),
                    description="Upwork — веб-проект",
                    source="demo",
                )
            )
        txns.append(
            Transaction(
                user_id=user.id,
                wallet_id=main.id,
                category_id=cat("Кэшбэк и проценты", "income").id,
                kind="income",
                amount=Decimal(rng.randrange(40_000, 120_000, 1000)),
                date=month_start + timedelta(days=min(span - 1, 27)),
                description="Кэшбэк Uzcard",
                source="demo",
            )
        )

    # A big one-off purchase this month (shows up as "large transaction" + new category).
    txns.append(
        Transaction(
            user_id=user.id,
            wallet_id=main.id,
            category_id=cat("Электроника").id,
            kind="expense",
            amount=Decimal("6900000"),
            date=max(current_month(today), today - timedelta(days=3)),
            description="Mediapark — ноутбук",
            source="demo",
        )
    )
    # Uncategorised imports so AI categorisation has real work to do.
    for days_ago, desc, amount in [
        (1, "KORZINKA FILIAL 14 TASHKENT", 186_000),
        (2, "YANDEX.GO RIDE", 32_000),
        (4, "EVOS CHILONZOR", 94_000),
        (6, "APTEKA 24/7 NAVOIY", 57_000),
    ]:
        txns.append(
            Transaction(
                user_id=user.id,
                wallet_id=main.id,
                category_id=None,
                kind="expense",
                amount=Decimal(amount),
                date=max(current_month(today), today - timedelta(days=days_ago)),
                description=desc,
                source="demo",
            )
        )
    db.add_all(txns)

    # Budgets for the previous and current month (base currency = UZS).
    for month in (add_months(current_month(today), -1), current_month(today)):
        db.add(Budget(user_id=user.id, month=month, category_id=None, amount=Decimal("13000000")))
        for name, limit in [
            ("Продукты", 3_400_000),
            ("Кафе и рестораны", 1_000_000),
            ("Транспорт", 1_100_000),
            ("Развлечения", 700_000),
        ]:
            db.add(Budget(user_id=user.id, month=month, category_id=cat(name).id, amount=Decimal(limit)))

    db.add_all(
        [
            Goal(
                user_id=user.id,
                name="Подушка безопасности",
                target_amount=Decimal("60000000"),
                saved_amount=Decimal("21500000"),
                currency="UZS",
                deadline=add_months(today, 8),
                icon="shield",
                color="#10b981",
            ),
            Goal(
                user_id=user.id,
                name="Отпуск в Стамбуле",
                target_amount=Decimal("1500"),
                saved_amount=Decimal("640"),
                currency="USD",
                deadline=add_months(today, 5),
                icon="plane",
                color="#0ea5e9",
            ),
            Goal(
                user_id=user.id,
                name="Новый ноутбук для работы",
                target_amount=Decimal("1200"),
                saved_amount=Decimal("300"),
                currency="EUR",
                deadline=None,
                icon="laptop",
                color="#8b5cf6",
            ),
        ]
    )
    db.commit()
    process_due(db, user, today)
