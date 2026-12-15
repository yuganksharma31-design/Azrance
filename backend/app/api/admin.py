from datetime import datetime, timezone
from decimal import Decimal
import json
from pathlib import Path
import secrets
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.catalog import _serialize_product
from app.api.deps import get_current_admin, record_audit, require_roles
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import hash_password, sanitize_text
from app.models import (
    AdminUser,
    AuditLog,
    CODReconciliation,
    Coupon,
    Customer,
    FragranceNote,
    Inventory,
    InventoryMovement,
    NewsletterSubscriber,
    Notification,
    Order,
    OrderItem,
    OrderStatusHistory,
    Payment,
    PaymentWebhookEvent,
    Product,
    ProductFragranceNote,
    ProductImage,
    ProductVariant,
    Refund,
    ReturnRequest,
    Review,
    Shipment,
    ShipmentTrackingEvent,
    StoreSetting,
)
from app.services.inventory_service import manual_adjust_stock
from app.services.notification_service import notification_service
from app.services.order_service import cancel_order, confirm_prepaid_order
from app.services.razorpay_service import razorpay_service
from app.services.return_service import approve_return_and_schedule_reverse_pickup, process_refund
from app.services.shiprocket_service import shiprocket_service
from app.services.shopify_import_service import (
    import_shopify_customers_csv,
    import_shopify_orders_csv,
    import_shopify_products_csv,
)

router = APIRouter(prefix="/admin", tags=["admin"])

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


# -------------------- DASHBOARD OVERVIEW --------------------
@router.get("/dashboard")
async def admin_dashboard(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    orders = (await db.scalars(select(Order).order_by(Order.created_at.desc()))).all()
    valid_orders = [o for o in orders if o.order_status not in ("Cancelled", "Payment Failed")]
    total_revenue = sum((float(o.total_amount) for o in valid_orders), 0.0)
    total_orders = len(orders)
    pending_orders = sum(1 for o in orders if o.order_status in ("Pending Payment", "Confirmed", "Processing", "Ready to Ship"))
    delivered_orders = sum(1 for o in orders if o.order_status == "Delivered")
    aov = (total_revenue / len(valid_orders)) if valid_orders else 0.0

    # Low stock alerts
    inv_rows = (
        await db.execute(
            select(Inventory, ProductVariant, Product)
            .join(ProductVariant, ProductVariant.id == Inventory.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
        )
    ).all()
    low_stock_alerts = [
        {
            "variant_id": v.id,
            "sku": v.sku,
            "product_name": p.name,
            "size_label": v.size_label,
            "available": inv.available_quantity,
            "threshold": inv.low_stock_threshold,
        }
        for inv, v, p in inv_rows
        if inv.available_quantity <= inv.low_stock_threshold
    ]

    # Best-selling perfumes
    top_items = (
        await db.execute(
            select(OrderItem.product_name, func.sum(OrderItem.quantity).label("units"), func.sum(OrderItem.line_total).label("rev"))
            .group_by(OrderItem.product_name)
            .order_by(func.sum(OrderItem.quantity).desc())
            .limit(5)
        )
    ).all()

    payments = (await db.scalars(select(Payment))).all()
    shipments = (await db.scalars(select(Shipment))).all()

    return {
        "metrics": {
            "total_revenue": round(total_revenue, 2),
            "total_orders": total_orders,
            "pending_orders": pending_orders,
            "delivered_orders": delivered_orders,
            "average_order_value": round(aov, 2),
        },
        "payment_summary": {
            "captured_count": sum(1 for p in payments if p.status == "captured"),
            "captured_amount": round(sum(float(p.amount) for p in payments if p.status == "captured"), 2),
            "failed_count": sum(1 for p in payments if p.status == "failed"),
            "cod_pending_count": sum(1 for p in payments if p.status == "cod_pending"),
            "cod_pending_amount": round(sum(float(p.amount) for p in payments if p.status == "cod_pending"), 2),
        },
        "shipping_summary": {
            "total_shipments": len(shipments),
            "in_transit": sum(1 for s in shipments if "transit" in s.status.lower() or "shipped" in s.status.lower()),
            "delivered": sum(1 for s in shipments if s.status.lower() == "delivered"),
            "rto": sum(1 for s in shipments if s.rto_status is not None or "rto" in s.status.lower()),
        },
        "best_selling_perfumes": [
            {"product_name": r[0], "units_sold": int(r[1] or 0), "revenue": float(r[2] or 0)}
            for r in top_items
        ],
        "inventory_alerts": low_stock_alerts,
        "recent_orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "customer_name": o.customer_name,
                "total_amount": float(o.total_amount),
                "order_status": o.order_status,
                "payment_status": o.payment_status,
                "shipping_status": o.shipping_status,
                "payment_method": o.payment_method,
                "created_at": o.created_at.isoformat(),
            }
            for o in orders[:10]
        ],
    }


# -------------------- PRODUCTS & IMAGES --------------------
class AdminProductCreate(BaseModel):
    slug: str
    name: str
    subtitle: Optional[str] = None
    inspired_by: Optional[str] = None
    category: str
    collection_name: str
    scent_family: str
    occasions: Optional[str] = None
    atmosphere_theme: str = "amber"
    liquid_color_hex: str = "#C6A66B"
    short_description: str
    fragrance_story: str
    is_bestseller: bool = False
    is_new_arrival: bool = False
    is_signature: bool = False
    is_active: bool = True
    contains_alcohol: bool = True
    is_dangerous_goods: bool = True
    image_url: Optional[str] = None
    sku: str
    size_label: str = "50 ml"
    volume_ml: int = 50
    price: float
    compare_at_price: Optional[float] = None
    initial_stock: int = 50
    notes: Optional[dict] = None


