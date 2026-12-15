from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AZRANCE"
    APP_ENV: str = "development"
    # mock | sandbox | production
    INTEGRATION_MODE: str = "mock"
    DEBUG: bool = False
    SECRET_KEY: str = "azrance-dev-secret-key-change-in-production-min-32-bytes"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24
    ADMIN_TOKEN_EXPIRE_MINUTES: int = 60 * 8

    FRONTEND_URL: str = "http://localhost:3000"
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,https://azrance.netlify.app"
    SITE_URL: str = "http://localhost:3000"

    # Database: PostgreSQL in production; SQLite async fallback for local dev when Postgres isn't running
    DATABASE_URL: str = "sqlite+aiosqlite:///./azrance_local.db"
    SYNC_DATABASE_URL: str = "sqlite:///./azrance_local.db"

    # Razorpay
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""
    RAZORPAY_MODE: str = "test"

    # Shiprocket
    SHIPROCKET_EMAIL: str = ""
    SHIPROCKET_PASSWORD: str = ""
    SHIPROCKET_PICKUP_LOCATION: str = "Primary"
    SHIPROCKET_PICKUP_PINCODE: str = "400095"
    SHIPROCKET_BASE_URL: str = "https://apiv2.shiprocket.in/v1/external"
    SHIPROCKET_WEBHOOK_TOKEN: str = ""
    PERFUME_CONTAINS_ALCOHOL_DEFAULT: bool = True
    ALLOWED_DG_COURIERS: str = "Delhivery Surface,Blue Dart Surface,Xpressbees Surface,Shadowfax Surface"

    # Email
    EMAIL_HOST: str = "smtp.gmail.com"
    EMAIL_PORT: int = 587
    EMAIL_USERNAME: str = ""
    EMAIL_PASSWORD: str = ""
    EMAIL_FROM_ADDRESS: str = "orders@azrance.com"
    EMAIL_FROM_NAME: str = "AZRANCE — Taha'if of Love"
    EMAIL_USE_TLS: bool = True

    # WhatsApp Cloud API
    WHATSAPP_ACCESS_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_BUSINESS_ACCOUNT_ID: str = ""
    WHATSAPP_API_VERSION: str = "v21.0"
    WHATSAPP_ORDER_TEMPLATE: str = "azrance_order_confirmation"
    WHATSAPP_SHIPPING_TEMPLATE: str = "azrance_shipping_update"

    # Bootstrap admin
    ADMIN_EMAIL: str = "admin@azrance.com"
    ADMIN_PASSWORD: str = "ChangeMe!Azrance2026"
    ADMIN_FULL_NAME: str = "AZRANCE Super Admin"

    # Commerce rules
    DEFAULT_TAX_RATE_PERCENT: float = 18.0
    DEFAULT_FREE_SHIPPING_THRESHOLD: float = 999.00
    DEFAULT_FLAT_SHIPPING_FEE: float = 79.00
    COD_FEE: float = 49.00
    COD_MAX_ORDER_AMOUNT: float = 10000.00
    RETURN_WINDOW_DAYS: int = 5

    @property
    def effective_frontend_url(self) -> str:
        return (self.FRONTEND_URL or self.SITE_URL or "http://localhost:3000").rstrip("/")

    @property
    def cors_origins(self) -> List[str]:
        origins = [o.strip().rstrip("/") for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]
        for candidate in (self.FRONTEND_URL, self.SITE_URL):
            if candidate:
                clean = candidate.strip().rstrip("/")
                if clean and clean not in origins:
                    origins.append(clean)
        return origins

    @property
    def allowed_dg_couriers_list(self) -> List[str]:
        return [c.strip() for c in self.ALLOWED_DG_COURIERS.split(",") if c.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
