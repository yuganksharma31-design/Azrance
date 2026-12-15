import asyncio
import json
from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import AsyncSessionLocal, Base, engine
from app.core.security import hash_password
from app.models import (
    AdminUser,
    Coupon,
    FragranceNote,
    Inventory,
    InventoryMovement,
    Product,
    ProductFragranceNote,
    ProductImage,
    ProductVariant,
    StoreSetting,
)
from app.seed.azrance_catalog import (
    AZRANCE_PRODUCTS,
    FRAGRANCE_NOTES_DATA,
    STORE_SETTINGS_DEFAULTS,
)


async def seed_database(session: AsyncSession) -> None:
    settings = get_settings()

    # 1. Admin User
    existing_admin = await session.scalar(
        select(AdminUser).where(AdminUser.email == settings.ADMIN_EMAIL)
    )
    if not existing_admin:
        session.add(
            AdminUser(
                email=settings.ADMIN_EMAIL,
                password_hash=hash_password(settings.ADMIN_PASSWORD),
                full_name=settings.ADMIN_FULL_NAME,
                role="super_admin",
                is_active=True,
            )
        )

    # 2. Fragrance Notes
    note_map: dict[str, FragranceNote] = {}
    existing_notes = (await session.scalars(select(FragranceNote))).all()
    for n in existing_notes:
        note_map[n.name.lower()] = n

    for slug, name, category, desc, color_hex, visual_shape in FRAGRANCE_NOTES_DATA:
        if name.lower() not in note_map:
            note = FragranceNote(
                slug=slug,
                name=name,
                category=category,
                description=desc,
                color_hex=color_hex,
                visual_shape=visual_shape,
            )
            session.add(note)
            note_map[name.lower()] = note
    await session.flush()

    # 3. Products, Images, Variants, Inventory, Notes
    for p_data in AZRANCE_PRODUCTS:
        existing_prod = await session.scalar(
            select(Product).where(Product.slug == p_data["slug"])
        )
        if existing_prod:
            continue

        product = Product(
            slug=p_data["slug"],
            shopify_handle=p_data["shopify_handle"],
            name=p_data["name"],
            subtitle=p_data["subtitle"],
            inspired_by=p_data["inspired_by"],
            category=p_data["category"],
            collection_name=p_data["collection_name"],
            scent_family=p_data["scent_family"],
            concentration="Eau De Parfum",
            occasions=p_data["occasions"],
            atmosphere_theme=p_data["atmosphere_theme"],
            liquid_color_hex=p_data["liquid_color_hex"],
            short_description=p_data["short_description"],
            fragrance_story=p_data["fragrance_story"],
            is_bestseller=p_data["is_bestseller"],
            is_new_arrival=p_data["is_new_arrival"],
            is_signature=p_data["is_signature"],
            is_active=True,
            contains_alcohol=True,
            is_dangerous_goods=True,
            hsn_code="33030050",
            is_returnable_default=True,
            meta_title=f"{p_data['name']} — AZRANCE Luxury Eau De Parfum",
            meta_description=p_data["short_description"],
        )
        session.add(product)
        await session.flush()

        # Primary Image
        session.add(
            ProductImage(
                product_id=product.id,
                image_url=p_data["image_url"],
                alt_text=f"AZRANCE {p_data['name']} 50 ml Eau De Parfum bottle",
                is_primary=True,
                sort_order=0,
            )
        )

        # Primary 50 ml Variant (actual storefront SKU)
        variant = ProductVariant(
            product_id=product.id,
            sku=p_data["sku"],
            size_label="50 ml",
            volume_ml=50,
            price=Decimal(p_data["price"]),
            compare_at_price=Decimal(p_data["compare_at_price"]),
            weight_grams=280,
            is_tester=False,
            is_returnable=True,
            is_active=True,
            sort_order=0,
        )
        session.add(variant)
        await session.flush()

        inv = Inventory(
            variant_id=variant.id,
            quantity_on_hand=50,
            quantity_reserved=0,
            low_stock_threshold=10,
            allow_backorder=False,
        )
        session.add(inv)
        await session.flush()
        session.add(
            InventoryMovement(
                inventory_id=inv.id,
                movement_type="initial_seed",
                quantity_delta=50,
                balance_after=50,
                reference_type="seed",
                reference_id=p_data["sku"],
                note="Initial storefront catalog seed",
                created_by="system",
            )
        )

        # Fragrance Pyramid Links
        for layer_name in ("top", "heart", "base"):
            for idx, note_name in enumerate(p_data["notes"][layer_name]):
                note_obj = note_map.get(note_name.lower())
                if note_obj:
                    session.add(
                        ProductFragranceNote(
                            product_id=product.id,
                            note_id=note_obj.id,
                            layer=layer_name,
                            intensity=90 if layer_name == "base" else (82 if layer_name == "heart" else 76),
                            sort_order=idx,
                        )
                    )

    # 4. Default Welcome Coupon (inactive by default or clearly documented promo)
    existing_coupon = await session.scalar(select(Coupon).where(Coupon.code == "AZRANCE10"))
    if not existing_coupon:
        session.add(
            Coupon(
                code="AZRANCE10",
                description="10% welcome privilege on orders above Rs. 999",
                discount_type="percentage",
                discount_value=Decimal("10.00"),
                min_order_amount=Decimal("999.00"),
                max_discount_amount=Decimal("500.00"),
                usage_limit=1000,
                is_active=True,
            )
        )

    # 5. Store Settings
    for key, val in STORE_SETTINGS_DEFAULTS.items():
        existing_setting = await session.scalar(select(StoreSetting).where(StoreSetting.key == key))
        if not existing_setting:
            session.add(
                StoreSetting(
                    key=key,
                    value_json=json.dumps(val),
                    description=f"AZRANCE {key.replace('_', ' ')}",
                )
            )

    await session.commit()


async def main() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as session:
        await seed_database(session)
    print("AZRANCE database initialized and seeded with 13 authentic fragrances.")


if __name__ == "__main__":
    asyncio.run(main())