@router.get("/products")
async def admin_list_products(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    products = (
        await db.scalars(
            select(Product)
            .options(
                selectinload(Product.images),
                selectinload(Product.variants).selectinload(ProductVariant.inventory),
                selectinload(Product.note_links).selectinload(ProductFragranceNote.note),
            )
            .order_by(Product.id)
        )
    ).unique().all()
    return {"products": [_serialize_product(p) | {"is_active": p.is_active} for p in products]}


@router.post("/products", status_code=status.HTTP_201_CREATED)
async def admin_create_product(
    payload: AdminProductCreate,
    request: Request,
    admin: AdminUser = Depends(require_roles("catalog_manager", "operations")),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.scalar(select(Product).where(Product.slug == payload.slug))
    if existing:
        raise HTTPException(status_code=400, detail="Product slug already exists")

    product = Product(
        slug=sanitize_text(payload.slug),
        name=sanitize_text(payload.name),
        subtitle=sanitize_text(payload.subtitle),
        inspired_by=sanitize_text(payload.inspired_by),
        category=sanitize_text(payload.category),
        collection_name=sanitize_text(payload.collection_name),
        scent_family=sanitize_text(payload.scent_family),
        occasions=sanitize_text(payload.occasions),
        atmosphere_theme=payload.atmosphere_theme,
        liquid_color_hex=payload.liquid_color_hex,
        short_description=sanitize_text(payload.short_description),
        fragrance_story=sanitize_text(payload.fragrance_story),
        is_bestseller=payload.is_bestseller,
        is_new_arrival=payload.is_new_arrival,
        is_signature=payload.is_signature,
        is_active=payload.is_active,
        contains_alcohol=payload.contains_alcohol,
        is_dangerous_goods=payload.is_dangerous_goods,
    )
    db.add(product)
    await db.flush()

    if payload.image_url:
        db.add(
            ProductImage(
                product_id=product.id,
                image_url=payload.image_url,
                alt_text=f"AZRANCE {product.name}",
                is_primary=True,
                sort_order=0,
            )
        )

    is_tester = "8ml" in payload.size_label.lower() or "8 ml" in payload.size_label.lower() or payload.volume_ml <= 10
    variant = ProductVariant(
        product_id=product.id,
        sku=sanitize_text(payload.sku),
        size_label=sanitize_text(payload.size_label),
        volume_ml=payload.volume_ml,
        price=Decimal(str(payload.price)),
        compare_at_price=Decimal(str(payload.compare_at_price)) if payload.compare_at_price else None,
        is_tester=is_tester,
        is_returnable=not is_tester,
    )
    db.add(variant)
    await db.flush()

    inv = Inventory(variant_id=variant.id, quantity_on_hand=max(0, payload.initial_stock), quantity_reserved=0)
    db.add(inv)
    await db.flush()
    db.add(
        InventoryMovement(
            inventory_id=inv.id,
            movement_type="initial_seed",
            quantity_delta=max(0, payload.initial_stock),
            balance_after=max(0, payload.initial_stock),
            reference_type="admin",
            reference_id=admin.email,
            note="Created product via admin dashboard",
            created_by=admin.email,
        )
    )

    if payload.notes:
        for layer in ("top", "heart", "base"):
            for idx, nname in enumerate(payload.notes.get(layer, [])):
                note_obj = await db.scalar(select(FragranceNote).where(func.lower(FragranceNote.name) == nname.lower()))
                if note_obj:
                    db.add(ProductFragranceNote(product_id=product.id, note_id=note_obj.id, layer=layer, sort_order=idx))

    await record_audit(db, "admin", str(admin.id), admin.email, "create_product", "product", str(product.id), {"slug": product.slug}, request)
    await db.commit()
    return {"id": product.id, "slug": product.slug, "sku": variant.sku}


@router.patch("/products/{product_id}")
async def admin_update_product(
    product_id: int,
    payload: dict,
    request: Request,
    admin: AdminUser = Depends(require_roles("catalog_manager", "operations")),
    db: AsyncSession = Depends(get_db),
):
    product = await db.scalar(
        select(Product)
        .options(
            selectinload(Product.variants).selectinload(ProductVariant.inventory),
            selectinload(Product.images),
            selectinload(Product.note_links),
        )
        .where(Product.id == product_id)
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    for field in (
        "name", "subtitle", "inspired_by", "category", "collection_name",
        "scent_family", "occasions", "short_description", "fragrance_story",
        "is_bestseller", "is_new_arrival", "is_signature", "is_active",
        "contains_alcohol", "atmosphere_theme", "liquid_color_hex",
    ):
        if field in payload:
            setattr(product, field, payload[field])

    if "price" in payload and product.variants:
        product.variants[0].price = Decimal(str(payload["price"]))
    if "compare_at_price" in payload and product.variants:
        val = payload["compare_at_price"]
        product.variants[0].compare_at_price = Decimal(str(val)) if val is not None else None

    if "image_url" in payload and payload["image_url"]:
        new_url = str(payload["image_url"]).strip()
        primary = next((im for im in product.images if im.is_primary), None)
        if primary:
            primary.image_url = new_url
        else:
            db.add(
                ProductImage(
                    product_id=product.id,
                    image_url=new_url,
                    alt_text=f"AZRANCE {product.name}",
                    is_primary=True,
                    sort_order=0,
                )
            )

    if "images" in payload and isinstance(payload["images"], list):
        for existing_img in list(product.images):
            await db.delete(existing_img)
        await db.flush()
        for idx, img_item in enumerate(payload["images"]):
            if isinstance(img_item, str):
                url = img_item.strip()
                alt = f"AZRANCE {product.name}"
                is_prim = idx == 0
            else:
                url = str(img_item.get("image_url", "")).strip()
                alt = sanitize_text(img_item.get("alt_text")) or f"AZRANCE {product.name}"
                is_prim = bool(img_item.get("is_primary", idx == 0))
            if url:
                db.add(
                    ProductImage(
                        product_id=product.id,
                        image_url=url,
                        alt_text=alt,
                        is_primary=is_prim,
                        sort_order=idx,
                    )
                )

    if "notes" in payload and isinstance(payload["notes"], dict):
        for existing_link in list(product.note_links):
            await db.delete(existing_link)
        await db.flush()
        for layer in ("top", "heart", "base"):
            raw_list = payload["notes"].get(layer, [])
            if isinstance(raw_list, str):
                raw_list = [x.strip() for x in raw_list.split(",") if x.strip()]
            for idx, nname in enumerate(raw_list):
                note_obj = await db.scalar(
                    select(FragranceNote).where(func.lower(FragranceNote.name) == str(nname).strip().lower())
                )
                if note_obj:
                    db.add(
                        ProductFragranceNote(
                            product_id=product.id,
                            note_id=note_obj.id,
                            layer=layer,
                            intensity=90 if layer == "base" else (82 if layer == "heart" else 76),
                            sort_order=idx,
                        )
                    )

    if "quantity_on_hand" in payload and product.variants and product.variants[0].inventory:
        inv = product.variants[0].inventory
        target_qty = max(0, int(payload["quantity_on_hand"]))
        delta = target_qty - inv.quantity_on_hand
        if delta != 0:
            inv.quantity_on_hand = target_qty
            db.add(
                InventoryMovement(
                    inventory_id=inv.id,
                    movement_type="manual_adjustment",
                    quantity_delta=delta,
                    balance_after=inv.available_quantity,
                    reference_type="admin_product_edit",
                    reference_id=admin.email,
                    note="Stock updated via product editor",
                    created_by=admin.email,
                )
            )

    await record_audit(db, "admin", str(admin.id), admin.email, "update_product", "product", str(product.id), payload, request)
    await db.commit()
    return {"updated": True, "id": product.id}


@router.delete("/products/{product_id}")
async def admin_delete_product(
    product_id: int,
    request: Request,
    admin: AdminUser = Depends(require_roles("catalog_manager", "operations")),
    db: AsyncSession = Depends(get_db),
):
    product = await db.scalar(select(Product).where(Product.id == product_id))
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    await db.delete(product)
    await record_audit(db, "admin", str(admin.id), admin.email, "delete_product", "product", str(product_id), request=request)
    await db.commit()
    return {"deleted": True}


@router.post("/upload-image")
async def admin_upload_image(
    file: UploadFile = File(...),
    admin: AdminUser = Depends(require_roles("catalog_manager", "operations")),
):
    allowed_exts = {".jpg", ".jpeg", ".png", ".webp"}
    ext = Path(file.filename or "upload.jpg").suffix.lower()
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, and WEBP images are allowed")
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File size exceeds 5 MB limit")

    safe_name = f"azr_{secrets.token_hex(8)}{ext}"
    (UPLOAD_DIR / safe_name).write_bytes(content)
    return {"image_url": f"/uploads/{safe_name}"}


# -------------------- INVENTORY --------------------
@router.get("/inventory")
async def admin_inventory_report(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(Inventory, ProductVariant, Product)
            .join(ProductVariant, ProductVariant.id == Inventory.variant_id)
            .join(Product, Product.id == ProductVariant.product_id)
            .order_by(Inventory.quantity_on_hand.asc())
        )
    ).all()
    movements = (
        await db.scalars(select(InventoryMovement).order_by(InventoryMovement.created_at.desc()).limit(50))
    ).all()
    return {
        "inventory": [
            {
                "variant_id": v.id,
                "sku": v.sku,
                "product_name": p.name,
                "size_label": v.size_label,
                "quantity_on_hand": inv.quantity_on_hand,
                "quantity_reserved": inv.quantity_reserved,
                "available": inv.available_quantity,
                "low_stock_threshold": inv.low_stock_threshold,
                "is_low_stock": inv.available_quantity <= inv.low_stock_threshold,
            }
            for inv, v, p in rows
        ],
        "movements": [
            {
                "id": m.id,
                "inventory_id": m.inventory_id,
                "movement_type": m.movement_type,
                "quantity_delta": m.quantity_delta,
                "balance_after": m.balance_after,
                "reference_id": m.reference_id,
                "note": m.note,
                "created_by": m.created_by,
                "created_at": m.created_at.isoformat(),
            }
            for m in movements
        ],
    }


@router.post("/inventory/{variant_id}/adjust")
async def admin_adjust_inventory(
    variant_id: int,
    payload: dict,
    request: Request,
    admin: AdminUser = Depends(require_roles("operations", "fulfillment", "catalog_manager")),
    db: AsyncSession = Depends(get_db),
):
    delta = int(payload.get("delta", 0))
    note = sanitize_text(payload.get("note", "Manual admin adjustment"))
    thresh = payload.get("low_stock_threshold")
    try:
        inv = await manual_adjust_stock(
            db,
            variant_id=variant_id,
            delta=delta,
            note=note,
            actor=admin.email,
            low_stock_threshold=int(thresh) if thresh is not None else None,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    await record_audit(db, "admin", str(admin.id), admin.email, "adjust_inventory", "variant", str(variant_id), {"delta": delta, "note": note}, request)
    await db.commit()
    return {"variant_id": variant_id, "quantity_on_hand": inv.quantity_on_hand, "available": inv.available_quantity}


# -------------------- ORDERS & SHIPROCKET FULFILLMENT --------------------
@router.get("/orders")
async def admin_list_orders(
    status_filter: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.payments), selectinload(Order.shipments))
        .order_by(Order.created_at.desc())
    )
    if status_filter:
        stmt = stmt.where(Order.order_status == status_filter)
    if q:
        term = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            func.lower(Order.order_number).like(term)
            | func.lower(Order.customer_name).like(term)
            | func.lower(Order.customer_email).like(term)
        )
    orders = (await db.scalars(stmt)).unique().all()
    return {
        "orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "customer_name": o.customer_name,
                "customer_email": o.customer_email,
                "customer_phone": o.customer_phone,
                "shipping_city": o.shipping_city,
                "shipping_pincode": o.shipping_pincode,
                "total_amount": float(o.total_amount),
                "payment_method": o.payment_method,
                "order_status": o.order_status,
                "payment_status": o.payment_status,
                "shipping_status": o.shipping_status,
                "refund_status": o.refund_status,
                "created_at": o.created_at.isoformat(),
                "items": [
                    {
                        "name": i.product_name,
                        "qty": i.quantity,
                        "sku": i.sku,
                        "unit_price": float(i.unit_price),
                    }
                    for i in o.items
                ],
                "total_quantity": sum(i.quantity for i in o.items),
                "razorpay_order_id": o.payments[-1].razorpay_order_id if o.payments else None,
                "razorpay_payment_id": o.payments[-1].razorpay_payment_id if o.payments else None,
                "awb_code": o.shipments[-1].awb_code if o.shipments else None,
                "courier_name": o.shipments[-1].courier_name if o.shipments else o.selected_courier_name,
                "tracking_url": o.shipments[-1].tracking_url if o.shipments else None,
                "shiprocket_order_id": o.shipments[-1].shiprocket_order_id if o.shipments else None,
                "shiprocket_shipment_id": o.shipments[-1].shiprocket_shipment_id if o.shipments else None,
                "pickup_status": o.shipments[-1].pickup_status if o.shipments else None,
            }
            for o in orders
        ]
    }


