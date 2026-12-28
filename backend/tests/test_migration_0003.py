"""Migration 0003 on a database that already has data: backup, upgrade, rollback and restore.

A separate database is filled in the old format (revision 0002), so nothing here depends on the
application code that writes the new one. pg_dump and pg_restore are the commands from
docs/MIGRATION_0003.md.
"""

from __future__ import annotations

import os
import shlex
import shutil
import subprocess
import uuid
from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from alembic import command
from app.models import User
from app.services.analytics import monthly_series
from app.services.currency import load_rates

ROOT = Path(__file__).resolve().parents[1]
URL = make_url(os.environ["DATABASE_URL"])
NAME = "smart_finance_migration_test"
OWNER = uuid.UUID(int=1)
# A command to put before pg_dump and pg_restore. Tools newer than the server write settings that it
# does not know, so CI runs the ones from the server's own image.
PG_TOOLS = shlex.split(os.environ.get("PG_TOOLS", ""))
TABLES = ("users", "wallets", "exchange_rates", "transactions")


def _admin(sql: str) -> None:
    engine = create_engine(URL, poolclass=NullPool, isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        conn.execute(text(sql))
    engine.dispose()


def _migrate(engine: Engine, target: str, down: bool = False) -> None:
    cfg = Config(str(ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(ROOT / "alembic"))
    with engine.connect() as conn:
        cfg.attributes["connection"] = conn
        (command.downgrade if down else command.upgrade)(cfg, target)
        conn.commit()


def _rows(engine: Engine) -> dict[str, list[dict]]:
    """Every row of the old tables, without the column that 0003 adds."""
    with engine.connect() as conn:
        return {
            t: list(conn.scalars(text(f"SELECT to_jsonb(t) - 'transfer_id' FROM {t} t ORDER BY t.id"))) for t in TABLES
        }


def _version(engine: Engine) -> str | None:
    with engine.connect() as conn:
        return conn.scalar(text("SELECT version_num FROM alembic_version"))


@pytest.fixture
def old_db(monkeypatch: pytest.MonkeyPatch) -> Iterator[Engine]:
    monkeypatch.delenv("MIGRATION_CONFIRMED", raising=False)
    _admin(f"DROP DATABASE IF EXISTS {NAME} WITH (FORCE)")
    _admin(f"CREATE DATABASE {NAME}")
    engine = create_engine(URL.set(database=NAME), poolclass=NullPool)
    _migrate(engine, "0002")
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO users (id, email, name, password_hash, base_currency, is_demo, token_version, created_at)"
                " VALUES (:u, 'old@example.com', 'Old', 'x', 'UZS', false, 0, '2026-01-01T00:00Z')"
            ),
            {"u": OWNER},
        )
        for n, currency in enumerate(("USD", "EUR"), start=1):
            conn.execute(
                text(
                    "INSERT INTO wallets (id, user_id, name, type, currency, initial_balance, color, archived,"
                    " created_at) VALUES (:w, :u, :c, 'card', :c, 0, '#6366f1', false, '2026-01-01T00:00Z')"
                ),
                {"w": uuid.UUID(int=100 + n), "u": OWNER, "c": currency},
            )
        # The dollar rate was entered on 10 June; the euro still has the starting value.
        for n, (currency, rate, saved) in enumerate(
            (("USD", "12512.345678", "2026-06-10T09:00Z"), ("EUR", "13900", "2026-01-01T00:00Z")), start=1
        ):
            conn.execute(
                text("INSERT INTO exchange_rates VALUES (:i, :u, :c, :r, :s)"),
                {"i": uuid.UUID(int=200 + n), "u": OWNER, "c": currency, "r": Decimal(rate), "s": saved},
            )
        for n, (wallet, kind, amount, day) in enumerate(
            (
                (101, "income", "100.10", "2026-03-05"),
                (101, "expense", "33.33", "2026-07-01"),
                (102, "expense", "0.01", "2026-07-02"),
            ),
            start=1,
        ):
            conn.execute(
                text(
                    "INSERT INTO transactions (id, user_id, wallet_id, kind, amount, date, description, note, source,"
                    " import_hash, ai_categorized, created_at) VALUES (:t, :u, :w, :k, :a, :d, 'row', '', 'csv', :h,"
                    " false, '2026-07-03T00:00Z')"
                ),
                {
                    "t": uuid.UUID(int=300 + n),
                    "u": OWNER,
                    "w": uuid.UUID(int=wallet),
                    "k": kind,
                    "a": Decimal(amount),
                    "d": day,
                    "h": f"hash-{n}",
                },
            )
    yield engine
    engine.dispose()
    _admin(f"DROP DATABASE IF EXISTS {NAME} WITH (FORCE)")


