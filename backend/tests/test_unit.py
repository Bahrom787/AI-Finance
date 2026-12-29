"""Pure unit tests (no HTTP)."""

from __future__ import annotations

import tomllib
import uuid
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.core.rate_limit import SlidingWindowLimiter
from app.core.security import create_session_token, decode_session_token, hash_password, verify_password
from app.db import migrate
from app.schemas import CsvMapping
from app.services.ai.openrouter import AIError, parse_json_object
from app.services.analytics import Flow, projected_spend, savings_rate
from app.services.anomalies import detect
from app.services.csv_import import (
    CsvError,
    guess_mapping,
    parse_amount,
    parse_date,
    parse_rows,
    read_table,
    row_hashes,
)
from app.services.currency import convert
from app.services.periods import add_months, month_bounds
from app.services.recurring import monthly_cost, next_date, occurrence, occurrences_between

RATES = {"UZS": Decimal(1), "USD": Decimal(12800), "EUR": Decimal(13900), "RUB": Decimal(140)}


def rule(**kw):  # lightweight stand-in for RecurringRule
    defaults = dict(
        start_date=date(2026, 1, 31),
        frequency="monthly",
        interval_count=1,
        end_date=None,
        last_posted_date=None,
        active=True,
        amount=Decimal("10"),
        wallet=SimpleNamespace(currency="USD"),
    )
    return SimpleNamespace(**{**defaults, **kw})


# ------------------------------------------------------------------ periods / recurring
def test_add_months_clamps_and_keeps_anchor() -> None:
    assert add_months(date(2026, 1, 31), 1) == date(2026, 2, 28)
    assert add_months(date(2026, 2, 28), 1, anchor_day=31) == date(2026, 3, 31)
    assert add_months(date(2026, 12, 15), 1) == date(2027, 1, 15)
    assert add_months(date(2026, 1, 15), -1) == date(2025, 12, 15)


def test_month_bounds() -> None:
    assert month_bounds(date(2028, 2, 10)) == (date(2028, 2, 1), date(2028, 2, 29))


def test_monthly_occurrences_do_not_drift() -> None:
    r = rule()
    assert [occurrence(r, n) for n in range(4)] == [
        date(2026, 1, 31),
        date(2026, 2, 28),
        date(2026, 3, 31),
        date(2026, 4, 30),
    ]


def test_occurrences_respect_end_date_and_interval() -> None:
    r = rule(start_date=date(2026, 1, 1), frequency="weekly", interval_count=2, end_date=date(2026, 2, 1))
    assert list(occurrences_between(r, date(2026, 1, 1), date(2026, 12, 31))) == [
        date(2026, 1, 1),
        date(2026, 1, 15),
        date(2026, 1, 29),
    ]


def test_next_date_after_last_posted() -> None:
    r = rule(start_date=date(2026, 1, 10), last_posted_date=date(2026, 3, 10))
    assert next_date(r, date(2026, 3, 1)) == date(2026, 4, 10)
    assert next_date(rule(active=False)) is None


def test_monthly_cost_converts_yearly() -> None:
    assert monthly_cost(rule(frequency="yearly", amount=Decimal("120")), "UZS", RATES) == Decimal("128000.00")


# ------------------------------------------------------------------ currency / analytics
def test_convert_via_uzs_pivot() -> None:
    assert convert(Decimal("100"), "USD", "UZS", RATES) == Decimal("1280000.00")
    assert convert(Decimal("1390"), "EUR", "USD", RATES) == Decimal("1509.45")
    assert convert(Decimal("5"), "RUB", "RUB", RATES) == Decimal("5.00")


def test_savings_rate() -> None:
    assert savings_rate(Decimal(100), Decimal(75)) == 25.0
    assert savings_rate(Decimal(0), Decimal(10)) is None


def test_projected_spend_counts_fixed_payments_once() -> None:
    month = date(2026, 4, 1)  # 30 days
    # 10 days elapsed, 1000 fixed (rent) + 500 variable -> 1000 + 50*30 = 2500
    assert projected_spend(Decimal(1500), month, date(2026, 4, 10), fixed=Decimal(1000)) == Decimal("2500.00")
    assert projected_spend(Decimal(900), month, date(2026, 5, 2)) == Decimal(900)