@router.patch("/orders/{order_id}/status")
async def admin_update_order_status(
    order_id: int,
    payload: dict,
    request: Request,
    admin: AdminUser = Depends(require_roles("operations", "fulfillment", "support")),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == order_id))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    new_status = payload.get("order_status")
    note = sanitize_text(payload.get("note", ""))
    if not new_status:
        raise HTTPException(status_code=400, detail="order_status is required")

    if new_status == "Cancelled":
        await cancel_order(db, order, reason=note or "Cancelled by admin", actor=admin.email)
    else:
        order.order_status = new_status
        if new_status == "Delivered":
            order.shipping_status = "delivered"
        db.add(
            OrderStatusHistory(
                order_id=order.id,
                order_status=new_status,
                payment_status=order.payment_status,
                shipping_status=order.shipping_status,
                note=note or f"Status updated to {new_status}",
                actor=admin.email,
            )
        )
        if new_status == "Processing":
            await notification_service.dispatch_order_event(db, order, "order_processing")
        elif new_status == "Delivered":
            await notification_service.dispatch_order_event(db, order, "delivered")

    await record_audit(db, "admin", str(admin.id), admin.email, "update_order_status", "order", str(order.id), {"new_status": new_status}, request)
    await db.commit()
    return {"order_number": order.order_number, "order_status": order.order_status}


