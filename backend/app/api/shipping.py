from datetime import datetime, timezone
import hmac
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.database import get_db
from app.core.logging import log_event
from app.models import CODReconciliation, Order, OrderStatusHistory, Shipment, ShipmentTrackingEvent
from app.services.notification_service import notification_service
from app.services.shiprocket_service import shiprocket_service

router = APIRouter(prefix="/shipping", tags=["shipping"])


@router.get("/serviceability")
async def check_pincode_serviceability(
    pincode: str = Query(..., min_length=4, max_length=10),
    weight_grams: int = Query(default=280, ge=50, le=20000),
    cod: bool = Query(default=False),
    contains_alcohol: bool = Query(default=True),
):
    result = await shiprocket_service.check_serviceability(
        delivery_pincode=pincode,
        weight_kg=max(0.25, weight_grams / 1000.0),
        cod=cod,
        contains_alcohol=contains_alcohol,
    )
    return result


@router.get("/track/{order_number}")
async def track_order_shipment(order_number: str, db: AsyncSession = Depends(get_db)):
    order = await db.scalar(
        select(Order)
        .options(selectinload(Order.shipments).selectinload(Shipment.tracking_events))
        .where(Order.order_number == order_number)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if not order.shipments:
        return {
            "order_number": order.order_number,
            "shipping_status": order.shipping_status,
            "estimated_delivery_date": order.estimated_delivery_date,
            "shipment": None,
            "events": [],
        }

    shipment = sorted(order.shipments, key=lambda s: s.id)[-1]
    if shipment.awb_code:
        live = await shiprocket_service.track_by_awb(shipment.awb_code)
        td = live.get("tracking_data", {})
        if td.get("track_url"):
            shipment.tracking_url = td["track_url"]
        activities = td.get("shipment_track_activities", [])
        if activities and not shipment.tracking_events:
            for act in activities:
                try:
                    evt_dt = datetime.strptime(act["date"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
                except Exception:
                    evt_dt = datetime.now(timezone.utc)
                db.add(
                    ShipmentTrackingEvent(
                        shipment_id=shipment.id,
                        status=act.get("status", "In Transit"),
                        activity=act.get("activity", "Transit update"),
                        location=act.get("location"),
                        event_time=evt_dt,
                    )
                )
            await db.commit()
            await db.refresh(shipment)

    return {
        "order_number": order.order_number,
        "shipping_status": order.shipping_status,
        "estimated_delivery_date": order.estimated_delivery_date,
        "shipment": {
            "shiprocket_order_id": shipment.shiprocket_order_id,
            "shiprocket_shipment_id": shipment.shiprocket_shipment_id,
            "awb_code": shipment.awb_code,
            "courier_name": shipment.courier_name,
            "status": shipment.status,
            "pickup_status": shipment.pickup_status,
            "tracking_url": shipment.tracking_url,
            "label_url": shipment.label_url,
            "invoice_url": shipment.invoice_url,
            "pickup_scheduled_date": shipment.pickup_scheduled_date,
            "rto_status": shipment.rto_status,
        },
        "events": [
            {
                "status": ev.status,
                "activity": ev.activity,
                "location": ev.location,
                "event_time": ev.event_time.isoformat(),
            }
            for ev in shipment.tracking_events
        ],
    }


@router.post("/webhook")
async def shiprocket_webhook(
    payload: dict,
    x_api_key: str = Header(default=""),
    db: AsyncSession = Depends(get_db),
):
    settings = get_settings()
    if settings.SHIPROCKET_WEBHOOK_TOKEN:
        if not x_api_key or not hmac.compare_digest(x_api_key, settings.SHIPROCKET_WEBHOOK_TOKEN):
            raise HTTPException(status_code=401, detail="Invalid Shiprocket webhook token")

    awb = payload.get("awb") or payload.get("awb_code")
    sr_order_id = str(payload.get("order_id") or "")
    current_status = (payload.get("current_status") or payload.get("status") or "").strip()

    shipment = None
    if awb:
        shipment = await db.scalar(
            select(Shipment)
            .options(selectinload(Shipment.tracking_events))
            .where(Shipment.awb_code == awb)
        )
    elif sr_order_id:
        shipment = await db.scalar(
            select(Shipment)
            .options(selectinload(Shipment.tracking_events))
            .where(Shipment.shiprocket_order_id == sr_order_id)
        )

    if not shipment:
        return {"status": "ignored", "reason": "Shipment not found for webhook payload"}

    order = await db.scalar(select(Order).where(Order.id == shipment.order_id))
    if not order:
        return {"status": "ignored"}

    if current_status:
        shipment.status = current_status

    activity_text = payload.get("activity") or f"Courier status: {current_status}"
    location_text = payload.get("location") or payload.get("city")
    already_logged = any(
        ev.status == current_status and ev.activity == activity_text
        for ev in shipment.tracking_events[:5]
    )
    if not already_logged and current_status:
        db.add(
            ShipmentTrackingEvent(
                shipment_id=shipment.id,
                status=current_status,
                activity=activity_text,
                location=location_text,
                event_time=datetime.now(timezone.utc),
            )
        )

    st_low = current_status.lower()
    if "rto" in st_low:
        is_rto_del = "delivered" in st_low
        order.order_status = "RTO Delivered" if is_rto_del else "RTO Initiated"
        order.shipping_status = "rto_delivered" if is_rto_del else "rto_initiated"
        shipment.rto_status = current_status
    elif "return" in st_low:
        order.order_status = "Returned"
        order.shipping_status = "returned"
    elif "cancel" in st_low:
        order.shipping_status = "cancelled"
    elif "delivered" in st_low:
        order.order_status = "Delivered"
        order.shipping_status = "delivered"
        if order.payment_method == "cod":
            cod_rec = await db.scalar(select(CODReconciliation).where(CODReconciliation.order_id == order.id))
            if cod_rec and cod_rec.collection_status == "pending_collection":
                cod_rec.collection_status = "collected_by_courier"
        await notification_service.dispatch_order_event(
            db, order, "delivered", {"status": current_status, "tracking_url": shipment.tracking_url}
        )
    elif "out for delivery" in st_low or "ofd" in st_low:
        order.order_status = "Out for Delivery"
        order.shipping_status = "out_for_delivery"
        await notification_service.dispatch_order_event(
            db, order, "out_for_delivery", {"status": current_status, "tracking_url": shipment.tracking_url}
        )
    elif "transit" in st_low:
        order.order_status = "In Transit"
        order.shipping_status = "in_transit"
    elif "picked" in st_low or "shipped" in st_low or "dispatched" in st_low:
        order.order_status = "Shipped"
        order.shipping_status = "shipped"
        await notification_service.dispatch_order_event(
            db, order, "order_shipped", {"status": current_status, "awb": shipment.awb_code, "tracking_url": shipment.tracking_url}
        )
    elif "pickup" in st_low:
        order.order_status = "Pickup Scheduled"
        order.shipping_status = "pickup_scheduled"
        shipment.pickup_status = "scheduled"
    elif "shipment created" in st_low or "awb" in st_low:
        order.order_status = "Shipment Created"
        order.shipping_status = "shipment_created"
    elif "confirmed" in st_low or st_low == "new":
        if order.order_status == "Pending Payment":
            order.order_status = "Confirmed"
        order.shipping_status = "shipment_created"

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status=order.order_status,
            payment_status=order.payment_status,
            shipping_status=order.shipping_status,
            note=f"Shiprocket webhook ({awb or shipment.shiprocket_order_id}): {current_status}",
            actor="webhook:shiprocket",
        )
    )
    await db.commit()
    log_event(
        "shiprocket_webhook_processed",
        order_number=order.order_number,
        awb=awb,
        status=current_status,
    )
    return {"status": "updated", "order_number": order.order_number, "order_status": order.order_status}
