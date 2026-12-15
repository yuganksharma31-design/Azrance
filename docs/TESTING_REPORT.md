# AZRANCE Platform Testing & Verification Report

## 1. Backend Integration Test Suite (`pytest`)
Executed via:
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
**Observed Result**: `5 passed in 5.08s` (`INTEGRATION_MODE=mock`, SQLite async test database):
1. `test_catalog_and_fragrance_notes` — Verified all 13 seeded AZRANCE fragrances load with distinct, product-specific Top/Heart/Base fragrance pyramids (`Desert Gem` vs `Bleu Intense`).
2. `test_shiprocket_serviceability_and_dg_filter` — Verified serviceable pincode (`400095`), unserviceable pincode (`999999`), COD eligibility, and alcohol dangerous-goods courier filtering (excluding air-only carriers like `Air Express Cargo`).
3. `test_prepaid_razorpay_checkout_verify_webhook_and_refund` — Verified server-side quote calculation (`AZRANCE10` coupon + free shipping above ₹999), checkout idempotency replay, invalid Razorpay signature rejection (`400`), mock-mode Razorpay verification, and duplicate webhook `event_id` deduplication (`duplicate_ignored`).
4. `test_cod_admin_shiprocket_return_and_import` — Verified COD order creation (separate from Razorpay), admin authentication, Shiprocket adhoc order + AWB assignment + live tracking, delivery transition, 5-day return eligibility & RMA creation, admin dashboard metrics, and Shopify Customers CSV import.
5. `test_newsletter_duplicate_prevention_and_reviews` — Verified newsletter subscription and duplicate prevention (`duplicate: True`).

## 2. Frontend Production Build (`next build`)
Executed via `npm run build` in `frontend/`:
- **Observed Result**: Compiled cleanly with zero TypeScript or ESLint errors; generated all 13 routes (`/`, `/collections`, `/products/[slug]`, `/cart`, `/checkout`, `/orders/[orderNumber]`, `/account`, `/about`, `/contact`, `/policies/[slug]`, `/admin`, `/sitemap.xml`, `/robots.txt`).

## 3. Integration Modes Distinction
- **`mock` mode** (active locally for testing without live API keys): Simulates Razorpay order creation/signature/refunds and Shiprocket serviceability/AWB/labels/tracking deterministically, and logs notifications as `mock_sent`.
- **`sandbox` mode**: Uses live Razorpay Test keys (`rzp_test_*`) and Shiprocket API credentials against official sandbox/test endpoints.
- **`production` mode**: Uses verified live Razorpay, Shiprocket, SMTP, WhatsApp Cloud API, and PostgreSQL 16 credentials via `.env`.
