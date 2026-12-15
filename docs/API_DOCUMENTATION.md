# AZRANCE API Documentation (`/api/v1`)

Interactive OpenAPI/Swagger documentation is served automatically at `/docs` and `/redoc` when running the FastAPI backend.

## Health Check
- `GET /health` — Verifies API availability, `app_env`, `integration_mode`, and live database connectivity (`SELECT 1`).

## Public Storefront Endpoints
- `GET /api/v1/products` — Filter by `category` (`For Him`, `For Her`, `Unisex`, with `Men's`/`Women's` aliases), `collection`, `bestseller`, `new_arrival`, `signature`, `search` (matches name, slug, scent family, description, and fragrance notes).
- `GET /api/v1/products/{slug}` — Full product detail, variants, stock, 3-tier fragrance pyramid, and category-prioritized related perfumes.
- `GET /api/v1/collections` — Active collections and categories with product counts.
- `GET /api/v1/fragrance-notes` — Master olfactory ingredient glossary.
- `GET /api/v1/storefront/config` — Brand contact, policies, and homepage banner settings.
- `GET /api/v1/products/{slug}/reviews` & `POST /api/v1/products/{slug}/reviews` — Approved reviews & moderated submission with verified-purchase detection.
- `POST /api/v1/newsletter/subscribe` — Email subscription with duplicate prevention.
- `POST /api/v1/contact` — Customer concierge inquiry submission.

## Cart & Checkout
- `GET /api/v1/cart/{session_token}`
- `POST /api/v1/cart/{session_token}/items`
- `PATCH /api/v1/cart/{session_token}/items/{item_id}`
- `DELETE /api/v1/cart/{session_token}/items/{item_id}`
- `POST /api/v1/cart/{session_token}/coupon` & `DELETE /api/v1/cart/{session_token}/coupon`
- `POST /api/v1/checkout/quote` — Authoritative server-side subtotal, coupon discount, GST breakdown, Shiprocket courier serviceability/rate, COD eligibility & fee, and payable total.
- `POST /api/v1/checkout/create-order` — Idempotent order creation with phone/pincode validation, COD eligibility verification, and atomic stock reservation (Razorpay) or deduction (COD).

## Payments (Razorpay)
- `POST /api/v1/payments/razorpay/verify` — HMAC-SHA256 signature verification + remote Razorpay amount/currency/status verification (`authorized` stays `authorized`; only `captured` marks order paid/Confirmed and deducts stock).
- `POST /api/v1/payments/razorpay/failure` — Secure failure logging + email notification.
- `POST /api/v1/payments/razorpay/retry/{order_number}` — Creates fresh Razorpay order for failed attempts.
- `POST /api/v1/payments/razorpay/webhook` — Verified & deduplicated (`payment.authorized`, `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`).

## Shipping & Orders (Shiprocket)
- `GET /api/v1/shipping/serviceability` — Pincode check, COD availability, and alcohol/DG-eligible surface courier filtering.
- `GET /api/v1/shipping/track/{order_number}` — Live AWB tracking events, invoice/label URLs, and estimated delivery date.
- `POST /api/v1/shipping/webhook` — Token-verified (`x-api-key` matching `SHIPROCKET_WEBHOOK_TOKEN`) automated status transitions (`Order Confirmed`, `Shipment Created`, `Pickup Scheduled`, `Shipped`, `In Transit`, `Out for Delivery`, `Delivered`, `Cancelled`, `Returned`, `RTO Initiated`, `RTO Delivered`).
- `GET /api/v1/orders/{order_number}`, `POST /api/v1/orders/{order_number}/cancel`, `POST /api/v1/returns`.

## Customer Auth & Admin (`/admin`)
- Customer Auth: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/auth/addresses`, `GET /api/v1/auth/orders`.
- Admin Auth: `POST /api/v1/admin/auth/login`, `GET /api/v1/admin/auth/me`.
- Admin Operations (Bearer JWT + RBAC):
  - `/admin/dashboard`, `/admin/products` (create/edit product, collection, price, stock, images, fragrance notes), `/admin/upload-image`
  - `/admin/inventory`, `/admin/inventory/{variant_id}/adjust`
  - `/admin/orders`, `/admin/orders/{id}/status`, `/admin/orders/{id}/shiprocket/fulfill` (idempotent, generates AWB + label + invoice + pickup), `/admin/orders/{id}/shiprocket/cancel`, `/admin/orders/{id}/refund`
  - `/admin/payments` (includes Razorpay webhook event history), `/admin/payments/{id}/capture`
  - `/admin/shipments` (includes tracking events, label & invoice PDFs), `/admin/cod`, `/admin/returns`, `/admin/reviews`, `/admin/coupons`, `/admin/customers`, `/admin/newsletter`, `/admin/settings`, `/admin/audit-logs`, `/admin/import/shopify/{products|customers|orders}`.
