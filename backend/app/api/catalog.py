import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import (
    FragranceNote,
    Product,
    ProductFragranceNote,
    ProductVariant,
    Review,
    StoreSetting,
)

router = APIRouter(tags=["catalog"])


def _serialize_product(p: Product, avg_rating: float = 0.0, review_count: int = 0) -> dict:
    top_notes, heart_notes, base_notes = [], [], []
    for link in sorted(p.note_links, key=lambda x: x.sort_order):
        if not link.note:
            continue
        item = {
            "id": link.note.id,
            "slug": link.note.slug,
            "name": link.note.name,
            "category": link.note.category,
            "description": link.note.description,
            "color_hex": link.note.color_hex,
            "visual_shape": link.note.visual_shape,
            "layer": link.layer,
            "intensity": link.intensity,
        }
        if link.layer == "top":
            top_notes.append(item)
        elif link.layer == "heart":
            heart_notes.append(item)
        else:
            base_notes.append(item)

    variants = []
    for v in sorted(p.variants, key=lambda x: x.sort_order):
        if not v.is_active:
            continue
        inv = v.inventory
        avail = inv.available_quantity if inv else 0
        thresh = inv.low_stock_threshold if inv else 10
        variants.append(
            {
                "id": v.id,
                "sku": v.sku,
                "size_label": v.size_label,
                "volume_ml": v.volume_ml,
                "price": float(v.price),
                "compare_at_price": float(v.compare_at_price) if v.compare_at_price is not None else None,
                "weight_grams": v.weight_grams,
                "is_tester": v.is_tester,
                "is_returnable": v.is_returnable,
                "is_active": v.is_active,
                "available_stock": avail,
                "low_stock": 0 < avail <= thresh,
            }
        )

    return {
        "id": p.id,
        "slug": p.slug,
        "name": p.name,
        "subtitle": p.subtitle,
        "inspired_by": p.inspired_by,
        "category": p.category,
        "collection_name": p.collection_name,
        "scent_family": p.scent_family,
        "concentration": p.concentration,
        "occasions": p.occasions,
        "atmosphere_theme": p.atmosphere_theme,
        "liquid_color_hex": p.liquid_color_hex,
        "short_description": p.short_description,
        "fragrance_story": p.fragrance_story,
        "is_bestseller": p.is_bestseller,
        "is_new_arrival": p.is_new_arrival,
        "is_signature": p.is_signature,
        "contains_alcohol": p.contains_alcohol,
        "is_dangerous_goods": p.is_dangerous_goods,
        "hsn_code": p.hsn_code,
        "images": [
            {
                "id": im.id,
                "image_url": im.image_url,
                "alt_text": im.alt_text,
                "is_primary": im.is_primary,
                "sort_order": im.sort_order,
            }
            for im in sorted(p.images, key=lambda x: x.sort_order)
        ],
        "variants": variants,
        "top_notes": top_notes,
        "heart_notes": heart_notes,
        "base_notes": base_notes,
        "average_rating": round(avg_rating, 2),
        "review_count": review_count,
    }


def _normalize_category_filter(val: str) -> str:
    low = val.strip().lower()
    if low in ("men", "mens", "men's", "men's collection", "men's perfumes", "for him"):
        return "For Him"
    if low in ("women", "womens", "women's", "women's collection", "women's perfumes", "for her"):
        return "For Her"
    if low in ("unisex", "unisex collection", "beyond the boundaries"):
        return "Unisex"
    return val.strip()


def _normalize_collection_filter(val: str) -> str:
    low = val.strip().lower()
    if low in ("men", "mens", "men's", "men's collection", "men's perfumes", "for him"):
        return "Men's Perfumes"
    if low in ("women", "womens", "women's", "women's collection", "women's perfumes", "for her"):
        return "Women's Perfumes"
    if low in ("unisex", "unisex collection", "beyond the boundaries"):
        return "Beyond The Boundaries"
    return val.strip()


