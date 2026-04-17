from pydantic_settings import BaseSettings, SettingsConfigDict
from functools import lru_cache
from typing import Literal


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    APP_ENV: Literal["development", "staging", "production"] = "development"
    APP_NAME: str = "Advanced Time Tracking System"
    APP_VERSION: str = "1.0.0"
    SECRET_KEY: str = "change-this-secret-key"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours (dev)

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://timetrack:timetrack_pass@localhost:5433/timetrack_db"
    SYNC_DATABASE_URL: str = "postgresql+psycopg2://timetrack:timetrack_pass@localhost:5433/timetrack_db"

    # File Storage
    STORAGE_BASE_PATH: str = "./storage"

    # Auth0
    AUTH0_DOMAIN: str = ""
    AUTH0_CLIENT_ID: str = ""
    AUTH0_CLIENT_SECRET: str = ""
    AUTH0_API_AUDIENCE: str = ""
    AUTH0_ALGORITHMS: str = "RS256"
    # Comma-separated emails that get super_admin on first provision
    ADMIN_EMAILS: str = ""

    # Org Defaults
    DEFAULT_TARGET_HOURS_PER_DAY: int = 8
    DEFAULT_GRACE_PERIOD_DAYS: int = 5
    DEFAULT_WEEK_START: Literal["monday", "sunday"] = "monday"

    # CORS
    ALLOWED_ORIGINS: str = "http://localhost:5173,http://localhost:3000"

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",")]

    @property
    def is_development(self) -> bool:
        return self.APP_ENV == "development"


@lru_cache()
def get_settings() -> Settings:
    return Settings()
