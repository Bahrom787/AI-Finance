"""Test fixtures. Integration tests run against a real PostgreSQL database
(TEST_DATABASE_URL, default: local ``smart_finance_test``) migrated with Alembic."""

from __future__ import annotations

import os
from collections.abc import Callable, Iterator

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:postgres@localhost:5432/smart_finance_test"
)
os.environ["ENVIRONMENT"] = "test"
os.environ["OPENROUTER_API_KEY"] = ""

import pytest
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from alembic import command
from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.db.session import SessionLocal, engine
from app.main import app

CSRF = {"X-Requested-With": "smart-finance"}


@pytest.fixture(scope="session", autouse=True)
def _migrate() -> Iterator[None]:
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
    cfg = Config(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(os.path.dirname(__file__), "..", "alembic"))
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
def _clean() -> Iterator[None]:
    limiter.reset()
    yield
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE users CASCADE"))


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def make_client() -> Callable[..., TestClient]:
    def _make(email: str = "user@example.com", password: str = "Secret123", register: bool = True) -> TestClient:
        client = TestClient(app, headers=CSRF)
        if register:
            r = client.post("/api/auth/register", json={"email": email, "name": "Test", "password": password})
            assert r.status_code == 201, r.text
        return client

    return _make


@pytest.fixture
def client(make_client) -> TestClient:  # type: ignore[no-untyped-def]
    return make_client()


@pytest.fixture
def settings():
    return get_settings()