@router.post("/orders/{order_id}/shiprocket/fulfill")
async def admin_create_shiprocket_shipment(
    order_id: int,
    payload: dict,
    request: Request,
    admin: AdminUser = Depends(require_roles("operations", "fulfillment")),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(
        select(Order).options(selectinload(Order.items), selectinload(Order.shipments)).where(Order.id == order_id)
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.order_status == "Cancelled":
        raise HTTPException(status_code=400, detail="Cannot create shipment for a cancelled order")
    if order.payment_method == "razorpay" and order.payment_status != "captured":
        raise HTTPException(status_code=400, detail="Cannot create shipment for unpaid prepaid order")

    # Prevent duplicate Shiprocket orders/shipments
    existing_forward = next(
        (s for s in order.shipments if s.shipment_type == "forward" and s.status != "Cancelled"),
        None,
    )
    if existing_forward:
        return {
            "idempotent_replay": True,
            "shiprocket_order_id": existing_forward.shiprocket_order_id,
            "shiprocket_shipment_id": existing_forward.shiprocket_shipment_id,
            "awb_code": existing_forward.awb_code,
            "courier_name": existing_forward.courier_name,
            "label_url": existing_forward.label_url,
            "invoice_url": existing_forward.invoice_url,
            "tracking_url": existing_forward.tracking_url,
            "pickup_scheduled_date": existing_forward.pickup_scheduled_date,
        }

    sr_order_res = await shiprocket_service.create_adhoc_order(
        {
            "order_id": order.order_number,
            "order_date": order.created_at.strftime("%Y-%m-%d %H:%M"),
            "pickup_location": get_settings().SHIPROCKET_PICKUP_LOCATION,
            "billing_customer_name": order.customer_name,
            "billing_last_name": "",
            "billing_address": f"{order.shipping_house_building}, {order.shipping_street}",
            "billing_city": order.shipping_city,
            "billing_pincode": order.shipping_pincode,
            "billing_state": order.shipping_state,
            "billing_country": order.shipping_country,
            "billing_email": order.customer_email,
            "billing_phone": order.customer_phone,
            "shipping_is_billing": True,
            "order_items": [
                {"name": i.product_name, "sku": i.sku, "units": i.quantity, "selling_price": float(i.unit_price), "hsn": 33030050}
                for i in order.items
            ],
            "payment_method": "COD" if order.payment_method == "cod" else "Prepaid",
            "sub_total": float(order.total_amount),
            "length": 15,
            "breadth": 10,
            "height": 10,
            "weight": max(0.28, sum(i.quantity * 0.28 for i in order.items)),
        }
    )
    sr_order_id = str(sr_order_res.get("order_id"))
    sr_ship_id = str(sr_order_res.get("shipment_id"))
    courier_id = payload.get("courier_id") or order.selected_courier_id

    awb_res = await shiprocket_service.assign_awb(sr_ship_id, courier_id=courier_id)
    awb_data = awb_res.get("response", {}).get("data", {})
    awb_code = awb_data.get("awb_code")
    courier_name = awb_data.get("courier_name") or order.selected_courier_name or "Surface Courier"

    label_res = await shiprocket_service.generate_label(sr_ship_id)
    invoice_url = None
    try:
        inv_res = await shiprocket_service.generate_invoice(sr_order_id)
        invoice_url = inv_res.get("invoice_url")
    except Exception:
        inv_res = {}
    pickup_res = await shiprocket_service.schedule_pickup(sr_ship_id)
    pickup_date = pickup_res.get("response", {}).get("pickup_scheduled_date")

    shipment = Shipment(
        order_id=order.id,
        provider="shiprocket",
        mode=sr_order_res.get("mode", shiprocket_service.mode),
        shipment_type="forward",
        shiprocket_order_id=sr_order_id,
        shiprocket_shipment_id=sr_ship_id,
        awb_code=awb_code,
        courier_id=awb_data.get("courier_company_id") or courier_id,
        courier_name=courier_name,
        shipping_charges=order.shipping_charge,
        is_cod=(order.payment_method == "cod"),
        cod_amount=order.total_amount if order.payment_method == "cod" else Decimal("0.00"),
        dg_verified=True,
        label_url=label_res.get("label_url"),
        invoice_url=invoice_url,
        tracking_url=f"https://shiprocket.co/tracking/{awb_code}" if awb_code else None,
        pickup_status="scheduled",
        pickup_scheduled_date=pickup_date,
        status="Pickup Scheduled",
        raw_response_json=json.dumps({"order": sr_order_res, "awb": awb_res, "label": label_res, "invoice": inv_res, "pickup": pickup_res}),
    )
    db.add(shipment)
    await db.flush()
    db.add(
        ShipmentTrackingEvent(
            shipment_id=shipment.id,
            status="Pickup Scheduled",
            activity=f"Shiprocket shipment {sr_ship_id} created and pickup scheduled for {pickup_date}.",
            location="Malad West, Mumbai",
            event_time=datetime.now(timezone.utc),
        )
    )

    order.order_status = "Pickup Scheduled"
    order.shipping_status = "pickup_scheduled"
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status="Pickup Scheduled",
            payment_status=order.payment_status,
            shipping_status="pickup_scheduled",
            note=f"Shiprocket shipment {sr_ship_id} created, AWB {awb_code} ({courier_name}), pickup scheduled for {pickup_date}.",
            actor=admin.email,
        )
    )
    await notification_service.dispatch_order_event(
        db, order, "shipment_created", {"awb": awb_code, "courier": courier_name, "tracking_url": shipment.tracking_url}
    )
    await record_audit(db, "admin", str(admin.id), admin.email, "shiprocket_fulfill", "order", str(order.id), {"awb": awb_code}, request)
    await db.commit()
    return {
        "idempotent_replay": False,
        "shiprocket_order_id": shipment.shiprocket_order_id,
        "shiprocket_shipment_id": shipment.shiprocket_shipment_id,
        "awb_code": shipment.awb_code,
        "courier_name": shipment.courier_name,
        "label_url": shipment.label_url,
        "invoice_url": shipment.invoice_url,
        "tracking_url": shipment.tracking_url,
        "pickup_scheduled_date": shipment.pickup_scheduled_date,
    }


