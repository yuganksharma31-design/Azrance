from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import secrets
from typing import Any, Dict, List, Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.models import (
    Order,
    OrderItem,
    OrderStatusHistory,
    Payment,
    Refund,
    ReturnRequest,
    Shipment,
)
from app.services.inventory_service import restore_stock
from app.services.notification_service import notification_service
from app.services.razorpay_service import razorpay_service
from app.services.shiprocket_service import shiprocket_service


def check_return_eligibility(order: Order, requested_items: List[Dict[str, Any]]) -> tuple[bool, str]:
    settings = get_settings()
    if order.order_status != "Delivered":
        return False, "Returns can only be requested after the order has been delivered."

    # Check return window (default 5 days from AZRANCE refund policy)
    delivery_ref = order.updated_at or order.created_at
    if delivery_ref.tzinfo is None:
        delivery_ref = delivery_ref.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > delivery_ref + timedelta(days=settings.RETURN_WINDOW_DAYS):
        return False, f"The {settings.RETURN_WINDOW_DAYS}-day return window has expired."

    item_map = {it.id: it for it in order.items}
    for req in requested_items:
        oid = req.get("order_item_id")
        it: Optional[OrderItem] = item_map.get(oid)
        if not it:
            return False, f"Order item {oid} does not belong to order {order.order_number}."
        if not it.is_returnable or "8 ml" in it.variant_label.lower() or "8ml" in it.variant_label.lower():
            return False, f"{it.product_name} ({it.variant_label}) is non-returnable per AZRANCE Return Policy (paid testers & non-returnable items)."

    return True, "Eligible under AZRANCE 5-day unopened/unused return policy."


async def initiate_return(
    session: AsyncSession,
    order: Order,
    reason: str,
    requested_items: List[Dict[str, Any]],
) -> ReturnRequest:
    eligible, msg = check_return_eligibility(order, requested_items)
    if not eligible:
        raise ValueError(msg)

    rma = f"RMA-{datetime.now(timezone.utc).strftime('%y%m%d')}-{secrets.randbelow(9000) + 1000}"
    ret = ReturnRequest(
        rma_number=rma,
        order_id=order.id,
        customer_id=order.customer_id,
        reason=reason,
        items_json=json.dumps(requested_items),
        status="Requested",
        inspection_status="pending",
        eligibility_verified=True,
    )
    session.add(ret)
    order.order_status = "Return Requested"
    session.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status="Return Requested",
            payment_status=order.payment_status,
            shipping_status=order.shipping_status,
            note=f"Return {rma} requested: {reason}",
            actor="customer",
        )
    )
    await session.commit()
    await session.refresh(ret)
    return ret


async def approve_return_and_schedule_reverse_pickup(
    session: AsyncSession,
    ret: ReturnRequest,
    actor: str,
) -> ReturnRequest:
    order = await session.scalar(
        select(Order).options(selectinload(Order.items)).where(Order.id == ret.order_id)
    )
    if not order:
        raise ValueError("Order not found")

    sr_res = await shiprocket_service.create_return_order(
        {
            "order_id": f"{order.order_number}-RET-{ret.id}",
            "order_date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "pickup_customer_name": order.customer_name,
            "pickup_address": f"{order.shipping_house_building}, {order.shipping_street}",
            "pickup_city": order.shipping_city,
            "pickup_state": order.shipping_state,
            "pickup_pincode": order.shipping_pincode,
            "pickup_email": order.customer_email,
            "pickup_phone": order.customer_phone,
            "shipping_customer_name": "AZRANCE Returns Desk",
            "shipping_address": "Malad West, Mumbai",
            "shipping_city": "Mumbai",
            "shipping_state": "Maharashtra",
            "shipping_pincode": "400095",
            "shipping_country": "India",
            "sub_total": float(order.subtotal),
        }
    )

    rev_ship = Shipment(
        order_id=order.id,
        provider="shiprocket",
        mode=sr_res.get("mode", shiprocket_service.mode),
        shipment_type="reverse",
        shiprocket_order_id=str(sr_res.get("order_id")),
        shiprocket_shipment_id=str(sr_res.get("shipment_id")),
        status="Reverse Pickup Scheduled",
        pickup_status="scheduled",
        raw_response_json=json.dumps(sr_res),
    )
    session.add(rev_ship)
    await session.flush()

    ret.status = "Reverse Pickup Scheduled"
    ret.reverse_shipment_id = rev_ship.id
    order.shipping_status = "return_pickup_scheduled"
    session.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status=order.order_status,
            payment_status=order.payment_status,
            shipping_status="return_pickup_scheduled",
            note=f"Return {ret.rma_number} approved; reverse pickup scheduled ({rev_ship.shiprocket_shipment_id}).",
            actor=actor,
        )
    )
    await session.commit()
    await session.refresh(ret)
    return ret


async def process_refund(
    session: AsyncSession,
    order: Order,
    amount_inr: Decimal,
    reason: str,
    actor: str,
    return_request: Optional[ReturnRequest] = None,
    restock_items: bool = False,
) -> Refund:
    if amount_inr <= Decimal("0.00") or amount_inr > order.total_amount:
        raise ValueError("Invalid refund amount")

    captured_payment = await session.scalar(
        select(Payment).where(
            Payment.order_id == order.id,
            Payment.provider == "razorpay",
            Payment.status == "captured",
        )
    )

    refund_type = "full" if amount_inr >= order.total_amount else "partial"
    rzp_refund_id: Optional[str] = None
    raw_resp: Optional[str] = None
    status = "processed"

    if captured_payment and captured_payment.razorpay_payment_id:
        resp = await razorpay_service.create_refund(
            captured_payment.razorpay_payment_id,
            amount_inr,
            notes={"order_number": order.order_number, "reason": reason},
        )
        rzp_refund_id = resp.get("id")
        raw_resp = json.dumps(resp)
        status = resp.get("status", "processed")
    elif order.payment_method == "cod":
        # COD refund via bank/UPI payout tracked manually
        rzp_refund_id = f"cod_payout_{secrets.token_hex(6)}"
        raw_resp = json.dumps({"method": "manual_cod_bank_payout", "note": reason})
    else:
        raise ValueError("No captured prepaid payment or eligible COD order found for refund")

    refund = Refund(
        order_id=order.id,
        payment_id=captured_payment.id if captured_payment else None,
        return_id=return_request.id if return_request else None,
        razorpay_refund_id=rzp_refund_id,
        amount=amount_inr,
        refund_type=refund_type,
        status=status,
        reason=reason,
        raw_response_json=raw_resp,
    )
    session.add(refund)

    order.refund_status = "refunded" if refund_type == "full" else "partially_refunded"
    order.payment_status = "refunded" if refund_type == "full" else "partially_refunded"
    if return_request:
        return_request.status = "Refunded"
        return_request.inspection_status = "passed"
        order.order_status = "Returned"
        order.shipping_status = "returned"

    if restock_items:
        for item in order.items:
            if item.variant_id:
                await restore_stock(
                    session,
                    item.variant_id,
                    item.quantity,
                    order.order_number,
                    reason=f"Returned & inspected ({reason})",
                    actor=actor,
                )

    session.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status=order.order_status,
            payment_status=order.payment_status,
            shipping_status=order.shipping_status,
            note=f"{refund_type.title()} refund of Rs. {amount_inr} processed ({rzp_refund_id}).",
            actor=actor,
        )
    )
    await notification_service.dispatch_order_event(
        session,
        order,
        "refund_completed",
        extra_context={"refund_amount": str(amount_inr)},
    )
    await session.commit()
    await session.refresh(refund)
    return refund
