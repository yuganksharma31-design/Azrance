# AZRANCE — Independent Luxury Fragrance E-Commerce Platform

Complete, independent luxury perfume e-commerce platform replacing the existing Shopify storefront (`azrance.com`) with zero runtime dependency on Shopify APIs.

## Directory Structure
- `backend/`: FastAPI + SQLAlchemy 2.0 + Alembic + PostgreSQL (with SQLite local/CI support) + Razorpay + Shiprocket + Email/WhatsApp notifications + Shopify CSV migration + RBAC Admin API.
- `frontend/`: Next.js 15 App Router + TypeScript + Tailwind CSS + Three.js / React Three Fiber / Drei + GSAP + Framer Motion.
- `docs/`: Architecture, API documentation, Shopify migration guide, Testing report, and Configuration checklist.
- `.env.example` & `docker-compose.yml`: Production PostgreSQL 16 + backend + frontend orchestration.

## Local Development Setup

### 1. Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.seed.init_db
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Frontend (Next.js)
```powershell
cd frontend
npm install
npm run dev
```

Open:
- Storefront: `http://localhost:3000`
- Admin Dashboard: `http://localhost:3000/admin` (default bootstrap credentials in `.env.example`: `admin@azrance.com` / `ChangeMe!Azrance2026` — change immediately in production)
- API Docs (Swagger/OpenAPI): `http://localhost:8000/docs`

### 3. Production Deployment (Docker + PostgreSQL 16)
1. Copy `.env.example` to `.env` and populate production secrets (`DATABASE_URL`, `SECRET_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, SMTP & WhatsApp credentials, and new `ADMIN_PASSWORD`).
2. Run:
   ```bash
   docker compose up -d --build
   ```
3. Configure HTTPS reverse proxy (Nginx / Caddy / Cloudflare) in front of `:3000` and `:8000`.
4. Register webhooks:
   - Razorpay Webhook URL: `https://api.azrance.com/api/v1/payments/razorpay/webhook` (`payment.captured`, `payment.failed`, `order.paid`, `refund.processed`)
   - Shiprocket Webhook URL: `https://api.azrance.com/api/v1/shipping/webhook`