def _flow(day: date, amount: int, cat: uuid.UUID | None, kind: str = "expense") -> Flow:
    return Flow(uuid.uuid4(), day, kind, Decimal(amount), cat, "x")


def test_detect_category_spike_and_income_drop() -> None:
    food, fun = uuid.uuid4(), uuid.uuid4()
    cats = {food: SimpleNamespace(name="Продукты"), fun: SimpleNamespace(name="Развлечения")}
    baseline = []
    for m in (1, 2, 3):
        baseline += [
            _flow(date(2026, m, 5), 1000, food),
            _flow(date(2026, m, 6), 200, fun),
            _flow(date(2026, m, 1), 5000, None, "income"),
        ]
    current = [
        _flow(date(2026, 4, 5), 1000, food),
        _flow(date(2026, 4, 6), 600, fun),
        _flow(date(2026, 4, 1), 2000, None, "income"),
    ]
    findings = detect(current, baseline, cats, date(2026, 4, 1), date(2026, 5, 3), "UZS")
    types = {f["type"]: f for f in findings}
    assert types["category_spike"]["severity"] == "critical"
    assert types["category_spike"]["category_id"] == fun
    assert "income_drop" in types
    assert all(f["category_id"] != food for f in findings if f["type"] == "category_spike")


def test_detect_is_quiet_for_stable_spending() -> None:
    food = uuid.uuid4()
    baseline = [_flow(date(2026, m, 5), 1000, food) for m in (1, 2, 3)]
    assert (
        detect(
            [_flow(date(2026, 4, 5), 1050, food)],
            baseline,
            {food: SimpleNamespace(name="F")},
            date(2026, 4, 1),
            date(2026, 4, 20),
            "UZS",
        )
        == []
    )


# ------------------------------------------------------------------ CSV
@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("1 234,56", Decimal("1234.56")),
        ("1,234.56", Decimal("1234.56")),
        ("-150000", Decimal("-150000")),
        ("(99.90)", Decimal("-99.90")),
        ("12,5", Decimal("12.5")),
        ("1.234,00", Decimal("1234.00")),
        ("100 000 UZS", Decimal("100000")),
        ("", None),
    ],
)
def test_parse_amount(raw: str, expected: Decimal | None) -> None:
    assert parse_amount(raw) == expected


def test_parse_amount_rejects_garbage() -> None:
    with pytest.raises(CsvError):
        parse_amount("abc")


def test_parse_date_formats() -> None:
    assert parse_date("15.12.2026") == date(2026, 12, 15)
    assert parse_date("2026-12-15 10:30:00") == date(2026, 12, 15)
    with pytest.raises(CsvError):
        parse_date("32.13.2026")


def test_read_and_parse_semicolon_statement_with_debit_credit() -> None:
    text = "Дата;Описание;Расход;Приход\n01.12.2026;Korzinka;150 000,00;\n02.12.2026;Зарплата;;14 500 000\n03.12.2026;Bad;x;\n"
    delimiter, headers, body = read_table(text, 100)
    assert delimiter == ";"
    mapping = guess_mapping(headers)
    assert mapping == CsvMapping(date="Дата", description="Описание", debit="Расход", credit="Приход")
    rows = parse_rows(headers, body, mapping)
    assert (rows[0].kind, rows[0].amount) == ("expense", Decimal("150000.00"))
    assert (rows[1].kind, rows[1].amount) == ("income", Decimal("14500000.00"))
    assert rows[2].error and rows[2].line == 4


def test_row_hashes_distinguish_identical_rows_but_are_stable() -> None:
    text = "date,amount,description\n2026-12-01,-10,Coffee\n2026-12-01,-10,Coffee\n"
    _, headers, body = read_table(text, 10)
    rows = parse_rows(headers, body, CsvMapping(date="date", amount="amount", description="description"))
    uid, wid = uuid.uuid4(), uuid.uuid4()
    first = row_hashes(uid, wid, rows)
    assert len(set(first)) == 2
    assert first == row_hashes(uid, wid, rows)


