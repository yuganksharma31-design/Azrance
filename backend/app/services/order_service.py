import json
import re
from datetime import datetime, timezone
from decimal import Decimal
import secrets
from typing import Any, Dict, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.security import sanitize_text
from app.models import (
    Cart,
    CartItem,
    CODReconciliation,
    Coupon,
    Customer,
    CustomerAddress,
    Inventory,
    Order,
    OrderItem,
    OrderStatusHistory,
    Payment,
    ProductVariant,
    StoreSetting,
)
from app.services.inventory_service import confirm_deduction, release_reservation, reserve_stock, restore_stock
from app.services.notification_service import notification_service
from app.services.razorpay_service import razorpay_service
from app.services.shiprocket_service import shiprocket_service


async def calculate_quote(
    session: AsyncSession,
    cart: Cart,
    pincode: Optional[str] = None,
    payment_method: str = "razorpay",
    courier_id: Optional[int] = None,
    coupon_code: Optional[str] = None,
) -> Dict[str, Any]:
    settings = get_settings()
    if not cart.items:
        raise ValueError("Cart is empty")

    subtotal = Decimal("0.00")
    total_weight_grams = 0
    contains_alcohol = False

    for item in cart.items:
        variant = item.variant
        if not variant or not variant.is_active:
            raise ValueError("One or more items in cart are no longer available")
        inv = variant.inventory
        available = inv.available_quantity if inv else 0
        if not inv or (not inv.allow_backorder and available < item.quantity):
            raise ValueError(f"Insufficient stock for {variant.sku} ({available} left)")
        subtotal += (variant.price * item.quantity)
        total_weight_grams += (variant.weight_grams * item.quantity)
        if variant.product and variant.product.contains_alcohol:
            contains_alcohol = True

    # Coupon calculation
    active_code = (coupon_code or cart.coupon_code or "").strip().upper()
    discount = Decimal("0.00")
    applied_coupon: Optional[str] = None
    if active_code:
        coupon = await session.scalar(
            select(Coupon).where(Coupon.code == active_code, Coupon.is_active == True)
        )
        now = datetime.now(timezone.utc)
        if coupon:
            valid_window = True
            if coupon.starts_at and now < coupon.starts_at.replace(tzinfo=timezone.utc if coupon.starts_at.tzinfo is None else coupon.starts_at.tzinfo):
                valid_window = False
            if coupon.expires_at and now > coupon.expires_at.replace(tzinfo=timezone.utc if coupon.expires_at.tzinfo is None else coupon.expires_at.tzinfo):
                valid_window = False
            within_limit = coupon.usage_limit is None or coupon.times_used < coupon.usage_limit
            if valid_window and within_limit and subtotal >= coupon.min_order_amount:
                if coupon.discount_type == "percentage":
                    discount = (subtotal * coupon.discount_value / Decimal("100")).quantize(Decimal("0.01"))
                else:
                    discount = min(subtotal, coupon.discount_value)
                if coupon.max_discount_amount is not None:
                    discount = min(discount, coupon.max_discount_amount)
                applied_coupon = coupon.code

    taxable_amount = max(Decimal("0.00"), subtotal - discount)
    # Prices on azrance.com are GST-inclusive in India, or we compute tax breakdown cleanly:
    # Let's show inclusive GST 18% breakdown cleanly without inflating sticker price, OR compute server tax:
    # Wait: India consumer e-commerce sticker price Rs. 799 is MRP/tax-inclusive! Let's display included tax component cleanly
    # while keeping total_amount = taxable_amount + shipping_charge + cod_fee so Rs. 799 stays Rs. 799!
    tax_rate = Decimal(str(settings.DEFAULT_TAX_RATE_PERCENT))
    included_tax = (taxable_amount - (taxable_amount / (Decimal("1") + tax_rate / Decimal("100")))).quantize(Decimal("0.01"))

    shipping_policy = {}
    sp_row = await session.scalar(select(StoreSetting).where(StoreSetting.key == "shipping_policy"))
    if sp_row:
        try:
            shipping_policy = json.loads(sp_row.value_json)
        except Exception:
            shipping_policy = {}

    free_thresh = Decimal(str(shipping_policy.get("free_shipping_threshold", settings.DEFAULT_FREE_SHIPPING_THRESHOLD)))
    flat_fee = Decimal(str(shipping_policy.get("flat_shipping_fee", settings.DEFAULT_FLAT_SHIPPING_FEE)))
    configured_cod_fee = Decimal(str(shipping_policy.get("cod_fee", settings.COD_FEE)))
    cod_enabled = bool(shipping_policy.get("cod_enabled", True))
    cod_max_amount = Decimal(str(shipping_policy.get("cod_max_order_amount", settings.COD_MAX_ORDER_AMOUNT)))

    shipping_charge = Decimal("0.00") if taxable_amount >= free_thresh else flat_fee
    serviceability_info = None
    if pincode:
        serviceability_info = await shiprocket_service.check_serviceability(
            delivery_pincode=pincode,
            weight_kg=max(0.25, total_weight_grams / 1000.0),
            cod=(payment_method == "cod"),
            contains_alcohol=contains_alcohol,
        )
        if serviceability_info.get("serviceable") and serviceability_info.get("couriers"):
            chosen = None
            if courier_id:
                chosen = next((c for c in serviceability_info["couriers"] if c.get("courier_company_id") == courier_id), None)
            if not chosen:
                chosen = serviceability_info["couriers"][0]
            if taxable_amount < free_thresh:
                shipping_charge = Decimal(str(chosen.get("rate", flat_fee))).quantize(Decimal("0.01"))

    cod_eligible_by_amount = taxable_amount <= cod_max_amount
    cod_fee = configured_cod_fee.quantize(Decimal("0.01")) if payment_method == "cod" else Decimal("0.00")
    total_amount = (taxable_amount + shipping_charge + cod_fee).quantize(Decimal("0.01"))

    return {
        "currency": "INR",
        "subtotal": subtotal,
        "discount_amount": discount,
        "coupon_code": applied_coupon,
        "tax_amount": included_tax,
        "tax_inclusive": True,
        "shipping_charge": shipping_charge,
        "cod_fee": cod_fee,
        "configured_cod_fee": configured_cod_fee,
        "cod_enabled": cod_enabled and cod_eligible_by_amount,
        "cod_max_order_amount": cod_max_amount,
        "total_amount": total_amount,
        "total_weight_grams": total_weight_grams,
        "contains_alcohol": contains_alcohol,
        "serviceability": serviceability_info,
    }


