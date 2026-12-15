from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_optional_user
from app.core.config import get_settings
from app.core.database import get_db
from app.models import Cart, CartItem, Coupon, Customer, Product, ProductVariant, User
from app.schemas import ApplyCouponRequest, CartItemAdd, CartItemUpdate

router = APIRouter(prefix="/cart", tags=["cart"])


async def _get_or_create_cart(db: AsyncSession, session_token: str, user: Optional[User] = None) -> Cart:
    stmt = (
        select(Cart)
        .options(
            selectinload(Cart.items)
            .selectinload(CartItem.variant)
            .selectinload(ProductVariant.product)
            .selectinload(Product.images),
            selectinload(Cart.items)
            .selectinload(CartItem.variant)
            .selectinload(ProductVariant.product)
            .selectinload(Product.variants),
            selectinload(Cart.items)
            .selectinload(CartItem.variant)
            .selectinload(ProductVariant.inventory),
        )
        .where(Cart.session_token == session_token)
    )
    cart = await db.scalar(stmt)
    if not cart:
        customer_id = None
        if user:
            cust = await db.scalar(select(Customer).where(Customer.user_id == user.id))
            if cust:
                customer_id = cust.id
        cart = Cart(session_token=session_token, customer_id=customer_id, is_active=True)
        db.add(cart)
        await db.commit()
        cart = await db.scalar(stmt)
    return cart


def _serialize_cart(cart: Cart) -> dict:
    settings = get_settings()
    items_out = []
    subtotal = Decimal("0.00")
    for ci in cart.items:
        v = ci.variant
        if not v or not v.product:
            continue
        p = v.product
        avail = v.inventory.available_quantity if v.inventory else 0
        line_total = (v.price * ci.quantity).quantize(Decimal("0.01"))
        subtotal += line_total
        items_out.append(
            {
                "id": ci.id,
                "variant_id": v.id,
                "product_id": p.id,
                "product_slug": p.slug,
                "product_name": p.name,
                "category": p.category,
                "size_label": v.size_label,
                "sku": v.sku,
                "unit_price": float(v.price),
                "compare_at_price": float(v.compare_at_price) if v.compare_at_price else None,
                "quantity": ci.quantity,
                "line_total": float(line_total),
                "available_stock": avail,
                "image_url": p.images[0].image_url if p.images else None,
                "all_variants": [
                    {"id": av.id, "size_label": av.size_label, "price": float(av.price)}
                    for av in p.variants
                    if av.is_active
                ],
            }
        )

    free_thresh = Decimal(str(settings.DEFAULT_FREE_SHIPPING_THRESHOLD))
    est_shipping = Decimal("0.00") if (subtotal == 0 or subtotal >= free_thresh) else Decimal(str(settings.DEFAULT_FLAT_SHIPPING_FEE))

    return {
        "session_token": cart.session_token,
        "coupon_code": cart.coupon_code,
        "items": items_out,
        "item_count": sum(i["quantity"] for i in items_out),
        "subtotal": float(subtotal),
        "estimated_shipping": float(est_shipping),
        "free_shipping_threshold": float(free_thresh),
    }


@router.get("/{session_token}")
async def get_cart(
    session_token: str,
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    cart = await _get_or_create_cart(db, session_token, user)
    return _serialize_cart(cart)


@router.post("/{session_token}/items")
async def add_to_cart(
    session_token: str,
    payload: CartItemAdd,
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    cart = await _get_or_create_cart(db, session_token, user)
    variant = await db.scalar(
        select(ProductVariant)
        .options(selectinload(ProductVariant.inventory))
        .where(ProductVariant.id == payload.variant_id, ProductVariant.is_active == True)
    )
    if not variant:
        raise HTTPException(status_code=404, detail="Product variant not found")

    avail = variant.inventory.available_quantity if variant.inventory else 0
    existing = next((i for i in cart.items if i.variant_id == payload.variant_id), None)
    new_qty = (existing.quantity if existing else 0) + payload.quantity
    if not (variant.inventory and variant.inventory.allow_backorder) and avail < new_qty:
        raise HTTPException(status_code=400, detail=f"Only {avail} units available in stock")

    if existing:
        existing.quantity = new_qty
    else:
        db.add(CartItem(cart_id=cart.id, variant_id=payload.variant_id, quantity=payload.quantity))

    await db.commit()
    db.expire_all()
    cart = await _get_or_create_cart(db, session_token, user)
    return _serialize_cart(cart)


@router.patch("/{session_token}/items/{item_id}")
async def update_cart_item(
    session_token: str,
    item_id: int,
    payload: CartItemUpdate,
    db: AsyncSession = Depends(get_db),
):
    cart = await _get_or_create_cart(db, session_token)
    item = next((i for i in cart.items if i.id == item_id), None)
    if not item:
        raise HTTPException(status_code=404, detail="Cart item not found")

    if payload.quantity is not None and payload.quantity <= 0:
        await db.delete(item)
        await db.commit()
        db.expire_all()
        cart = await _get_or_create_cart(db, session_token)
        return _serialize_cart(cart)

    target_variant_id = payload.new_variant_id or item.variant_id
    variant = await db.scalar(
        select(ProductVariant)
        .options(selectinload(ProductVariant.inventory))
        .where(ProductVariant.id == target_variant_id, ProductVariant.is_active == True)
    )
    if not variant:
        raise HTTPException(status_code=404, detail="Target variant not found")

    target_qty = payload.quantity if payload.quantity is not None else item.quantity
    avail = variant.inventory.available_quantity if variant.inventory else 0
    if not (variant.inventory and variant.inventory.allow_backorder) and avail < target_qty:
        raise HTTPException(status_code=400, detail=f"Only {avail} units available")

    item.variant_id = target_variant_id
    item.quantity = target_qty
    await db.commit()
    db.expire_all()
    cart = await _get_or_create_cart(db, session_token)
    return _serialize_cart(cart)


@router.delete("/{session_token}/items/{item_id}")
async def remove_cart_item(session_token: str, item_id: int, db: AsyncSession = Depends(get_db)):
    cart = await _get_or_create_cart(db, session_token)
    item = next((i for i in cart.items if i.id == item_id), None)
    if item:
        await db.delete(item)
        await db.commit()
        db.expire_all()
    cart = await _get_or_create_cart(db, session_token)
    return _serialize_cart(cart)


@router.post("/{session_token}/coupon")
async def apply_coupon(session_token: str, payload: ApplyCouponRequest, db: AsyncSession = Depends(get_db)):
    cart = await _get_or_create_cart(db, session_token)
    code = payload.code.strip().upper()
    coupon = await db.scalar(select(Coupon).where(Coupon.code == code, Coupon.is_active == True))
    if not coupon:
        raise HTTPException(status_code=400, detail="Invalid or expired coupon code")
    cart.coupon_code = coupon.code
    await db.commit()
    return _serialize_cart(cart)


@router.delete("/{session_token}/coupon")
async def remove_coupon(session_token: str, db: AsyncSession = Depends(get_db)):
    cart = await _get_or_create_cart(db, session_token)
    cart.coupon_code = None
    await db.commit()
    return _serialize_cart(cart)