def test_read_table_limits() -> None:
    with pytest.raises(CsvError):
        read_table("only-header\n", 10)
    with pytest.raises(CsvError):
        read_table("a,b\n1,2\n3,4\n", 1)


# ------------------------------------------------------------------ security / infra
def test_password_hashing() -> None:
    h = hash_password("Secret123")
    assert verify_password("Secret123", h)
    assert not verify_password("wrong", h)
    assert not verify_password("Secret123", None)


def test_session_token_roundtrip_and_tamper() -> None:
    uid = uuid.uuid4()
    token = create_session_token(uid, 3)
    payload = decode_session_token(token)
    assert payload and payload["sub"] == str(uid) and payload["ver"] == 3
    assert decode_session_token(token[:-2] + "xx") is None
    assert decode_session_token("garbage") is None


def test_rate_limiter_window() -> None:
    limiter = SlidingWindowLimiter()
    assert all(limiter.hit("k", 3, 60)[0] for _ in range(3))
    allowed, retry = limiter.hit("k", 3, 60)
    assert not allowed and retry > 0
    assert limiter.hit("other", 3, 60)[0]


def test_parse_json_object_handles_fences() -> None:
    assert parse_json_object('```json\n{"items": []}\n```') == {"items": []}
    assert parse_json_object('Вот ответ: {"a": 1} спасибо') == {"a": 1}
    with pytest.raises(AIError):
        parse_json_object("no json here")


# ------------------------------------------------------------------ review regressions
def test_occurrence_jump_matches_naive_walk() -> None:
    """occurrences_between starts from an O(1) estimate; it must equal a walk from occurrence 0."""
    import random

    rng = random.Random(7)
    for _ in range(300):
        r = rule(
            start_date=date(2001, 1, 1) + timedelta(days=rng.randrange(0, 9000)),
            frequency=rng.choice(["daily", "weekly", "monthly", "yearly"]),
            interval_count=rng.randint(1, 12),
        )
        window_start = r.start_date + timedelta(days=rng.randrange(-30, 3000))
        window_end = window_start + timedelta(days=rng.randrange(0, 400))
        naive = []
        n = 0
        while (d := occurrence(r, n)) <= window_end:
            if d >= window_start:
                naive.append(d)
            n += 1
        assert list(occurrences_between(r, window_start, window_end)) == naive


def test_rate_limiter_memory_is_bounded() -> None:
    limiter = SlidingWindowLimiter(max_keys=100)
    for i in range(1000):
        limiter.hit(f"spoofed-{i}", 5, 60)
    assert len(limiter._hits) == 100


def test_database_url_gets_psycopg_driver() -> None:
    from app.core.config import Settings

    for raw in ("postgres://u:p@h/db?sslmode=require", "postgresql://u:p@h/db?sslmode=require"):
        assert Settings(database_url=raw).database_url == "postgresql+psycopg://u:p@h/db?sslmode=require"
    assert Settings(database_url="postgresql+psycopg://u:p@h/db").database_url == "postgresql+psycopg://u:p@h/db"


@pytest.mark.parametrize(
    ("env", "runs"),
    [
        ({}, True),  # Docker, local start
        ({"VERCEL": "1", "VERCEL_ENV": "production"}, True),
        ({"VERCEL": "1", "VERCEL_ENV": "preview"}, False),
        ({"AWS_LAMBDA_FUNCTION_NAME": "fn"}, False),  # Vercel with system variables switched off
    ],
)
def test_auto_migrate_never_runs_in_a_vercel_preview(monkeypatch, env, runs):
    for name in ("VERCEL", "VERCEL_ENV", "AWS_LAMBDA_FUNCTION_NAME"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    calls: list[bool] = []
    monkeypatch.setattr(migrate, "get_settings", lambda: SimpleNamespace(auto_migrate=True))
    monkeypatch.setattr(migrate, "run_migrations", lambda: calls.append(True))
    migrate.run_migrations_if_enabled()
    assert bool(calls) is runs


def test_vercel_and_docker_install_the_same_dependencies():
    root = Path(__file__).resolve().parents[1]
    listed = [line.strip() for line in (root / "requirements.txt").read_text().splitlines() if line.strip()]
    assert tomllib.loads((root / "pyproject.toml").read_text())["project"]["dependencies"] == listed