def _generate_order_number() -> str:
    stamp = datetime.now(timezone.utc).strftime("%y%m%d")
    return f"AZR-{stamp}-{secrets.randbelow(90000) + 10000}"


async def create_order_from_cart(
    session: AsyncSession,
    cart: Cart,
    payload: Any,
    customer_user_id: Optional[int] = None,
) -> Dict[str, Any]:
    # 1. Idempotency check prevents duplicate orders on retries/double-clicks
    existing_order = await session.scalar(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.payments), selectinload(Order.shipments))
        .where(Order.idempotency_key == payload.idempotency_key)
    )
    if existing_order:
        existing_payment = existing_order.payments[0] if existing_order.payments else None
        return {
            "order": existing_order,
            "payment": existing_payment,
            "idempotent_replay": True,
        }

    # 2. Server-side quote, address/phone & serviceability check
    clean_digits = re.sub(r"\D", "", payload.customer_phone or "")
    if len(clean_digits) < 10 or len(clean_digits) > 13:
        raise ValueError("Please enter a valid 10-digit Indian mobile number")
    if not re.fullmatch(r"\d{6}", (payload.shipping_pincode or "").strip()):
        raise ValueError("Please enter a valid 6-digit Indian pincode")

    quote = await calculate_quote(
        session=session,
        cart=cart,
        pincode=payload.shipping_pincode,
        payment_method=payload.payment_method,
        courier_id=payload.selected_courier_id,
        coupon_code=payload.coupon_code,
    )
    serv = quote.get("serviceability")
    if not serv or not serv.get("serviceable"):
        raise ValueError(serv.get("reason") if serv else "Delivery pincode is not serviceable")
    if payload.payment_method == "cod":
        if not quote.get("cod_enabled", True):
            raise ValueError(
                f"Cash on Delivery is unavailable for orders above Rs. {quote.get('cod_max_order_amount')} or currently disabled."
            )
        if not serv.get("cod_available"):
            raise ValueError("Cash on Delivery is not available for this pincode")

    chosen_courier = None
    if serv.get("couriers"):
        if payload.selected_courier_id:
            chosen_courier = next(
                (c for c in serv["couriers"] if c.get("courier_company_id") == payload.selected_courier_id),
                serv["couriers"][0],
            )
        else:
            chosen_courier = serv["couriers"][0]

    # 3. Upsert customer profile
    email_clean = payload.customer_email.lower().strip()
    customer = await session.scalar(select(Customer).where(Customer.email == email_clean))
    if not customer:
        customer = Customer(
            user_id=customer_user_id,
            email=email_clean,
            full_name=sanitize_text(payload.customer_name),
            phone=sanitize_text(payload.customer_phone),
            whatsapp_opt_in=payload.whatsapp_opt_in,
        )
        session.add(customer)
        await session.flush()
    else:
        customer.full_name = sanitize_text(payload.customer_name) or customer.full_name
        customer.phone = sanitize_text(payload.customer_phone) or customer.phone
        customer.whatsapp_opt_in = payload.whatsapp_opt_in or customer.whatsapp_opt_in
        if customer_user_id and not customer.user_id:
            customer.user_id = customer_user_id

    if payload.save_address:
        session.add(
            CustomerAddress(
                customer_id=customer.id,
                full_name=sanitize_text(payload.customer_name),
                phone=sanitize_text(payload.customer_phone),
                house_building=sanitize_text(payload.shipping_house_building),
                street=sanitize_text(payload.shipping_street),
                landmark=sanitize_text(payload.shipping_landmark) or None,
                city=sanitize_text(payload.shipping_city),
                state=sanitize_text(payload.shipping_state),
                pincode=sanitize_text(payload.shipping_pincode),
                country=sanitize_text(payload.shipping_country) or "India",
                is_default=True,
            )
        )

    order_num = _generate_order_number()
    is_cod = payload.payment_method == "cod"

    order = Order(
        order_number=order_num,
        idempotency_key=payload.idempotency_key,
        customer_id=customer.id,
        customer_name=sanitize_text(payload.customer_name),
        customer_email=email_clean,
        customer_phone=sanitize_text(payload.customer_phone),
        whatsapp_opt_in=payload.whatsapp_opt_in,
        shipping_house_building=sanitize_text(payload.shipping_house_building),
        shipping_street=sanitize_text(payload.shipping_street),
        shipping_landmark=sanitize_text(payload.shipping_landmark) or None,
        shipping_city=sanitize_text(payload.shipping_city),
        shipping_state=sanitize_text(payload.shipping_state),
        shipping_pincode=sanitize_text(payload.shipping_pincode),
        shipping_country=sanitize_text(payload.shipping_country) or "India",
        currency="INR",
        subtotal=quote["subtotal"],
        discount_amount=quote["discount_amount"],
        coupon_code=quote["coupon_code"],
        tax_amount=quote["tax_amount"],
        shipping_charge=quote["shipping_charge"],
        cod_fee=quote["cod_fee"],
        total_amount=quote["total_amount"],
        payment_method=payload.payment_method,
        order_status="Confirmed" if is_cod else "Pending Payment",
        payment_status="cod_pending" if is_cod else "pending",
        shipping_status="not_created",
        refund_status="none",
        selected_courier_id=chosen_courier.get("courier_company_id") if chosen_courier else payload.selected_courier_id,
        selected_courier_name=chosen_courier.get("courier_name") if chosen_courier else payload.selected_courier_name,
        estimated_delivery_date=chosen_courier.get("etd") if chosen_courier else None,
        stock_reserved=not is_cod,
        stock_deducted=is_cod,
    )
    session.add(order)
    await session.flush()

    # 4. Create OrderItems and reserve or deduct stock atomically
    for item in cart.items:
        v = item.variant
        p = v.product
        primary_img = p.images[0].image_url if p and p.images else None
        session.add(
            OrderItem(
                order_id=order.id,
                product_id=p.id if p else None,
                variant_id=v.id,
                product_name=p.name if p else v.sku,
                variant_label=v.size_label,
                sku=v.sku,
                image_url=primary_img,
                unit_price=v.price,
                quantity=item.quantity,
                line_total=(v.price * item.quantity).quantize(Decimal("0.01")),
                is_returnable=v.is_returnable,
            )
        )
        if is_cod:
            await confirm_deduction(session, v.id, item.quantity, order.order_number, was_reserved=False, actor="cod_order")
        else:
            await reserve_stock(session, v.id, item.quantity, order.order_number, actor="prepaid_checkout")

    if quote["coupon_code"]:
        coupon = await session.scalar(select(Coupon).where(Coupon.code == quote["coupon_code"]))
        if coupon:
            coupon.times_used += 1

    # 5. Create Payment record (COD stays strictly separate from Razorpay)
    payment: Payment
    if is_cod:
        payment = Payment(
            order_id=order.id,
            provider="cod",
            mode=razorpay_service.mode,
            idempotency_key=f"pay_{payload.idempotency_key}",
            amount=order.total_amount,
            currency="INR",
            method="cod",
            status="cod_pending",
        )
        session.add(payment)
        session.add(CODReconciliation(order_id=order.id, cod_amount=order.total_amount, collection_status="pending_collection"))
        session.add(
            OrderStatusHistory(
                order_id=order.id,
                order_status="Confirmed",
                payment_status="cod_pending",
                shipping_status="not_created",
                note="COD order confirmed and inventory deducted.",
                actor="customer",
            )
        )
        # Clear cart on confirmed COD order
        for ci in list(cart.items):
            await session.delete(ci)
        cart.coupon_code = None
        await notification_service.dispatch_order_event(session, order, "order_confirmation")
    else:
        rzp_order = await razorpay_service.create_order(
            amount_inr=order.total_amount,
            receipt=order.order_number,
            notes={"order_number": order.order_number, "customer_email": order.customer_email},
        )
        payment = Payment(
            order_id=order.id,
            provider="razorpay",
            mode=rzp_order.get("mode", razorpay_service.mode),
            idempotency_key=f"pay_{payload.idempotency_key}",
            razorpay_order_id=rzp_order["id"],
            amount=order.total_amount,
            currency="INR",
            status="created",
            raw_response_json=str(rzp_order),
        )
        session.add(payment)
        session.add(
            OrderStatusHistory(
                order_id=order.id,
                order_status="Pending Payment",
                payment_status="pending",
                shipping_status="not_created",
                note=f"Razorpay order {rzp_order['id']} initialized; stock reserved.",
                actor="system",
            )
        )

    await session.commit()
    await session.refresh(order)
    await session.refresh(payment)
    return {"order": order, "payment": payment, "idempotent_replay": False}


