"""Idempotent collection assignment update script for AZRANCE products.

Preserves product IDs, SKUs, images, descriptions, pricing, and inventory.
Usage:
    python -m app.seed.update_collections
"""
import asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal
from app.models import Product

COLLECTION_UPDATES = {
    "ice-way": {"category": "For Him", "collection_name": "Men's Perfumes"},
    "pelagic": {"category": "Unisex", "collection_name": "Beyond The Boundaries"},
}


async def apply_collection_corrections(session: AsyncSession) -> dict[str, str]:
    changes: dict[str, str] = {}
    for slug, target in COLLECTION_UPDATES.items():
        product = await session.scalar(select(Product).where(Product.slug == slug))
        if not product:
            changes[slug] = "not_found"
            continue
        if (
            product.category == target["category"]
            and product.collection_name == target["collection_name"]
        ):
            changes[slug] = "unchanged"
            continue
        product.category = target["category"]
        product.collection_name = target["collection_name"]
        changes[slug] = f"updated -> {target['category']} / {target['collection_name']}"
    await session.commit()
    return changes


async def main() -> None:
    async with AsyncSessionLocal() as session:
        changes = await apply_collection_corrections(session)
        products = (await session.scalars(select(Product).order_by(Product.id))).all()
        print("Collection update results:", changes)
        for cat in ("For Him", "For Her", "Unisex"):
            names = [p.name for p in products if p.category == cat]
            print(f"  {cat} ({len(names)}): {names}")


if __name__ == "__main__":
    asyncio.run(main())