@router.get("/products")
async def list_products(
    category: Optional[str] = Query(default=None),
    collection: Optional[str] = Query(default=None),
    bestseller: Optional[bool] = Query(default=None),
    new_arrival: Optional[bool] = Query(default=None),
    signature: Optional[bool] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Product)
        .options(
            selectinload(Product.images),
            selectinload(Product.variants).selectinload(ProductVariant.inventory),
            selectinload(Product.note_links).selectinload(ProductFragranceNote.note),
        )
        .where(Product.is_active == True)
        .order_by(Product.id)
    )
    if category:
        norm_cat = _normalize_category_filter(category)
        stmt = stmt.where(func.lower(Product.category) == norm_cat.lower())
    if collection:
        norm_col = _normalize_collection_filter(collection)
        stmt = stmt.where(func.lower(Product.collection_name) == norm_col.lower())
    if bestseller is not None:
        stmt = stmt.where(Product.is_bestseller == bestseller)
    if new_arrival is not None:
        stmt = stmt.where(Product.is_new_arrival == new_arrival)
    if signature is not None:
        stmt = stmt.where(Product.is_signature == signature)
    if search:
        raw_q = search.strip().lower()
        # Support "blue intense" matching "Bleu Intense" (slug "blue-intense")
        slug_q = raw_q.replace(" ", "-")
        term = f"%{raw_q}%"
        slug_term = f"%{slug_q}%"
        note_subq = (
            select(ProductFragranceNote.product_id)
            .join(FragranceNote, FragranceNote.id == ProductFragranceNote.note_id)
            .where(func.lower(FragranceNote.name).like(term))
        )
        stmt = stmt.where(
            func.lower(Product.name).like(term)
            | func.lower(Product.slug).like(slug_term)
            | func.lower(func.coalesce(Product.subtitle, "")).like(term)
            | func.lower(func.coalesce(Product.inspired_by, "")).like(term)
            | func.lower(Product.category).like(term)
            | func.lower(Product.collection_name).like(term)
            | func.lower(Product.scent_family).like(term)
            | func.lower(Product.short_description).like(term)
            | Product.id.in_(note_subq)
        )

    products = (await db.scalars(stmt)).unique().all()

    # Aggregate approved reviews
    rating_rows = (
        await db.execute(
            select(Review.product_id, func.avg(Review.rating), func.count(Review.id))
            .where(Review.moderation_status == "approved")
            .group_by(Review.product_id)
        )
    ).all()
    ratings = {r[0]: (float(r[1] or 0.0), int(r[2] or 0)) for r in rating_rows}

    return {
        "products": [
            _serialize_product(p, *ratings.get(p.id, (0.0, 0)))
            for p in products
        ]
    }


@router.get("/products/{slug}")
async def get_product(slug: str, db: AsyncSession = Depends(get_db)):
    stmt = (
        select(Product)
        .options(
            selectinload(Product.images),
            selectinload(Product.variants).selectinload(ProductVariant.inventory),
            selectinload(Product.note_links).selectinload(ProductFragranceNote.note),
        )
        .where(Product.slug == slug, Product.is_active == True)
    )
    product = await db.scalar(stmt)
    if not product:
        raise HTTPException(status_code=404, detail="Fragrance not found")

    rating_row = (
        await db.execute(
            select(func.avg(Review.rating), func.count(Review.id)).where(
                Review.product_id == product.id, Review.moderation_status == "approved"
            )
        )
    ).first()
    avg_r = float(rating_row[0] or 0.0) if rating_row else 0.0
    cnt = int(rating_row[1] or 0) if rating_row else 0

    same_cat_related = (
        await db.scalars(
            select(Product)
            .options(
                selectinload(Product.images),
                selectinload(Product.variants).selectinload(ProductVariant.inventory),
                selectinload(Product.note_links).selectinload(ProductFragranceNote.note),
            )
            .where(
                Product.id != product.id,
                Product.is_active == True,
                Product.category == product.category,
            )
            .order_by(Product.is_bestseller.desc(), Product.id.asc())
            .limit(4)
        )
    ).unique().all()

    related = list(same_cat_related)
    if len(related) < 4:
        existing_ids = [product.id] + [r.id for r in related]
        extra = (
            await db.scalars(
                select(Product)
                .options(
                    selectinload(Product.images),
                    selectinload(Product.variants).selectinload(ProductVariant.inventory),
                    selectinload(Product.note_links).selectinload(ProductFragranceNote.note),
                )
                .where(Product.id.notin_(existing_ids), Product.is_active == True)
                .order_by(Product.is_bestseller.desc(), Product.id.asc())
                .limit(4 - len(related))
            )
        ).unique().all()
        related.extend(extra)

    return {
        "product": _serialize_product(product, avg_r, cnt),
        "related": [_serialize_product(r) for r in related],
    }


@router.get("/collections")
async def list_collections(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(Product.collection_name, func.count(Product.id))
            .where(Product.is_active == True)
            .group_by(Product.collection_name)
        )
    ).all()
    cat_rows = (
        await db.execute(
            select(Product.category, func.count(Product.id))
            .where(Product.is_active == True)
            .group_by(Product.category)
        )
    ).all()
    return {
        "collections": [
            {"name": r[0], "product_count": r[1]} for r in rows
        ],
        "categories": [
            {"name": r[0], "product_count": r[1]} for r in cat_rows
        ],
    }


@router.get("/fragrance-notes")
async def list_fragrance_notes(db: AsyncSession = Depends(get_db)):
    notes = (await db.scalars(select(FragranceNote).order_by(FragranceNote.name))).all()
    return {
        "notes": [
            {
                "id": n.id,
                "slug": n.slug,
                "name": n.name,
                "category": n.category,
                "description": n.description,
                "color_hex": n.color_hex,
                "visual_shape": n.visual_shape,
            }
            for n in notes
        ]
    }


@router.get("/storefront/config")
async def storefront_config(db: AsyncSession = Depends(get_db)):
    settings_rows = (await db.scalars(select(StoreSetting))).all()
    out = {}
    for row in settings_rows:
        try:
            out[row.key] = json.loads(row.value_json)
        except Exception:
            out[row.key] = row.value_json
    return {"settings": out}
