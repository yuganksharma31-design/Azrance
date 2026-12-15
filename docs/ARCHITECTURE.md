# AZRANCE Platform Architecture

## 1. Overview
AZRANCE is an independent, full-stack luxury fragrance e-commerce platform replacing the existing Shopify storefront (`azrance.com`) with zero runtime dependency on Shopify APIs.

## 2. System Topology
- **Frontend (`frontend/`)**: Next.js (App Router, TypeScript, Tailwind CSS), Three.js / React Three Fiber / Drei for the 3D hero flacon & interactive 3D fragrance pyramid, GSAP & Framer Motion for editorial choreography.
- **Backend (`backend/`)**: FastAPI (async Python 3.11+), SQLAlchemy 2.0 ORM, Alembic migrations, Pydantic v2 validation, PyJWT authentication, bcrypt password hashing, slowapi rate limiting.
- **Database**: PostgreSQL 16 in production (`docker-compose.yml` / managed RDS/Supabase/Cloud SQL), with SQLite async support for local standalone testing.
- **Payments**: Razorpay Standard Checkout + Server-side Order creation + HMAC-SHA256 payment signature verification + Idempotent webhook processor (`payment.captured`, `payment.failed`, `order.paid`, `refund.processed`) + Full/Partial Refunds.
- **Shipping & Logistics**: Shiprocket API v2 integration for pickup address management, pincode & courier serviceability, perfume dangerous-goods/alcohol carrier eligibility validation, rate calculation, order/shipment creation, AWB generation, shipping labels, pickup scheduling, live tracking sync, cancellation, NDR/RTO tracking, and reverse pickups.
- **Notifications**: Event-driven Email (SMTP/TLS) and WhatsApp Business Cloud API notifications with explicit opt-in consent checks and audit persistence in `notifications`.
- **Admin Dashboard (`/admin`)**: RBAC-protected command center for analytics, catalog/variants/notes/images, inventory adjustments & movement logs, order lifecycle, Razorpay reconciliation, Shiprocket AWB/labels/NDR/RTO, COD remittance reconciliation, returns/refunds, review moderation, coupons, newsletter, Shopify CSV migration, and audit logs.

## 3. State Separation Guarantees
Every order tracks four independent dimensions:
1. `order_status`: `Pending Payment` -> `Confirmed` -> `Processing` -> `Ready to Ship` -> `Shipment Created` -> `Pickup Scheduled` -> `Shipped` -> `In Transit` -> `Out for Delivery` -> `Delivered` / `Cancelled` / `Return Requested` / `Returned` / `RTO Initiated` / `RTO Delivered` / `Payment Failed`
2. `payment_status`: `pending` | `authorized` | `captured` | `failed` | `cod_pending` | `cod_collected` | `partially_refunded` | `refunded`
3. `shipping_status`: `not_created` | `shipment_created` | `pickup_scheduled` | `shipped` | `in_transit` | `out_for_delivery` | `delivered` | `cancelled` | `rto_initiated` | `rto_delivered` | `return_pickup_scheduled` | `returned`
4. `refund_status`: `none` | `pending` | `partially_refunded` | `refunded` | `failed`

## 4. Concurrency & Integrity Controls
- Server-side authoritative pricing: cart/order totals, coupon discounts, taxes, shipping, and COD fees are always recalculated on the backend.
- Atomic inventory reservation/deduction: uses database row-level locking (`SELECT ... FOR UPDATE` on PostgreSQL, serialized transactions on SQLite) to prevent overselling.
- Idempotency keys on checkout order creation, Razorpay payment creation, and unique `event_id` deduplication on Razorpay webhooks.