async def mark_payment_authorized(
    session: AsyncSession,
    order: Order,
    payment: Payment,
    razorpay_payment_id: str,
    razorpay_signature: Optional[str],
    method: Optional[str] = None,
    actor: str = "razorpay_authorized",
) -> Order:
    """Record payment as authorized without marking it captured/paid."""
    if order.payment_status == "captured":
        return order

    payment.razorpay_payment_id = razorpay_payment_id
    if razorpay_signature:
        payment.razorpay_signature = razorpay_signature
    if method:
        payment.method = method
    payment.status = "authorized"

    order.payment_status = "authorized"
    if order.order_status in ("Pending Payment", "Payment Failed"):
        order.order_status = "Authorized"

    session.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status=order.order_status,
            payment_status="authorized",
            shipping_status=order.shipping_status,
            note=f"Razorpay payment {razorpay_payment_id} authorized; awaiting capture confirmation.",
            actor=actor,
        )
    )
    await session.commit()
    return order


async def confirm_prepaid_order(
    session: AsyncSession,
    order: Order,
    payment: Payment,
    razorpay_payment_id: str,
    razorpay_signature: Optional[str],
    method: Optional[str] = None,
    actor: str = "razorpay_verify",
) -> Order:
    if order.payment_status == "captured" and order.stock_deducted:
        return order

    payment.razorpay_payment_id = razorpay_payment_id
    if razorpay_signature:
        payment.razorpay_signature = razorpay_signature
    if method:
        payment.method = method
    payment.status = "captured"
    payment.verified_at = datetime.now(timezone.utc)

    order.payment_status = "captured"
    if order.order_status in ("Pending Payment", "Payment Failed", "Authorized"):
        order.order_status = "Confirmed"

    if not order.stock_deducted:
        for item in order.items:
            if item.variant_id:
                await confirm_deduction(
                    session,
                    item.variant_id,
                    item.quantity,
                    order.order_number,
                    was_reserved=order.stock_reserved,
                    actor=actor,
                )
        order.stock_reserved = False
        order.stock_deducted = True

    session.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status=order.order_status,
            payment_status="captured",
            shipping_status=order.shipping_status,
            note=f"Razorpay payment {razorpay_payment_id} verified & captured.",
            actor=actor,
        )
    )

    # Clear active cart for this customer if any
    if order.customer_id:
        carts = (await session.scalars(select(Cart).where(Cart.customer_id == order.customer_id))).all()
        for c in carts:
            items = (await session.scalars(select(CartItem).where(CartItem.cart_id == c.id))).all()
            for ci in items:
                await session.delete(ci)

    await notification_service.dispatch_order_event(session, order, "payment_success")
    await notification_service.dispatch_order_event(session, order, "order_confirmation")
    await session.commit()
    return order


