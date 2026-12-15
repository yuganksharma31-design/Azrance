import json
import secrets
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.logging import log_event
from app.models import (
    Order,
    OrderStatusHistory,
    Payment,
    PaymentWebhookEvent,
    Refund,
)
from app.schemas import RazorpayFailureRequest, RazorpayVerifyRequest
from app.services.notification_service import notification_service
from app.services.order_service import confirm_prepaid_order, mark_payment_authorized
from app.services.razorpay_service import razorpay_service

router = APIRouter(tags=["payments"])


@router.post("/payments/razorpay/verify")
async def verify_razorpay_payment(
    payload: RazorpayVerifyRequest,
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.payments))
        .where(Order.order_number == payload.order_number)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    payment = await db.scalar(
        select(Payment).where(
            Payment.order_id == order.id,
            Payment.razorpay_order_id == payload.razorpay_order_id,
        )
    )
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")

    if payment.status == "captured" and order.payment_status == "captured":
        return {
            "verified": True,
            "captured": True,
            "order_number": order.order_number,
            "order_status": order.order_status,
            "payment_status": order.payment_status,
            "razorpay_payment_id": payment.razorpay_payment_id,
        }

    if not razorpay_service.verify_checkout_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    ):
        payment.status = "failed"
        payment.failure_reason = "Invalid Razorpay signature"
        order.payment_status = "failed"
        order.order_status = "Payment Failed"
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                order_status="Payment Failed",
                payment_status="failed",
                shipping_status=order.shipping_status,
                note="Razorpay signature verification failed.",
                actor="security",
            )
        )
        await db.commit()
        log_event("razorpay_signature_failed", order_number=order.order_number, razorpay_order_id=payload.razorpay_order_id)
        raise HTTPException(status_code=400, detail="Payment signature verification failed")

    # Fetch authoritative remote payment status from Razorpay
    remote = await razorpay_service.fetch_payment(payload.razorpay_payment_id)
    remote_status = remote.get("status")
    remote_amount = remote.get("amount")
    expected_paise = int((payment.amount * 100).to_integral_value())
    if remote_amount is not None and int(remote_amount) != expected_paise:
        raise HTTPException(status_code=400, detail="Payment amount mismatch detected")
    if remote.get("currency") and remote.get("currency") != payment.currency:
        raise HTTPException(status_code=400, detail="Payment currency mismatch detected")

    method = payload.payment_method or remote.get("method")

    # Never confuse authorized with captured
    if remote_status == "authorized" and not remote.get("captured"):
        await mark_payment_authorized(
            session=db,
            order=order,
            payment=payment,
            razorpay_payment_id=payload.razorpay_payment_id,
            razorpay_signature=payload.razorpay_signature,
            method=method,
            actor="razorpay_checkout_verify",
        )
        log_event("razorpay_payment_authorized", order_number=order.order_number, razorpay_payment_id=payload.razorpay_payment_id)
        return {
            "verified": True,
            "captured": False,
            "order_number": order.order_number,
            "order_status": order.order_status,
            "payment_status": order.payment_status,
            "razorpay_payment_id": payment.razorpay_payment_id,
        }

    if remote_status != "captured" and not remote.get("captured"):
        raise HTTPException(status_code=400, detail=f"Payment not captured (status={remote_status})")

    await confirm_prepaid_order(
        session=db,
        order=order,
        payment=payment,
        razorpay_payment_id=payload.razorpay_payment_id,
        razorpay_signature=payload.razorpay_signature,
        method=method,
        actor="razorpay_checkout_verify",
    )
    log_event("razorpay_payment_captured", order_number=order.order_number, razorpay_payment_id=payment.razorpay_payment_id)
    return {
        "verified": True,
        "captured": True,
        "order_number": order.order_number,
        "order_status": order.order_status,
        "payment_status": order.payment_status,
        "razorpay_payment_id": payment.razorpay_payment_id,
    }


