import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbSession
from app.core.config import get_settings
from app.core.rate_limit import client_ip, enforce, limit_by_ip
from app.core.security import create_session_token, hash_password, verify_password
from app.models import User
from app.schemas import LoginIn, PasswordChangeIn, RegisterIn, UserOut, UserUpdate
from app.services.defaults import create_defaults
from app.services.demo import seed_demo_account

settings = get_settings()
router = APIRouter(prefix="/auth", tags=["auth"])
auth_limit = Depends(limit_by_ip("auth", settings.rate_limit_auth_per_minute))


def _set_session(response: Response, user: User) -> None:
    response.set_cookie(
        settings.cookie_name,
        create_session_token(user.id, user.token_version),
        max_age=settings.session_ttl_minutes * 60,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED, dependencies=[auth_limit])
def register(data: RegisterIn, response: Response, db: DbSession) -> User:
    if db.scalar(select(User.id).where(User.email == data.email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким e-mail уже существует")
    user = User(
        email=data.email, name=data.name, password_hash=hash_password(data.password), base_currency=data.base_currency
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким e-mail уже существует") from None
    create_defaults(db, user)
    db.commit()
    _set_session(response, user)
    return user


@router.post("/login", response_model=UserOut, dependencies=[auth_limit])
def login(data: LoginIn, response: Response, db: DbSession) -> User:
    # Per-account throttle: stops password guessing even when the attacker rotates IP addresses.
    enforce(f"login-account:{data.email.lower()}", settings.rate_limit_login_per_account_per_minute)
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not verify_password(data.password, user.password_hash if user else None) or user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный e-mail или пароль")
    _set_session(response, user)
    return user


@router.post("/demo", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def start_demo(request: Request, response: Response, db: DbSession) -> User:
    """Create an isolated sandbox account with clearly labelled demo data."""
    enforce(f"demo:{client_ip(request)}", settings.rate_limit_demo_per_hour, 3600)
    enforce("demo:global", settings.rate_limit_demo_global_per_hour, 3600)
    user = User(
        email=f"demo-{secrets.token_hex(6)}@demo.smartfinance.local",
        name="Демо-пользователь",
        # Random unguessable password: the sandbox is reachable only through the issued cookie.
        password_hash=hash_password(secrets.token_urlsafe(24)),
        base_currency="UZS",
        is_demo=True,
    )
    db.add(user)
    db.flush()
    create_defaults(db, user)
    db.commit()
    seed_demo_account(db, user)
    _set_session(response, user)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(response: Response) -> None:
    response.delete_cookie(settings.cookie_name, path="/")


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user


@router.patch("/me", response_model=UserOut)
def update_me(data: UserUpdate, user: CurrentUser, db: DbSession) -> User:
    for field, value in data.model_dump(exclude_none=True).items():
        setattr(user, field, value)
    db.commit()
    return user


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT, dependencies=[auth_limit])
def change_password(data: PasswordChangeIn, response: Response, user: CurrentUser, db: DbSession) -> None:
    if user.is_demo:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "В демо-режиме смена пароля недоступна")
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Текущий пароль указан неверно")
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1  # signs out every other session
    db.commit()
    _set_session(response, user)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(response: Response, user: CurrentUser, db: DbSession) -> None:
    if user.is_demo:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Демо-аккаунт нельзя удалить; песочницы очищаются автоматически")
    db.delete(user)
    db.commit()
    response.delete_cookie(settings.cookie_name, path="/")