@router.post("/orders/{order_id}/shiprocket/cancel")
async def admin_cancel_shipment(
    order_id: int,
    request: Request,
    admin: AdminUser = Depends(require_roles("operations", "fulfillment")),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(select(Order).options(selectinload(Order.shipments)).where(Order.id == order_id))
    if not order or not order.shipments:
        raise HTTPException(status_code=404, detail="Shipment not found")
    shipment = order.shipments[-1]
    if shipment.awb_code:
        await shiprocket_service.cancel_shipment([shipment.awb_code])
    shipment.status = "Cancelled"
    order.shipping_status = "cancelled"
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            order_status=order.order_status,
            payment_status=order.payment_status,
            shipping_status="cancelled",
            note=f"Shipment {shipment.awb_code} cancelled on Shiprocket.",
            actor=admin.email,
        )
    )
    await record_audit(db, "admin", str(admin.id), admin.email, "cancel_shipment", "shipment", str(shipment.id), request=request)
    await db.commit()
    return {"cancelled": True, "awb_code": shipment.awb_code}


# -------------------- PAYMENTS, REFUNDS & COD --------------------
@router.get("/payments")
async def admin_payments(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(Payment, Order.order_number, Order.refund_status).join(Order, Order.id == Payment.order_id).order_by(Payment.created_at.desc()))
    ).all()
    events = (
        await db.scalars(select(PaymentWebhookEvent).order_by(PaymentWebhookEvent.created_at.desc()).limit(50))
    ).all()
    return {
        "payments": [
            {
                "id": p.id,
                "order_id": p.order_id,
                "order_number": onum,
                "provider": p.provider,
                "mode": p.mode,
                "razorpay_order_id": p.razorpay_order_id,
                "razorpay_payment_id": p.razorpay_payment_id,
                "amount": float(p.amount),
                "method": p.method,
                "status": p.status,
                "refund_status": rstat,
                "failure_reason": p.failure_reason,
                "verified_at": p.verified_at.isoformat() if p.verified_at else None,
                "created_at": p.created_at.isoformat(),
            }
            for p, onum, rstat in rows
        ],
        "webhook_events": [
            {
                "id": ev.id,
                "provider": ev.provider,
                "event_id": ev.event_id,
                "event_type": ev.event_type,
                "razorpay_order_id": ev.razorpay_order_id,
                "razorpay_payment_id": ev.razorpay_payment_id,
                "signature_verified": ev.signature_verified,
                "processed": ev.processed,
                "processing_note": ev.processing_note,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in events
        ],
    }


@router.post("/payments/{payment_id}/capture")
async def admin_capture_payment(
    payment_id: int,
    request: Request,
    admin: AdminUser = Depends(require_roles("operations", "support")),
    db: AsyncSession = Depends(get_db),
):
    payment = await db.scalar(select(Payment).where(Payment.id == payment_id))
    if not payment or not payment.razorpay_payment_id:
        raise HTTPException(status_code=404, detail="Razorpay payment not found")
    if payment.status == "captured":
        return {"captured": True, "status": "captured"}
    if payment.status != "authorized":
        raise HTTPException(status_code=400, detail=f"Cannot capture payment in status '{payment.status}'")

    order = await db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == payment.order_id))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    await razorpay_service.capture_payment(payment.razorpay_payment_id, payment.amount)
    await confirm_prepaid_order(
        db,
        order,
        payment,
        payment.razorpay_payment_id,
        payment.razorpay_signature,
        method=payment.method,
        actor=f"admin_capture:{admin.email}",
    )
    await record_audit(db, "admin", str(admin.id), admin.email, "capture_payment", "payment", str(payment.id), {"razorpay_payment_id": payment.razorpay_payment_id}, request)
    await db.commit()
    return {"captured": True, "order_number": order.order_number, "payment_status": order.payment_status}


