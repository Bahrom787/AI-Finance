"""CLI: create (or recreate) the shared demo account.

python -m app.seed            # create if missing
python -m app.seed --reset    # delete and recreate with fresh demo data
python -m app.seed --purge-sandboxes 24   # delete "Try demo" sandboxes older than 24 h
"""

from __future__ import annotations

import argparse
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import User
from app.services.defaults import create_defaults
from app.services.demo import seed_demo_account

DEMO_EMAIL = "demo@smartfinance.app"
DEMO_PASSWORD = "DemoFinance2026"  # noqa: S105 - documented in README; account is flagged is_demo


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true")
    parser.add_argument("--purge-sandboxes", type=int, metavar="HOURS")
    args = parser.parse_args()

    with SessionLocal() as db:
        if args.purge_sandboxes is not None:
            cutoff = datetime.now(UTC) - timedelta(hours=args.purge_sandboxes)
            result = db.execute(
                delete(User).where(
                    User.is_demo.is_(True), User.email.like("demo-%@demo.smartfinance.local"), User.created_at < cutoff
                )
            )
            db.commit()
            print(f"Deleted {result.rowcount} demo sandboxes")  # type: ignore[attr-defined]
            return

        existing = db.scalar(select(User).where(User.email == DEMO_EMAIL))
        if existing and not args.reset:
            print(f"Demo account already exists: {DEMO_EMAIL}")
            return
        if existing:
            db.delete(existing)
            db.commit()
        user = User(
            email=DEMO_EMAIL,
            name="Демо-пользователь",
            password_hash=hash_password(DEMO_PASSWORD),
            base_currency="UZS",
            is_demo=True,
        )
        db.add(user)
        db.flush()
        create_defaults(db, user)
        db.commit()
        seed_demo_account(db, user)
        print(f"Demo account ready: {DEMO_EMAIL} / {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
