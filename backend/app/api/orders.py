from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import Order, Shipment
from app.schemas import ReturnCreateRequest
from app.services.order_service import cancel_order
from app.services.return_service import initiate_return

router = APIRouter(tags=["orders"])


@router.get("/orders/{order_number}")
async def get_order_details(
    order_number: str,
    email: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(
        select(Order)
        .options(
            selectinload(Order.items),
            selectinload(Order.payments),
            selectinload(Order.shipments).selectinload(Shipment.tracking_events),
            selectinload(Order.status_history),
            selectinload(Order.returns),
            selectinload(Order.refunds),
        )
        .where(Order.order_number == order_number)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Optional email match check if supplied
    if email and order.customer_email.lower() != email.strip().lower():
        raise HTTPException(status_code=403, detail="Email does not match this order")

    return {
        "order": {
            "id": order.id,
            "order_number": order.order_number,
            "order_status": order.order_status,
            "payment_status": order.payment_status,
            "shipping_status": order.shipping_status,
            "refund_status": order.refund_status,
            "payment_method": order.payment_method,
            "customer_name": order.customer_name,
            "customer_email": order.customer_email,
            "customer_phone": order.customer_phone,
            "shipping_address": {
                "house_building": order.shipping_house_building,
                "street": order.shipping_street,
                "landmark": order.shipping_landmark,
                "city": order.shipping_city,
                "state": order.shipping_state,
                "pincode": order.shipping_pincode,
                "country": order.shipping_country,
            },
            "subtotal": float(order.subtotal),
            "discount_amount": float(order.discount_amount),
            "coupon_code": order.coupon_code,
            "tax_amount": float(order.tax_amount),
            "shipping_charge": float(order.shipping_charge),
            "cod_fee": float(order.cod_fee),
            "total_amount": float(order.total_amount),
            "selected_courier_name": order.selected_courier_name,
            "estimated_delivery_date": order.estimated_delivery_date,
            "created_at": order.created_at.isoformat(),
            "items": [
                {
                    "id": i.id,
                    "product_name": i.product_name,
                    "variant_label": i.variant_label,
                    "sku": i.sku,
                    "image_url": i.image_url,
                    "unit_price": float(i.unit_price),
                    "quantity": i.quantity,
                    "line_total": float(i.line_total),
                    "is_returnable": i.is_returnable,
                }
                for i in order.items
            ],
            "payments": [
                {
                    "provider": p.provider,
                    "mode": p.mode,
                    "razorpay_order_id": p.razorpay_order_id,
                    "razorpay_payment_id": p.razorpay_payment_id,
                    "method": p.method,
                    "amount": float(p.amount),
                    "status": p.status,
                }
                for p in order.payments
            ],
            "shipments": [
                {
                    "shipment_type": s.shipment_type,
                    "shiprocket_order_id": s.shiprocket_order_id,
                    "shiprocket_shipment_id": s.shiprocket_shipment_id,
                    "courier_name": s.courier_name,
                    "awb_code": s.awb_code,
                    "status": s.status,
                    "pickup_status": s.pickup_status,
                    "tracking_url": s.tracking_url,
                    "label_url": s.label_url,
                    "invoice_url": s.invoice_url,
                    "pickup_scheduled_date": s.pickup_scheduled_date,
                    "rto_status": s.rto_status,
                    "events": [
                        {
                            "status": ev.status,
                            "activity": ev.activity,
                            "location": ev.location,
                            "event_time": ev.event_time.isoformat(),
                        }
                        for ev in s.tracking_events
                    ],
                }
                for s in order.shipments
            ],
            "timeline": [
                {
                    "order_status": h.order_status,
                    "payment_status": h.payment_status,
                    "shipping_status": h.shipping_status,
                    "note": h.note,
                    "actor": h.actor,
                    "created_at": h.created_at.isoformat(),
                }
                for h in order.status_history
            ],
            "returns": [
                {
                    "rma_number": r.rma_number,
                    "status": r.status,
                    "reason": r.reason,
                    "inspection_status": r.inspection_status,
                }
                for r in order.returns
            ],
            "refunds": [
                {
                    "razorpay_refund_id": rf.razorpay_refund_id,
                    "amount": float(rf.amount),
                    "refund_type": rf.refund_type,
                    "status": rf.status,
                }
                for rf in order.refunds
            ],
        }
    }


@router.post("/orders/{order_number}/cancel")
async def customer_cancel_order(
    order_number: str,
    email: str = Query(...),
    reason: str = Query(default="Cancelled by customer"),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(
        select(Order).options(selectinload(Order.items)).where(Order.order_number == order_number)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.customer_email.lower() != email.strip().lower():
        raise HTTPException(status_code=403, detail="Email verification failed")
    if order.shipping_status in ("shipped", "in_transit", "out_for_delivery", "delivered"):
        raise HTTPException(status_code=400, detail="Order has already shipped and cannot be cancelled directly")

    try:
        await cancel_order(db, order, reason=reason, actor="customer")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {"cancelled": True, "order_number": order.order_number, "order_status": order.order_status}


@router.post("/returns")
async def create_return_request(payload: ReturnCreateRequest, db: AsyncSession = Depends(get_db)):
    order = await db.scalar(
        select(Order).options(selectinload(Order.items)).where(Order.order_number == payload.order_number)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.customer_email.lower() != payload.email.lower().strip():
        raise HTTPException(status_code=403, detail="Email does not match order")

    try:
        ret = await initiate_return(db, order, payload.reason, payload.items)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "rma_number": ret.rma_number,
        "status": ret.status,
        "eligibility_verified": ret.eligibility_verified,
    }
