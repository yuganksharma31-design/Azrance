# AZRANCE — Netlify + Supabase Deployment Guide

## 1. Architecture Overview
- **Hosting:** Netlify (`netlify.toml` builds from `frontend/` with `@netlify/plugin-nextjs` and Node 20).
- **Application & APIs:** Next.js App Router (`frontend/src/app/api/v1/*`) deployed as Netlify Functions. No production FastAPI server is required.
- **Database, Auth & Storage:** Supabase PostgreSQL, Supabase Auth, and Supabase Storage (`azrance-products` public bucket).
- **Payments:** Razorpay Checkout + HMAC SHA-256 verification + raw-body webhook handler (`/api/v1/payments/razorpay/webhook`).
- **Logistics:** Shiprocket External API v2 + DG/Surface perfume courier filtering + webhook handler (`/api/v1/shipping/webhook`).
- **Scheduled Jobs:** Netlify Scheduled Function (`frontend/netlify/functions/expire-reservations.mjs`) runs every 15 minutes to release expired unpaid stock reservations.

## 2. Apply Supabase SQL Migrations
Run the two files in `supabase/migrations/` in **Supabase SQL Editor** in order:
1. `202612160001_azrance_schema_extensions.sql`
2. `202612160002_azrance_atomic_rpcs_and_rls.sql`

## 3. Configure Netlify Environment Variables
In **Netlify Site Settings → Environment Variables**, set all variables listed in `frontend/.env.example`:
- **Required for App & Auth:** `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- **Required for Admin Bootstrap:** `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME` (used once if `admin_users` is empty; remove `ADMIN_PASSWORD` after initial login).
- **Important for Netlify Secrets Scanning:**
  - Do **NOT** set `NEXT_PUBLIC_RAZORPAY_KEY_ID` or `NEXT_PUBLIC_API_URL` in Netlify. `RAZORPAY_KEY_ID` is strictly server-only and passed at runtime from `/api/v1/checkout/create-order`; duplicating it into `NEXT_PUBLIC_*` would embed it into client bundles and trigger Netlify's secrets scanner.
  - Do **NOT** set legacy `SITE_URL` or `FRONTEND_URL` with the same URL as `NEXT_PUBLIC_SITE_URL` in Netlify.
  - Mark non-secret public strings (`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) appropriately, and keep all 10 secret keys (`SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_WEBHOOK_TOKEN`, `RESEND_API_KEY`, `WHATSAPP_ACCESS_TOKEN`, `ADMIN_PASSWORD`, `CRON_SECRET`) strictly server-side in Netlify Site Settings (with "Contains secret values" enabled, scoped to Runtime/Functions).
- **Required for Live/Test Razorpay:** `INTEGRATION_MODE=sandbox`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
- **Required for Live/Sandbox Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE=400095`, `SHIPROCKET_WEBHOOK_TOKEN`.
- **Required for Serverless Transactional Email:** `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`.
- **Required for Scheduled Reservation Expiry:** `CRON_SECRET`.

## 4. Webhook Endpoints to Register
After deploying to Netlify (`https://your-site.netlify.app`):
- **Razorpay Dashboard → Webhooks:**
  - URL: `https://your-site.netlify.app/api/v1/payments/razorpay/webhook`
  - Events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`
- **Shiprocket Dashboard → Settings → API → Webhooks:**
  - URL: `https://your-site.netlify.app/api/v1/shipping/webhook`
  - Header `x-api-key`: matching `SHIPROCKET_WEBHOOK_TOKEN`

## 5. First-Time Store Setup
1. Sign in at `/admin` using your configured admin credentials.
2. Open **Inventory** and set real on-hand stock quantities for your 13 fragrances (seed defaults start at `0` for safety).
3. Test checkout in Razorpay Test Mode (`rzp_test_*`) or `mock` mode before switching `INTEGRATION_MODE=production`.
