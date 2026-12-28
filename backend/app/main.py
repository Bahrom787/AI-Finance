"""FastAPI application factory."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.api.routes import (
    ai,
    analytics,
    auth,
    categories,
    data_io,
    planning,
    recurring,
    transactions,
    transfers,
    wallets,
)
from app.core.config import get_settings
from app.db.migrate import run_migrations_if_enabled
from app.db.session import engine
from app.services.ai.openrouter import AIError

log = logging.getLogger("smart_finance")
settings = get_settings()

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
CSRF_HEADER = "x-requested-with"
CSRF_VALUE = "smart-finance"


class SecurityMiddleware(BaseHTTPMiddleware):
    """CSRF defence + security headers.

    Session cookies are SameSite=Lax; additionally every state-changing request must carry a
    custom header, which browsers never attach to cross-site form posts and which cross-origin
    scripts cannot set without a CORS pre-flight (that we never allow).
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        # API clients that send a Bearer token (and no session cookie) cannot be CSRF'd: browsers never attach
        # Bearer tokens automatically. Anything else (incl. cached Basic auth) must carry the CSRF header.
        auth = request.headers.get("authorization", "")
        bearer_only = (
            auth.lower().startswith("bearer ") and len(auth) > 7 and settings.cookie_name not in request.cookies
        )
        if (
            request.method in UNSAFE_METHODS
            and request.url.path.startswith("/api/")
            and not bearer_only
            and request.headers.get(CSRF_HEADER) != CSRF_VALUE
        ):
            return JSONResponse({"detail": "CSRF-проверка не пройдена"}, status_code=403)
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Cache-Control", "no-store")
        return response


def create_app() -> FastAPI:
    settings = get_settings()
    run_migrations_if_enabled()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    app.add_middleware(SecurityMiddleware)

    @app.exception_handler(AIError)
    async def _ai_error(_: Request, exc: AIError) -> JSONResponse:
        return JSONResponse({"detail": exc.message, "code": exc.code}, status_code=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Compact, client-friendly validation errors (no echo of submitted values).
        errors = [
            {"field": ".".join(str(p) for p in e["loc"][1:]), "message": str(e["msg"]).removeprefix("Value error, ")}
            for e in exc.errors()
        ]
        message = errors[0]["message"] if errors else "Некорректные данные"
        return JSONResponse({"detail": message, "errors": errors}, status_code=422)

    for module in (auth, wallets, categories, transactions, transfers, planning, recurring, analytics, data_io, ai):
        app.include_router(module.router, prefix="/api")

    @app.get("/api/health", tags=["system"])
    def health() -> dict[str, str]:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "ok", "ai": "enabled" if settings.ai_enabled else "disabled"}

    return app


app = create_app()