@router.post("/payments/razorpay/failure")
async def record_payment_failure(
    payload: RazorpayFailureRequest,
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(select(Order).where(Order.order_number == payload.order_number))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    payment = await db.scalar(
        select(Payment).where(
            Payment.order_id == order.id,
            Payment.razorpay_order_id == payload.razorpay_order_id,
        )
    )
    if payment and payment.status != "captured":
        payment.status = "failed"
        payment.failure_reason = payload.reason
        if payload.razorpay_payment_id:
            payment.razorpay_payment_id = payload.razorpay_payment_id

    if order.payment_status != "captured":
        order.payment_status = "failed"
        order.order_status = "Payment Failed"
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                order_status="Payment Failed",
                payment_status="failed",
                shipping_status=order.shipping_status,
                note=f"Payment failed: {payload.reason}",
                actor="customer",
            )
        )
        await notification_service.dispatch_order_event(db, order, "payment_failure")
    await db.commit()
    return {"recorded": True, "order_status": order.order_status, "payment_status": order.payment_status}


@router.post("/payments/razorpay/retry/{order_number}")
async def retry_razorpay_payment(order_number: str, db: AsyncSession = Depends(get_db)):
    order = await db.scalar(select(Order).where(Order.order_number == order_number))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.payment_method != "razorpay":
        raise HTTPException(status_code=400, detail="Only Razorpay orders support online payment retry")
    if order.payment_status == "captured":
        raise HTTPException(status_code=400, detail="Order is already paid")

    rzp_order = await razorpay_service.create_order(
        amount_inr=order.total_amount,
        receipt=f"{order.order_number}-R{secrets.randbelow(900)+100}",
        notes={"order_number": order.order_number, "retry": "true"},
    )
    payment = Payment(
        order_id=order.id,
        provider="razorpay",
        mode=rzp_order.get("mode", razorpay_service.mode),
        razorpay_order_id=rzp_order["id"],
        amount=order.total_amount,
        currency="INR",
        status="created",
        raw_response_json=json.dumps(rzp_order),
    )
    db.add(payment)
    order.order_status = "Pending Payment"
    order.payment_status = "pending"
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status="Pending Payment",
            payment_status="pending",
            shipping_status=order.shipping_status,
            note=f"Payment retry initiated ({rzp_order['id']}).",
            actor="customer",
        )
    )
    await db.commit()
    return {
        "order_number": order.order_number,
        "razorpay": {
            "key_id": razorpay_service.settings.RAZORPAY_KEY_ID or "rzp_test_mock_azrance",
            "order_id": rzp_order["id"],
            "amount_paise": int(float(order.total_amount) * 100),
            "currency": "INR",
            "mode": payment.mode,
        },
    }


@router.post("/payments/razorpay/mock-complete/{order_number}")
async def mock_complete_payment(order_number: str, method: str = "upi", db: AsyncSession = Depends(get_db)):
    """Explicitly gated helper available ONLY in mock mode to simulate Razorpay checkout completion."""
    if razorpay_service.mode != "mock":
        raise HTTPException(status_code=403, detail="Mock payment endpoint is disabled outside mock mode")
    order = await db.scalar(
        select(Order).options(selectinload(Order.items), selectinload(Order.payments)).where(Order.order_number == order_number)
    )
    if not order or not order.payments:
        raise HTTPException(status_code=404, detail="Order or payment not found")
    payment = sorted(order.payments, key=lambda p: p.id)[-1]
    pay_id = f"pay_mock_{secrets.token_hex(8)}"
    sig = razorpay_service.generate_mock_signature(payment.razorpay_order_id, pay_id)
    await confirm_prepaid_order(db, order, payment, pay_id, sig, method=method, actor="mock_razorpay_checkout")
    return {"verified": True, "mode": "mock", "razorpay_payment_id": pay_id, "order_status": order.order_status}


