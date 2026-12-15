from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_optional_user
from app.core.config import get_settings
from app.core.database import get_db
from app.models import Cart, CartItem, Product, ProductVariant, User
from app.schemas import CheckoutCreateOrderRequest, CheckoutQuoteRequest
from app.services.order_service import calculate_quote, create_order_from_cart

router = APIRouter(prefix="/checkout", tags=["checkout"])


async def _load_cart(db: AsyncSession, session_token: str) -> Cart:
    cart = await db.scalar(
        select(Cart)
        .options(
            selectinload(Cart.items)
            .selectinload(CartItem.variant)
            .selectinload(ProductVariant.product)
            .selectinload(Product.images),
            selectinload(Cart.items)
            .selectinload(CartItem.variant)
            .selectinload(ProductVariant.inventory),
        )
        .where(Cart.session_token == session_token)
    )
    if not cart or not cart.items:
        raise HTTPException(status_code=400, detail="Your cart is empty")
    return cart


@router.post("/quote")
async def checkout_quote(payload: CheckoutQuoteRequest, db: AsyncSession = Depends(get_db)):
    cart = await _load_cart(db, payload.session_token)
    try:
        quote = await calculate_quote(
            session=db,
            cart=cart,
            pincode=payload.pincode,
            payment_method=payload.payment_method,
            courier_id=payload.courier_id,
            coupon_code=payload.coupon_code,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "currency": quote["currency"],
        "subtotal": float(quote["subtotal"]),
        "discount_amount": float(quote["discount_amount"]),
        "coupon_code": quote["coupon_code"],
        "tax_amount": float(quote["tax_amount"]),
        "tax_inclusive": quote["tax_inclusive"],
        "shipping_charge": float(quote["shipping_charge"]),
        "cod_fee": float(quote["cod_fee"]),
        "configured_cod_fee": float(quote["configured_cod_fee"]),
        "cod_enabled": quote["cod_enabled"],
        "cod_max_order_amount": float(quote["cod_max_order_amount"]),
        "total_amount": float(quote["total_amount"]),
        "total_weight_grams": quote["total_weight_grams"],
        "contains_alcohol": quote["contains_alcohol"],
        "serviceability": quote["serviceability"],
    }


@router.post("/create-order")
async def checkout_create_order(
    payload: CheckoutCreateOrderRequest,
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    cart = await _load_cart(db, payload.session_token)
    try:
        res = await create_order_from_cart(
            session=db,
            cart=cart,
            payload=payload,
            customer_user_id=user.id if user else None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    order = res["order"]
    payment = res["payment"]

    return {
        "idempotent_replay": res["idempotent_replay"],
        "order": {
            "id": order.id,
            "order_number": order.order_number,
            "order_status": order.order_status,
            "payment_status": order.payment_status,
            "shipping_status": order.shipping_status,
            "payment_method": order.payment_method,
            "total_amount": float(order.total_amount),
            "subtotal": float(order.subtotal),
            "discount_amount": float(order.discount_amount),
            "tax_amount": float(order.tax_amount),
            "shipping_charge": float(order.shipping_charge),
            "cod_fee": float(order.cod_fee),
            "estimated_delivery_date": order.estimated_delivery_date,
        },
        "razorpay": (
            {
                "key_id": settings.RAZORPAY_KEY_ID or "rzp_test_mock_azrance",
                "order_id": payment.razorpay_order_id,
                "amount_paise": int(float(order.total_amount) * 100),
                "currency": "INR",
                "mode": payment.mode,
                "name": "AZRANCE — Taha'if of Love",
                "description": f"Order {order.order_number}",
                "prefill": {
                    "name": order.customer_name,
                    "email": order.customer_email,
                    "contact": order.customer_phone,
                },
            }
            if order.payment_method == "razorpay" and payment
            else None
        ),
    }