def test_data_without_a_confirmed_backup_is_not_migrated(old_db: Engine) -> None:
    """AUTO_MIGRATE and the Docker image migrate on start: they must not touch a database with data."""
    before = _rows(old_db)
    with pytest.raises(RuntimeError, match="MIGRATION_CONFIRMED=0003"):
        _migrate(old_db, "head")
    assert _version(old_db) == "0002" and _rows(old_db) == before
    with old_db.connect() as conn:
        assert conn.scalar(text("SELECT to_regclass('rate_history')")) is None


def test_upgrade_keeps_rows_and_totals_and_marks_old_rates(old_db: Engine, monkeypatch: pytest.MonkeyPatch) -> None:
    before = _rows(old_db)
    monkeypatch.setenv("MIGRATION_CONFIRMED", "0003")
    _migrate(old_db, "0003")
    assert _rows(old_db) == before
    with old_db.connect() as conn:
        history = conn.execute(
            text("SELECT currency, valid_from, rate_to_uzs, source FROM rate_history ORDER BY currency, valid_from")
        ).all()
    assert [tuple(h) for h in history] == [
        ("EUR", date(1900, 1, 1), Decimal("13900.000000"), "migrated"),
        ("USD", date(1900, 1, 1), Decimal("12512.345678"), "migrated"),
        ("USD", date(2026, 6, 10), Decimal("12512.345678"), "manual"),  # entered by the user that day
    ]
    with Session(old_db) as db:
        user = db.get(User, OWNER)
        assert user is not None
        months = {m["month"]: m for m in monthly_series(db, user, load_rates(db, user), date(2026, 7, 1), 5)}
    # The same sums the old format gave: amount times the only rate, rounded per transaction.
    assert months["2026-03"]["income"] == Decimal("1252485.80")
    assert months["2026-07"]["expense"] == Decimal("417036.48") + Decimal("139.00")
    assert months["2026-03"]["approximate"] is True  # before the rate was entered
    assert months["2026-07"]["approximate"] is True  # because of the euro
    assert months["2026-06"]["approximate"] is False


def test_rollback_and_second_upgrade(old_db: Engine, monkeypatch: pytest.MonkeyPatch) -> None:
    before = _rows(old_db)
    monkeypatch.setenv("MIGRATION_CONFIRMED", "0003")
    _migrate(old_db, "0003")
    _migrate(old_db, "0002", down=True)
    assert _version(old_db) == "0002" and _rows(old_db) == before
    _migrate(old_db, "0003")
    assert _version(old_db) == "0003" and _rows(old_db) == before


@pytest.mark.skipif(not PG_TOOLS and not shutil.which("pg_restore"), reason="needs PostgreSQL client tools")
def test_backup_is_restored_into_an_empty_database(
    old_db: Engine, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    before, dump, restored = _rows(old_db), tmp_path / "backup.dump", f"{NAME}_restored"
    plain = URL.set(drivername="postgresql")
    source = plain.set(database=NAME).render_as_string(hide_password=False)
    target = plain.set(database=restored).render_as_string(hide_password=False)
    with dump.open("wb") as out:
        subprocess.run([*PG_TOOLS, "pg_dump", source, "-Fc"], check=True, stdout=out)
    monkeypatch.setenv("MIGRATION_CONFIRMED", "0003")
    _migrate(old_db, "0003")
    with old_db.begin() as conn:
        conn.execute(text("DELETE FROM transactions"))  # something went wrong after the migration
    _admin(f"DROP DATABASE IF EXISTS {restored} WITH (FORCE)")
    _admin(f"CREATE DATABASE {restored}")
    engine = create_engine(URL.set(database=restored), poolclass=NullPool)
    try:
        with dump.open("rb") as saved:
            subprocess.run(
                [*PG_TOOLS, "pg_restore", "--no-owner", "--exit-on-error", "-d", target], check=True, stdin=saved
            )
        assert _version(engine) == "0002" and _rows(engine) == before
        _migrate(engine, "0003")  # and the restored copy can be migrated again
        assert _rows(engine) == before
    finally:
        engine.dispose()
        _admin(f"DROP DATABASE IF EXISTS {restored} WITH (FORCE)")
