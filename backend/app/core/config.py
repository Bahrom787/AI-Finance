"""Application settings loaded from environment variables (see .env.example)."""

from functools import lru_cache

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Smart Finance API"
    environment: str = Field(default="development", pattern="^(development|test|production)$")

    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/smart_finance"
    # Direct (non-pooled) connection for migrations; Neon on Vercel provides DATABASE_URL_UNPOOLED.
    database_url_unpooled: str = ""
    # Run `alembic upgrade head` when the app starts (serverless platforms have no release step).
    auto_migrate: bool = False

    # Security
    jwt_secret: str = Field(default="change-me-in-development-only-32chars!!", min_length=32)
    jwt_algorithm: str = "HS256"
    session_ttl_minutes: int = 60 * 24 * 7
    cookie_name: str = "sf_session"
    cookie_secure: bool = False
    # Trust X-Forwarded-For only when the API sits behind our own Next.js proxy / load balancer.
    trust_proxy: bool = True

    # Rate limits (requests per window)
    rate_limit_auth_per_minute: int = 10
    rate_limit_ai_per_minute: int = 15
    rate_limit_default_per_minute: int = 300
    rate_limit_demo_per_hour: int = 10
    # Global caps that hold even if client IPs are spoofed or shared.
    rate_limit_demo_global_per_hour: int = 300
    rate_limit_login_per_account_per_minute: int = 5

    # OpenRouter
    openrouter_api_key: str = ""
    openrouter_model: str = "openrouter/auto"
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    openrouter_timeout_seconds: float = 60.0
    app_public_url: str = "http://localhost:3000"

    # Import limits
    max_csv_bytes: int = 2 * 1024 * 1024
    max_csv_rows: int = 5000

    @field_validator("database_url", "database_url_unpooled")
    @classmethod
    def _psycopg_driver(cls, value: str) -> str:
        """Hosting providers hand out postgres:// or postgresql:// URLs; SQLAlchemy needs the psycopg driver."""
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix) :]
        return value

    @field_validator("jwt_secret")
    @classmethod
    def _no_default_secret_in_prod(cls, value: str, info):  # type: ignore[no-untyped-def]
        env = info.data.get("environment")
        if env == "production" and value.startswith("change-me"):
            raise ValueError("JWT_SECRET must be set to a strong random value in production")
        return value

    @property
    def ai_enabled(self) -> bool:
        return bool(self.openrouter_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