async def cancel_order(
    session: AsyncSession,
    order: Order,
    reason: str,
    actor: str = "admin",
) -> Order:
    if order.order_status == "Cancelled":
        return order
    if order.order_status in ("Delivered", "Returned"):
        raise ValueError("Delivered or returned orders cannot be cancelled; use returns flow.")

    if order.stock_deducted:
        for item in order.items:
            if item.variant_id:
                await restore_stock(
                    session,
                    item.variant_id,
                    item.quantity,
                    order.order_number,
                    reason=f"Order cancelled: {reason}",
                    actor=actor,
                )
        order.stock_deducted = False
    elif order.stock_reserved:
        for item in order.items:
            if item.variant_id:
                await release_reservation(
                    session,
                    item.variant_id,
                    item.quantity,
                    order.order_number,
                    actor=actor,
                )
        order.stock_reserved = False

    order.order_status = "Cancelled"
    if order.payment_status in ("pending", "created", "failed"):
        order.payment_status = "cancelled"
        pending_payments = (
            await session.scalars(select(Payment).where(Payment.order_id == order.id))
        ).all()
        for p in pending_payments:
            if p.status in ("created", "pending", "attempted", "failed"):
                p.status = "cancelled"
    session.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status="Cancelled",
            payment_status=order.payment_status,
            shipping_status=order.shipping_status,
            note=reason,
            actor=actor,
        )
    )
    await notification_service.dispatch_order_event(session, order, "cancelled")
    await session.commit()
    return order