@router.post("/orders/{order_id}/refund")
async def admin_refund_order(
    order_id: int,
    payload: dict,
    request: Request,
    admin: AdminUser = Depends(require_roles("operations", "support")),
    db: AsyncSession = Depends(get_db),
):
    order = await db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == order_id))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    amount = Decimal(str(payload.get("amount", order.total_amount)))
    reason = sanitize_text(payload.get("reason", "Admin initiated refund"))
    restock = bool(payload.get("restock_items", False))
    try:
        refund = await process_refund(db, order, amount, reason, admin.email, restock_items=restock)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    await record_audit(db, "admin", str(admin.id), admin.email, "process_refund", "order", str(order.id), {"amount": float(amount), "refund_id": refund.razorpay_refund_id}, request)
    await db.commit()
    return {"refund_id": refund.razorpay_refund_id, "amount": float(refund.amount), "status": refund.status}


@router.get("/cod")
async def admin_cod_records(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(CODReconciliation, Order.order_number, Order.customer_name, Order.order_status)
            .join(Order, Order.id == CODReconciliation.order_id)
            .order_by(CODReconciliation.created_at.desc())
        )
    ).all()
    return {
        "cod_records": [
            {
                "id": c.id,
                "order_id": c.order_id,
                "order_number": onum,
                "customer_name": cname,
                "order_status": ostat,
                "cod_amount": float(c.cod_amount),
                "collection_status": c.collection_status,
                "remittance_reference": c.remittance_reference,
                "remitted_amount": float(c.remitted_amount),
                "remitted_at": c.remitted_at.isoformat() if c.remitted_at else None,
            }
            for c, onum, cname, ostat in rows
        ]
    }


