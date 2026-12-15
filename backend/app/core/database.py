from urllib.parse import parse_qs, urlencode, urlparse, urlunparse
from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings

settings = get_settings()


def _normalize_db_urls(raw_url: str) -> tuple[str, str, dict]:
    """Normalize Render / Neon / Supabase postgres:// URLs for both asyncpg and sync psycopg2."""
    if raw_url.startswith("sqlite"):
        return raw_url, settings.SYNC_DATABASE_URL, {"check_same_thread": False}

    # Convert postgres:// -> postgresql://
    normalized = raw_url
    if normalized.startswith("postgres://"):
        normalized = "postgresql://" + normalized[len("postgres://") :]

    parsed = urlparse(normalized)
    qs = parse_qs(parsed.query)
    ssl_required = "sslmode" in qs and qs["sslmode"][0] in ("require", "verify-full", "verify-ca")

    # asyncpg does not accept sslmode/channel_binding in query string; pass via connect_args
    clean_qs = {k: v for k, v in qs.items() if k not in ("sslmode", "channel_binding")}
    clean_query = urlencode(clean_qs, doseq=True)

    scheme_base = "postgresql+asyncpg"
    async_url = urlunparse(parsed._replace(scheme=scheme_base, query=clean_query))
    sync_url = urlunparse(parsed._replace(scheme="postgresql+psycopg2"))

    async_connect_args = {"ssl": "require"} if ssl_required else {}
    return async_url, sync_url, async_connect_args


async_db_url, derived_sync_url, connect_args = _normalize_db_urls(settings.DATABASE_URL)
sync_db_url = (
    derived_sync_url
    if settings.SYNC_DATABASE_URL.startswith("sqlite") and not settings.DATABASE_URL.startswith("sqlite")
    else settings.SYNC_DATABASE_URL
)

is_sqlite_async = async_db_url.startswith("sqlite")
engine = create_async_engine(
    async_db_url,
    echo=settings.DEBUG,
    future=True,
    connect_args=connect_args,
    pool_pre_ping=not is_sqlite_async,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)

is_sqlite_sync = sync_db_url.startswith("sqlite")
sync_connect_args = {"check_same_thread": False} if is_sqlite_sync else {}
sync_engine = create_engine(
    sync_db_url,
    echo=settings.DEBUG,
    future=True,
    connect_args=sync_connect_args,
    pool_pre_ping=not is_sqlite_sync,
)
SyncSessionLocal = sessionmaker(bind=sync_engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
