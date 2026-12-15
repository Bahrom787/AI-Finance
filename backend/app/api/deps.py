"""Shared FastAPI dependencies: DB session, authentication and ownership checks."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import enforce
from app.core.security import decode_session_token
from app.db.session import Base, get_db
from app.models import User

DbSession = Annotated[Session, Depends(get_db)]


def _extract_token(request: Request) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip() or None
    return request.cookies.get(get_settings().cookie_name)


def get_current_user(request: Request, db: DbSession) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Требуется авторизация",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token = _extract_token(request)
    if not token:
        raise unauthorized
    payload = decode_session_token(token)
    if payload is None:
        raise unauthorized
    try:
        user_id = uuid.UUID(str(payload["sub"]))
    except ValueError:
        raise unauthorized from None
    user = db.get(User, user_id)
    if user is None or user.token_version != payload.get("ver"):
        raise unauthorized
    # Per-user general rate limit (in addition to per-IP limits on sensitive routes).
    enforce(f"user:{user.id}", get_settings().rate_limit_default_per_minute)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_owned[M: Base](db: Session, model: type[M], obj_id: uuid.UUID, user: User) -> M:
    """Load a row that must belong to ``user``; 404 otherwise (never leak existence)."""
    obj = db.scalar(select(model).where(model.id == obj_id, model.user_id == user.id))  # type: ignore[attr-defined,arg-type]
    if obj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Объект не найден")
    return obj