@router.patch("/cod/{cod_id}")
async def admin_update_cod(
    cod_id: int,
    payload: dict,
    request: Request,
    admin: AdminUser = Depends(require_roles("operations")),
    db: AsyncSession = Depends(get_db),
):
    rec = await db.scalar(select(CODReconciliation).where(CODReconciliation.id == cod_id))
    if not rec:
        raise HTTPException(status_code=404, detail="COD record not found")
    rec.collection_status = payload.get("collection_status", rec.collection_status)
    rec.remittance_reference = sanitize_text(payload.get("remittance_reference")) or rec.remittance_reference
    if "remitted_amount" in payload:
        rec.remitted_amount = Decimal(str(payload["remitted_amount"]))
        rec.remitted_at = datetime.now(timezone.utc)
    if rec.collection_status in ("collected_by_courier", "remitted"):
        order = await db.scalar(select(Order).where(Order.id == rec.order_id))
        if order:
            order.payment_status = "cod_collected"
        pay = await db.scalar(select(Payment).where(Payment.order_id == rec.order_id, Payment.provider == "cod"))
        if pay:
            pay.status = "cod_collected"
    await record_audit(db, "admin", str(admin.id), admin.email, "update_cod", "cod", str(cod_id), payload, request)
    await db.commit()
    return {"updated": True}


# -------------------- SHIPPING LIST, RETURNS, REVIEWS, COUPONS, CUSTOMERS, SETTINGS, AUDIT --------------------
@router.get("/shipments")
async def admin_shipments(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(Shipment, Order.order_number)
            .join(Order, Order.id == Shipment.order_id)
            .options(selectinload(Shipment.tracking_events))
            .order_by(Shipment.created_at.desc())
        )
    ).all()
    return {
        "shipments": [
            {
                "id": s.id,
                "order_id": s.order_id,
                "order_number": onum,
                "shipment_type": s.shipment_type,
                "shiprocket_order_id": s.shiprocket_order_id,
                "shiprocket_shipment_id": s.shiprocket_shipment_id,
                "awb_code": s.awb_code,
                "courier_name": s.courier_name,
                "shipping_charges": float(s.shipping_charges),
                "label_url": s.label_url,
                "invoice_url": s.invoice_url,
                "tracking_url": s.tracking_url,
                "pickup_status": s.pickup_status,
                "pickup_scheduled_date": s.pickup_scheduled_date,
                "status": s.status,
                "ndr_status": s.ndr_status,
                "rto_status": s.rto_status,
                "tracking_events": [
                    {
                        "status": ev.status,
                        "activity": ev.activity,
                        "location": ev.location,
                        "event_time": ev.event_time.isoformat(),
                    }
                    for ev in s.tracking_events
                ],
            }
            for s, onum in rows
        ]
    }


@router.get("/returns")
async def admin_list_returns(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(ReturnRequest, Order.order_number, Order.total_amount).join(Order, Order.id == ReturnRequest.order_id).order_by(ReturnRequest.created_at.desc()))
    ).all()
    return {
        "returns": [
            {
                "id": r.id,
                "rma_number": r.rma_number,
                "order_id": r.order_id,
                "order_number": onum,
                "order_total": float(ototal),
                "reason": r.reason,
                "status": r.status,
                "inspection_status": r.inspection_status,
                "eligibility_verified": r.eligibility_verified,
                "created_at": r.created_at.isoformat(),
            }
            for r, onum, ototal in rows
        ]
    }


@router.post("/returns/{return_id}/approve")
async def admin_approve_return(
    return_id: int,
    admin: AdminUser = Depends(require_roles("operations", "support")),
    db: AsyncSession = Depends(get_db),
):
    ret = await db.scalar(select(ReturnRequest).where(ReturnRequest.id == return_id))
    if not ret:
        raise HTTPException(status_code=404, detail="Return request not found")
    updated = await approve_return_and_schedule_reverse_pickup(db, ret, admin.email)
    return {"rma_number": updated.rma_number, "status": updated.status}


@router.post("/returns/{return_id}/inspect-refund")
async def admin_inspect_and_refund_return(
    return_id: int,
    payload: dict,
    admin: AdminUser = Depends(require_roles("operations", "support")),
    db: AsyncSession = Depends(get_db),
):
    ret = await db.scalar(select(ReturnRequest).where(ReturnRequest.id == return_id))
    if not ret:
        raise HTTPException(status_code=404, detail="Return request not found")
    order = await db.scalar(select(Order).options(selectinload(Order.items)).where(Order.id == ret.order_id))
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    passed = bool(payload.get("passed", True))
    ret.inspection_notes = sanitize_text(payload.get("notes", ""))
    if not passed:
        ret.inspection_status = "failed"
        ret.status = "Inspection Failed"
        await db.commit()
        return {"rma_number": ret.rma_number, "status": ret.status}

    amount = Decimal(str(payload.get("amount", order.total_amount)))
    refund = await process_refund(
        db,
        order,
        amount,
        reason=f"Return {ret.rma_number} inspection passed",
        actor=admin.email,
        return_request=ret,
        restock_items=bool(payload.get("restock_items", True)),
    )
    return {"rma_number": ret.rma_number, "status": ret.status, "refund_id": refund.razorpay_refund_id}


