from contextlib import asynccontextmanager
import logging
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy import text

from app.api import admin, auth, cart, catalog, checkout, engagement, orders, payments, shipping
from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, Base, async_db_url, engine
from app.core.logging import log_event
from app.seed.init_db import seed_database

settings = get_settings()
limiter = Limiter(key_func=get_remote_address, default_limits=["200/minute"])


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.APP_ENV == "production" and async_db_url.startswith("sqlite"):
        log_event(
            "ephemeral_sqlite_warning",
            level=logging.WARNING,
            message="SQLite is configured while APP_ENV=production. Use managed PostgreSQL (DATABASE_URL) or a persistent mounted disk.",
        )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as session:
        await seed_database(session)
    log_event(
        "azrance_api_started",
        app_env=settings.APP_ENV,
        integration_mode=settings.INTEGRATION_MODE,
        db_backend="sqlite" if async_db_url.startswith("sqlite") else "postgresql",
    )
    yield


app = FastAPI(
    title="AZRANCE Luxury Perfume E-Commerce API",
    version="1.0.0",
    description="Independent e-commerce backend for AZRANCE — Taha'if of Love.",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"https://(.*--)?azrance\.netlify\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


uploads_dir = Path(__file__).resolve().parent.parent / "uploads"
uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")

API_PREFIX = "/api/v1"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(catalog.router, prefix=API_PREFIX)
app.include_router(cart.router, prefix=API_PREFIX)
app.include_router(checkout.router, prefix=API_PREFIX)
app.include_router(payments.router, prefix=API_PREFIX)
app.include_router(shipping.router, prefix=API_PREFIX)
app.include_router(orders.router, prefix=API_PREFIX)
app.include_router(engagement.router, prefix=API_PREFIX)
app.include_router(admin.router, prefix=API_PREFIX)


@app.get("/health")
async def health_check():
    db_status = "connected"
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception as exc:
        db_status = f"error: {exc.__class__.__name__}"
        return JSONResponse(
            status_code=503,
            content={
                "status": "degraded",
                "brand": "AZRANCE",
                "database": db_status,
            },
        )
    return {
        "status": "ok",
        "brand": "AZRANCE",
        "app_env": settings.APP_ENV,
        "integration_mode": settings.INTEGRATION_MODE,
        "database": db_status,
    }
