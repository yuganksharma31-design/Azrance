import os
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

os.environ["INTEGRATION_MODE"] = "mock"
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///./test_azrance.db"
os.environ["SYNC_DATABASE_URL"] = "sqlite:///./test_azrance.db"
os.environ["RAZORPAY_WEBHOOK_SECRET"] = "mock_razorpay_webhook_secret"

from app.core.database import AsyncSessionLocal, Base, engine
from app.main import app
from app.seed.init_db import seed_database


@pytest_asyncio.fixture(scope="session", autouse=True)
async def setup_test_db():
    if os.path.exists("test_azrance.db"):
        os.remove("test_azrance.db")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as session:
        await seed_database(session)
    yield
    await engine.dispose()
    if os.path.exists("test_azrance.db"):
        os.remove("test_azrance.db")


@pytest_asyncio.fixture
async def client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
