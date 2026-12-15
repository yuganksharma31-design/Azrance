from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin


class Payment(Base, TimestampMixin):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    provider: Mapped[str] = mapped_column(String(30), default="razorpay", nullable=False)  # razorpay | cod
    mode: Mapped[str] = mapped_column(String(20), default="sandbox", nullable=False)  # mock | sandbox | production
    idempotency_key: Mapped[Optional[str]] = mapped_column(String(128), unique=True, index=True, nullable=True)

    razorpay_order_id: Mapped[Optional[str]] = mapped_column(String(128), unique=True, index=True, nullable=True)
    razorpay_payment_id: Mapped[Optional[str]] = mapped_column(String(128), unique=True, index=True, nullable=True)
    razorpay_signature: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)

    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="INR", nullable=False)
    method: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # upi | card | netbanking | wallet | cod
    # created | attempted | authorized | captured | failed | cod_pending | cod_collected | refunded
    status: Mapped[str] = mapped_column(String(40), index=True, default="created", nullable=False)
    failure_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    raw_response_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    order: Mapped["Order"] = relationship(back_populates="payments")
    refunds: Mapped[List["Refund"]] = relationship(back_populates="payment")


class PaymentWebhookEvent(Base, TimestampMixin):
    __tablename__ = "payment_webhook_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    provider: Mapped[str] = mapped_column(String(30), default="razorpay", nullable=False)
    event_id: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    event_type: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    razorpay_order_id: Mapped[Optional[str]] = mapped_column(String(128), index=True, nullable=True)
    razorpay_payment_id: Mapped[Optional[str]] = mapped_column(String(128), index=True, nullable=True)
    signature_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    processed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    payload_json: Mapped[str] = mapped_column(Text, nullable=False)
    processing_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class Shipment(Base, TimestampMixin):
    __tablename__ = "shipments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    provider: Mapped[str] = mapped_column(String(40), default="shiprocket", nullable=False)
    mode: Mapped[str] = mapped_column(String(20), default="sandbox", nullable=False)
    shipment_type: Mapped[str] = mapped_column(String(20), default="forward", nullable=False)  # forward | reverse

    shiprocket_order_id: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    shiprocket_shipment_id: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    awb_code: Mapped[Optional[str]] = mapped_column(String(100), index=True, nullable=True)
    courier_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    courier_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)

    shipping_charges: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"), nullable=False)
    is_cod: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    cod_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"), nullable=False)
    dg_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    label_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    invoice_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    manifest_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    tracking_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    pickup_status: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    pickup_scheduled_date: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(60), index=True, default="Shipment Created", nullable=False)
    ndr_status: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    rto_status: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    raw_response_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    order: Mapped["Order"] = relationship(back_populates="shipments")
    tracking_events: Mapped[List["ShipmentTrackingEvent"]] = relationship(
        back_populates="shipment", cascade="all, delete-orphan", order_by="ShipmentTrackingEvent.event_time.desc()"
    )


class ShipmentTrackingEvent(Base, TimestampMixin):
    __tablename__ = "shipment_tracking_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    shipment_id: Mapped[int] = mapped_column(
        ForeignKey("shipments.id", ondelete="CASCADE"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(String(120), nullable=False)
    activity: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)
    event_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    shipment: Mapped["Shipment"] = relationship(back_populates="tracking_events")


class ReturnRequest(Base, TimestampMixin):
    __tablename__ = "returns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    rma_number: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    customer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("customers.id", ondelete="SET NULL"), nullable=True
    )
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    items_json: Mapped[str] = mapped_column(Text, nullable=False)
    # Requested | Approved | Rejected | Reverse Pickup Scheduled | In Transit | Received | Inspection Passed | Inspection Failed | Refunded
    status: Mapped[str] = mapped_column(String(50), index=True, default="Requested", nullable=False)
    inspection_status: Mapped[str] = mapped_column(String(40), default="pending", nullable=False)
    inspection_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reverse_shipment_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("shipments.id", ondelete="SET NULL"), nullable=True
    )
    eligibility_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    admin_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    order: Mapped["Order"] = relationship(back_populates="returns")


class Refund(Base, TimestampMixin):
    __tablename__ = "refunds"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    payment_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("payments.id", ondelete="SET NULL"), index=True, nullable=True
    )
    return_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("returns.id", ondelete="SET NULL"), index=True, nullable=True
    )
    razorpay_refund_id: Mapped[Optional[str]] = mapped_column(String(128), unique=True, index=True, nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    refund_type: Mapped[str] = mapped_column(String(20), default="full", nullable=False)  # full | partial
    # pending | processed | failed
    status: Mapped[str] = mapped_column(String(40), index=True, default="pending", nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    raw_response_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    order: Mapped["Order"] = relationship(back_populates="refunds")
    payment: Mapped[Optional["Payment"]] = relationship(back_populates="refunds")


class CODReconciliation(Base, TimestampMixin):
    __tablename__ = "cod_reconciliations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    order_id: Mapped[int] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    shipment_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("shipments.id", ondelete="SET NULL"), nullable=True
    )
    cod_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    # pending_collection | collected_by_courier | remitted | disputed
    collection_status: Mapped[str] = mapped_column(String(40), default="pending_collection", nullable=False)
    remittance_reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    remitted_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"), nullable=False)
    remitted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
