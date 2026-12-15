import csv
import io
import re
from decimal import Decimal
from typing import Dict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Customer,
    Inventory,
    InventoryMovement,
    Order,
    OrderItem,
    Product,
    ProductImage,
    ProductVariant,
)


def _slugify(val: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (val or "").lower()).strip("-")
    return s or "item"


async def import_shopify_products_csv(session: AsyncSession, csv_text: str) -> Dict[str, int]:
    reader = csv.DictReader(io.StringIO(csv_text))
    created_products = 0
    created_variants = 0
    updated = 0

    for row in reader:
        handle = (row.get("Handle") or "").strip()
        title = (row.get("Title") or "").strip()
        if not handle:
            continue

        product = await session.scalar(select(Product).where(Product.shopify_handle == handle))
        if not product and title:
            slug = _slugify(handle)
            product = await session.scalar(select(Product).where(Product.slug == slug))
            if not product:
                body = re.sub(r"<[^>]+>", " ", row.get("Body (HTML)") or "").strip()
                product = Product(
                    slug=slug,
                    shopify_handle=handle,
                    name=title[:255],
                    category="Unisex",
                    collection_name=(row.get("Type") or "Beyond The Boundaries").strip() or "Beyond The Boundaries",
                    scent_family="Luxury Eau De Parfum",
                    short_description=(body[:260] or title),
                    fragrance_story=(body or title),
                    is_active=(row.get("Published", "true").lower() != "false"),
                )
                session.add(product)
                await session.flush()
                created_products += 1
                img_src = (row.get("Image Src") or "").strip()
                if img_src:
                    session.add(
                        ProductImage(
                            product_id=product.id,
                            image_url=img_src,
                            alt_text=title[:255],
                            is_primary=True,
                            sort_order=0,
                        )
                    )
        if not product:
            continue

        sku = (row.get("Variant SKU") or f"SHP-{handle[:16].upper()}-{(row.get('Option1 Value') or '50ML').upper()}").strip()
        existing_var = await session.scalar(select(ProductVariant).where(ProductVariant.sku == sku))
        price = Decimal(row.get("Variant Price") or "799.00")
        compare_raw = (row.get("Variant Compare At Price") or "").strip()
        compare = Decimal(compare_raw) if compare_raw else None
        size_label = (row.get("Option1 Value") or "50 ml").strip()
        if size_label.lower() == "default title":
            size_label = "50 ml"
        vol_match = re.search(r"(\d+)", size_label)
        vol_ml = int(vol_match.group(1)) if vol_match else 50
        qty = int(row.get("Variant Inventory Qty") or "25")

        if not existing_var:
            var = ProductVariant(
                product_id=product.id,
                sku=sku,
                size_label=size_label,
                volume_ml=vol_ml,
                price=price,
                compare_at_price=compare,
                weight_grams=max(100, int(row.get("Variant Grams") or "280")),
                is_tester=("8ml" in size_label.lower() or "8 ml" in size_label.lower()),
                is_returnable=not ("8ml" in size_label.lower() or "8 ml" in size_label.lower()),
            )
            session.add(var)
            await session.flush()
            inv = Inventory(variant_id=var.id, quantity_on_hand=max(0, qty), quantity_reserved=0)
            session.add(inv)
            await session.flush()
            session.add(
                InventoryMovement(
                    inventory_id=inv.id,
                    movement_type="initial_seed",
                    quantity_delta=max(0, qty),
                    balance_after=max(0, qty),
                    reference_type="shopify_csv",
                    reference_id=sku,
                    note="Imported from Shopify Products CSV",
                    created_by="admin_import",
                )
            )
            created_variants += 1
        else:
            existing_var.price = price
            existing_var.compare_at_price = compare
            updated += 1

    await session.commit()
    return {"created_products": created_products, "created_variants": created_variants, "updated": updated}