@router.post("/payments/razorpay/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str = Header(default=""),
    x_razorpay_event_id: str = Header(default=""),
    db: AsyncSession = Depends(get_db),
):
    raw_body = await request.body()
    if not razorpay_service.verify_webhook_signature(raw_body, x_razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    data = json.loads(raw_body.decode("utf-8"))
    event_type = data.get("event", "")
    event_id = x_razorpay_event_id or data.get("event_id") or f"{event_type}:{data.get('created_at', '')}"

    # Deduplicate webhook event
    existing_evt = await db.scalar(
        select(PaymentWebhookEvent).where(PaymentWebhookEvent.event_id == event_id)
    )
    if existing_evt:
        return {"status": "duplicate_ignored", "event_id": event_id}

    payload_entity = data.get("payload", {})
    pay_entity = payload_entity.get("payment", {}).get("entity", {})
    ord_entity = payload_entity.get("order", {}).get("entity", {})
    ref_entity = payload_entity.get("refund", {}).get("entity", {})

    rzp_order_id = pay_entity.get("order_id") or ord_entity.get("id")
    rzp_payment_id = pay_entity.get("id") or ref_entity.get("payment_id")

    evt = PaymentWebhookEvent(
        provider="razorpay",
        event_id=event_id,
        event_type=event_type,
        razorpay_order_id=rzp_order_id,
        razorpay_payment_id=rzp_payment_id,
        signature_verified=True,
        processed=False,
        payload_json=raw_body.decode("utf-8"),
    )
    db.add(evt)
    await db.flush()

    note = f"Event {event_type} logged"
    if event_type == "payment.authorized" and rzp_order_id:
        payment = await db.scalar(select(Payment).where(Payment.razorpay_order_id == rzp_order_id))
        if payment and payment.status != "captured":
            order = await db.scalar(select(Order).where(Order.id == payment.order_id))
            if order:
                await mark_payment_authorized(
                    db,
                    order,
                    payment,
                    rzp_payment_id or payment.razorpay_payment_id or "",
                    payment.razorpay_signature,
                    method=pay_entity.get("method"),
                    actor="webhook:payment.authorized",
                )
                note = f"Order {order.order_number} authorized via webhook (awaiting capture)"
    elif event_type in ("payment.captured", "order.paid") and rzp_order_id:
        payment = await db.scalar(select(Payment).where(Payment.razorpay_order_id == rzp_order_id))
        if payment:
            order = await db.scalar(
                select(Order).options(selectinload(Order.items)).where(Order.id == payment.order_id)
            )
            if order:
                await confirm_prepaid_order(
                    db,
                    order,
                    payment,
                    rzp_payment_id or payment.razorpay_payment_id or "",
                    payment.razorpay_signature,
                    method=pay_entity.get("method"),
                    actor=f"webhook:{event_type}",
                )
                note = f"Order {order.order_number} confirmed via webhook"
    elif event_type == "payment.failed" and rzp_order_id:
        payment = await db.scalar(select(Payment).where(Payment.razorpay_order_id == rzp_order_id))
        if payment and payment.status != "captured":
            payment.status = "failed"
            payment.failure_reason = pay_entity.get("error_description") or "Payment failed"
            order = await db.scalar(select(Order).where(Order.id == payment.order_id))
            if order and order.payment_status != "captured":
                order.payment_status = "failed"
                order.order_status = "Payment Failed"
                await notification_service.dispatch_order_event(db, order, "payment_failure")
            note = "Failure recorded via webhook"
    elif event_type in ("refund.created", "refund.processed") and ref_entity.get("id"):
        refund = await db.scalar(select(Refund).where(Refund.razorpay_refund_id == ref_entity["id"]))
        if refund:
            refund.status = "processed" if event_type == "refund.processed" else "pending"
            note = f"Refund {refund.razorpay_refund_id} marked {refund.status}"

    evt.processed = True
    evt.processing_note = note
    await db.commit()
    log_event("razorpay_webhook_processed", event_type=event_type, event_id=event_id, note=note)
    return {"status": "processed", "event_id": event_id, "note": note}