@router.get("/reviews")
async def admin_reviews(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(Review, Product.name).join(Product, Product.id == Review.product_id).order_by(Review.created_at.desc()))
    ).all()
    return {
        "reviews": [
            {
                "id": r.id,
                "product_name": pname,
                "author_name": r.author_name,
                "author_email": r.author_email,
                "rating": r.rating,
                "title": r.title,
                "body": r.body,
                "is_verified_purchase": r.is_verified_purchase,
                "moderation_status": r.moderation_status,
                "created_at": r.created_at.isoformat(),
            }
            for r, pname in rows
        ]
    }


@router.patch("/reviews/{review_id}")
async def admin_moderate_review(
    review_id: int,
    payload: dict,
    admin: AdminUser = Depends(require_roles("support", "catalog_manager")),
    db: AsyncSession = Depends(get_db),
):
    rev = await db.scalar(select(Review).where(Review.id == review_id))
    if not rev:
        raise HTTPException(status_code=404, detail="Review not found")
    rev.moderation_status = payload.get("moderation_status", "approved")
    await db.commit()
    return {"id": rev.id, "moderation_status": rev.moderation_status}


@router.get("/coupons")
async def admin_list_coupons(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    coupons = (await db.scalars(select(Coupon).order_by(Coupon.created_at.desc()))).all()
    return {
        "coupons": [
            {
                "id": c.id,
                "code": c.code,
                "description": c.description,
                "discount_type": c.discount_type,
                "discount_value": float(c.discount_value),
                "min_order_amount": float(c.min_order_amount),
                "times_used": c.times_used,
                "usage_limit": c.usage_limit,
                "is_active": c.is_active,
            }
            for c in coupons
        ]
    }


@router.post("/coupons", status_code=201)
async def admin_create_coupon(
    payload: dict,
    admin: AdminUser = Depends(require_roles("operations")),
    db: AsyncSession = Depends(get_db),
):
    code = payload["code"].strip().upper()
    c = Coupon(
        code=code,
        description=sanitize_text(payload.get("description")),
        discount_type=payload.get("discount_type", "percentage"),
        discount_value=Decimal(str(payload["discount_value"])),
        min_order_amount=Decimal(str(payload.get("min_order_amount", 0))),
        max_discount_amount=Decimal(str(payload["max_discount_amount"])) if payload.get("max_discount_amount") else None,
        usage_limit=payload.get("usage_limit"),
        is_active=True,
    )
    db.add(c)
    await db.commit()
    return {"id": c.id, "code": c.code}


@router.get("/customers")
async def admin_customers(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    customers = (await db.scalars(select(Customer).order_by(Customer.created_at.desc()))).all()
    return {
        "customers": [
            {
                "id": c.id,
                "email": c.email,
                "full_name": c.full_name,
                "phone": c.phone,
                "whatsapp_opt_in": c.whatsapp_opt_in,
                "created_at": c.created_at.isoformat(),
            }
            for c in customers
        ]
    }


@router.get("/newsletter")
async def admin_newsletter(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    subs = (await db.scalars(select(NewsletterSubscriber).order_by(NewsletterSubscriber.created_at.desc()))).all()
    return {"subscribers": [{"id": s.id, "email": s.email, "source": s.source, "is_active": s.is_active, "created_at": s.created_at.isoformat()} for s in subs]}


@router.get("/settings")
async def admin_get_settings(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    rows = (await db.scalars(select(StoreSetting))).all()
    return {"settings": {r.key: json.loads(r.value_json) for r in rows}}


@router.put("/settings/{key}")
async def admin_update_setting(
    key: str,
    payload: dict,
    request: Request,
    admin: AdminUser = Depends(require_roles("super_admin", "operations")),
    db: AsyncSession = Depends(get_db),
):
    row = await db.scalar(select(StoreSetting).where(StoreSetting.key == key))
    val_json = json.dumps(payload.get("value", payload))
    if row:
        row.value_json = val_json
    else:
        db.add(StoreSetting(key=key, value_json=val_json))
    await record_audit(db, "admin", str(admin.id), admin.email, "update_setting", "store_setting", key, request=request)
    await db.commit()
    return {"updated": True, "key": key}


@router.get("/audit-logs")
async def admin_audit_logs(admin: AdminUser = Depends(get_current_admin), db: AsyncSession = Depends(get_db)):
    logs = (await db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(100))).all()
    return {
        "logs": [
            {
                "id": l.id,
                "actor_type": l.actor_type,
                "actor_email": l.actor_email,
                "action": l.action,
                "entity_type": l.entity_type,
                "entity_id": l.entity_id,
                "details_json": l.details_json,
                "ip_address": l.ip_address,
                "created_at": l.created_at.isoformat(),
            }
            for l in logs
        ]
    }


@router.post("/import/shopify/{kind}")
async def admin_import_shopify_csv(
    kind: str,
    file: UploadFile = File(...),
    request: Request = None,
    admin: AdminUser = Depends(require_roles("super_admin", "operations", "catalog_manager")),
    db: AsyncSession = Depends(get_db),
):
    raw = (await file.read()).decode("utf-8-sig", errors="replace")
    if kind == "products":
        result = await import_shopify_products_csv(db, raw)
    elif kind == "customers":
        result = await import_shopify_customers_csv(db, raw)
    elif kind == "orders":
        result = await import_shopify_orders_csv(db, raw)
    else:
        raise HTTPException(status_code=400, detail="Unsupported import kind; use products, customers, or orders")
    await record_audit(db, "admin", str(admin.id), admin.email, f"shopify_import_{kind}", "migration", None, result, request)
    await db.commit()
    return result
