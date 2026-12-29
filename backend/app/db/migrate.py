"""Apply Alembic migrations at startup (opt-in via AUTO_MIGRATE=true).

Serverless platforms such as Vercel have no separate release step, so the first cold start of a new
deployment upgrades the schema. A PostgreSQL advisory lock serialises concurrent cold starts, and an
up-to-date database costs a single query.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import get_settings

log = logging.getLogger(__name__)
_LOCK_ID = 7_270_011  # arbitrary, constant per application
_ROOT = Path(__file__).resolve().parents[2]


def run_migrations() -> None:
    settings = get_settings()
    # Advisory locks need a real session: use the direct (unpooled) URL when the platform provides one.
    url = settings.database_url_unpooled or settings.database_url
    engine = create_engine(url, poolclass=NullPool, connect_args={"prepare_threshold": None})
    cfg = Config(str(_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(_ROOT / "alembic"))
    with engine.connect() as conn:
        conn.execute(text("SELECT pg_advisory_lock(:id)"), {"id": _LOCK_ID})
        try:
            cfg.attributes["connection"] = conn
            command.upgrade(cfg, "head")
            conn.commit()
        finally:
            conn.execute(text("SELECT pg_advisory_unlock(:id)"), {"id": _LOCK_ID})
            conn.commit()
    engine.dispose()


def _is_vercel_preview() -> bool:
    """True on Vercel anywhere but production, and when Vercel does not say which environment it is.

    Preview deployments of any branch may share the production database, so an unmerged migration must not reach it.
    """
    on_vercel = any(os.environ.get(name) for name in ("VERCEL", "VERCEL_ENV", "AWS_LAMBDA_FUNCTION_NAME"))
    return on_vercel and os.environ.get("VERCEL_ENV") != "production"


def run_migrations_if_enabled() -> None:
    if not get_settings().auto_migrate:
        return
    if _is_vercel_preview():
        log.warning("AUTO_MIGRATE: skipped, migrations run only in the Vercel production environment")
        return
    log.info("AUTO_MIGRATE: applying database migrations")
    run_migrations()
