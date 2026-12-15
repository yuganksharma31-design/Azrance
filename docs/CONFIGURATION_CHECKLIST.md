# Production Configuration & Deployment Checklist

Before switching `INTEGRATION_MODE` from `mock` or `sandbox` to `production`, configure the following variables in your hosting providers. Never commit `.env` or production secrets to GitHub or `netlify.toml`.

## 1. Frontend Public Variables (Netlify Site Settings -> Environment Variables)

| Variable | Value / Purpose | Scope |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `https://YOUR-BACKEND-DOMAIN/api/v1` | Public |
| `NEXT_PUBLIC_SITE_URL` | `https://azrance.netlify.app` (or custom domain) | Public |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | `rzp_test_...` (Test Mode) or `rzp_live_...` (after approval) | Public |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Google Analytics 4 ID (optional) | Public |
| `NEXT_PUBLIC_GSC_VERIFICATION` | Google Search Console verification token (optional) | Public |

## 2. Backend Secret & Runtime Variables (Render / Python Host Environment Settings)

| Variable | Provider / Purpose | Status |
|---|---|---|
| `DATABASE_URL` & `SYNC_DATABASE_URL` | Managed PostgreSQL (`asyncpg` / `psycopg2` or `postgres://`) | Required (persistent DB; avoid ephemeral SQLite) |
| `FRONTEND_URL` & `ALLOWED_ORIGINS` | `https://azrance.netlify.app` (CORS allowlist) | Required |
| `SECRET_KEY` | 64-character random JWT signing key | Required |
| `INTEGRATION_MODE` | `sandbox` (for test keys) or `production` (after live approval) | Required |
| `RAZORPAY_KEY_ID` | Razorpay Key ID (`rzp_test_*` initially) | Required for sandbox/prod |
| `RAZORPAY_KEY_SECRET` | Razorpay Key Secret (server-only) | Required for sandbox/prod |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay Webhook HMAC secret (`https://YOUR-BACKEND/api/v1/payments/razorpay/webhook`) | Required for sandbox/prod |
| `SHIPROCKET_EMAIL` & `SHIPROCKET_PASSWORD` | Shiprocket API user credentials | Required for live Shiprocket |
| `SHIPROCKET_PICKUP_LOCATION` & `SHIPROCKET_PICKUP_PINCODE` | Malad West warehouse pickup nickname & `400095` | Verify exact nickname in Shiprocket |
| `SHIPROCKET_WEBHOOK_TOKEN` | Secret token sent in `x-api-key` header (`https://YOUR-BACKEND/api/v1/shipping/webhook`) | Required for webhook auth |
| `ALLOWED_DG_COURIERS` | Surface/DG-approved perfume courier allowlist | Pre-configured; confirm with Shiprocket AM |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`, `EMAIL_PASSWORD` | Transactional SMTP credentials | Required for live email |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID` | Meta WhatsApp Business Cloud API + approved templates | Optional |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Super Admin credentials | Change default immediately |

## 3. Razorpay Test Mode Setup
1. Log into Razorpay Dashboard -> Switch toggle to **Test Mode**.
2. Go to **Account & Settings -> API Keys -> Generate Test Key** to obtain `rzp_test_...` (`RAZORPAY_KEY_ID` & `NEXT_PUBLIC_RAZORPAY_KEY_ID`) and `RAZORPAY_KEY_SECRET`.
3. Go to **Account & Settings -> Webhooks -> Add New Webhook**:
   - URL: `https://YOUR-BACKEND-DOMAIN/api/v1/payments/razorpay/webhook`
   - Secret: Generate a strong secret and save as `RAZORPAY_WEBHOOK_SECRET` on the backend.
   - Events: `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`.

## 4. Shiprocket Account & Webhook Setup
1. Log into Shiprocket -> **Settings -> API -> Add New API User** -> generate API email & password (`SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`).
2. Under **Settings -> Pickup Address**, confirm exact pickup location nickname (`SHIPROCKET_PICKUP_LOCATION`) and pincode (`400095`).
3. Under **Settings -> API -> Webhooks**:
   - Webhook URL: `https://YOUR-BACKEND-DOMAIN/api/v1/shipping/webhook`
   - Security Token (`x-api-key` header): set matching value in `SHIPROCKET_WEBHOOK_TOKEN` on the backend.