async def import_shopify_customers_csv(session: AsyncSession, csv_text: str) -> Dict[str, int]:
    reader = csv.DictReader(io.StringIO(csv_text))
    created = 0
    updated = 0
    for row in reader:
        email = (row.get("Email") or "").strip().lower()
        if not email:
            continue
        full_name = f"{row.get('First Name', '')} {row.get('Last Name', '')}".strip() or email.split("@")[0]
        phone = (row.get("Phone") or row.get("Default Address Phone") or "").strip() or None
        existing = await session.scalar(select(Customer).where(Customer.email == email))
        if not existing:
            session.add(
                Customer(
                    email=email,
                    full_name=full_name,
                    phone=phone,
                    marketing_opt_in=(row.get("Accepts Email Marketing", "no").lower() in ("yes", "true", "1")),
                    shopify_customer_id=(row.get("Customer ID") or "").strip() or None,
                    notes=(row.get("Note") or "").strip() or None,
                )
            )
            created += 1
        else:
            existing.full_name = full_name
            if phone:
                existing.phone = phone
            updated += 1
    await session.commit()
    return {"created": created, "updated": updated}


async def import_shopify_orders_csv(session: AsyncSession, csv_text: str) -> Dict[str, int]:
    reader = csv.DictReader(io.StringIO(csv_text))
    created_orders = 0
    skipped = 0
    order_cache: Dict[str, Order] = {}

    for row in reader:
        order_name = (row.get("Name") or "").strip()
        if not order_name:
            continue
        order_number = f"SHP-{order_name.lstrip('#')}"
        order = order_cache.get(order_number)
        if not order:
            order = await session.scalar(select(Order).where(Order.order_number == order_number))
        if not order:
            email = (row.get("Email") or "imported@azrance.com").strip().lower()
            total = Decimal(row.get("Total") or "0.00")
            subtotal = Decimal(row.get("Subtotal") or total)
            shipping = Decimal(row.get("Shipping") or "0.00")
            taxes = Decimal(row.get("Taxes") or "0.00")
            discount = Decimal(row.get("Discount Amount") or "0.00")
            fin = (row.get("Financial Status") or "paid").lower()
            ful = (row.get("Fulfillment Status") or "fulfilled").lower()
            is_cod = "cod" in (row.get("Payment Method") or "").lower()

            order = Order(
                order_number=order_number,
                customer_name=(row.get("Shipping Name") or row.get("Billing Name") or email).strip(),
                customer_email=email,
                customer_phone=(row.get("Shipping Phone") or row.get("Phone") or "0000000000").strip(),
                shipping_house_building=(row.get("Shipping Address1") or "Imported").strip(),
                shipping_street=(row.get("Shipping Address2") or row.get("Shipping Street") or "Imported").strip(),
                shipping_city=(row.get("Shipping City") or "Mumbai").strip(),
                shipping_state=(row.get("Shipping Province Name") or row.get("Shipping Province") or "Maharashtra").strip(),
                shipping_pincode=(row.get("Shipping Zip") or "400095").strip().lstrip("'"),
                shipping_country=(row.get("Shipping Country") or "India").strip(),
                subtotal=subtotal,
                discount_amount=discount,
                tax_amount=taxes,
                shipping_charge=shipping,
                total_amount=total,
                payment_method="cod" if is_cod else "razorpay",
                order_status="Delivered" if ful == "fulfilled" else "Confirmed",
                payment_status="captured" if fin == "paid" else "pending",
                shipping_status="delivered" if ful == "fulfilled" else "not_created",
                shopify_order_id=(row.get("Id") or order_name).strip(),
                stock_deducted=True,
            )
            session.add(order)
            await session.flush()
            order_cache[order_number] = order
            created_orders += 1
        else:
            if order_number not in order_cache:
                skipped += 1
                continue

        line_name = (row.get("Lineitem name") or "").strip()
        if line_name:
            qty = int(row.get("Lineitem quantity") or "1")
            unit_p = Decimal(row.get("Lineitem price") or "0.00")
            session.add(
                OrderItem(
                    order_id=order.id,
                    product_name=line_name,
                    variant_label="50 ml",
                    sku=(row.get("Lineitem sku") or "SHP-IMPORT").strip(),
                    unit_price=unit_p,
                    quantity=qty,
                    line_total=(unit_p * qty).quantize(Decimal("0.01")),
                )
            )

    await session.commit()
    return {"created_orders": created_orders, "skipped_existing": skipped}
