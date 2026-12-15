# Deploying AZRANCE on Netlify + Persistent Python Backend

AZRANCE uses a split production architecture:
- **Frontend (Next.js 15 + React Three Fiber 3D)**: **Netlify** (`https://azrance.netlify.app/`, configured via `netlify.toml` using `@netlify/plugin-nextjs`).
- **Backend (FastAPI Python)**: **Render** (`render.yaml`) or any Docker/Python host.
- **Persistent Database**: **Managed PostgreSQL** (Render Postgres, Neon.tech, or Supabase — never store production SQLite on an ephemeral container filesystem).

---

## Step 1 — Deploy Persistent PostgreSQL + FastAPI Backend (Render)
1. Push your `E:\azrance_1\azrance` repository to GitHub (ensure `.env` and `azrance_local.db` are not committed with test/local secrets).
2. In Render -> **New -> Blueprint** -> connect your GitHub repo (`render.yaml`).
3. Render provisions `azrance-db` (PostgreSQL) and `azrance-api` (Python FastAPI) and runs:
   ```
   alembic upgrade head && python -m app.seed.init_db && python -m app.seed.update_collections && uvicorn app.main:app --host 0.0.0.0 --port $PORT
   ```
   *(Note: Render's free PostgreSQL plan expires after 30 days; upgrade to Starter or connect a permanent Neon.tech / Supabase PostgreSQL `DATABASE_URL` for long-term persistence.)*
4. In Render -> `azrance-api` -> **Environment**, enter your secrets (never in `netlify.toml` or GitHub):
   - `FRONTEND_URL=https://azrance.netlify.app`
   - `ALLOWED_ORIGINS=https://azrance.netlify.app,https://azrance.com,https://www.azrance.com`
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_WEBHOOK_TOKEN`
   - `ADMIN_PASSWORD`
5. Verify `https://YOUR-BACKEND-DOMAIN/health` returns `{"status": "ok", "database": "connected", ...}`.

## Step 2 — Configure Existing Netlify Site (`https://azrance.netlify.app/`)
1. Keep the existing Netlify site linked to the repository (`netlify.toml` sets `base = "frontend"`, `command = "npm run build"`, `publish = ".next"`, `@netlify/plugin-nextjs`).
2. In **Netlify -> Site configuration -> Environment variables**, set ONLY public variables:
   - `NEXT_PUBLIC_API_URL=https://YOUR-BACKEND-DOMAIN/api/v1`
   - `NEXT_PUBLIC_SITE_URL=https://azrance.netlify.app`
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_...`
3. Trigger **Clear cache and deploy site** after updating `NEXT_PUBLIC_*` variables.

## Step 3 — Local Development vs Production
- **Local Dev**: Run FastAPI on `http://localhost:8000` and Next.js on `http://localhost:3000` (`NEXT_PUBLIC_API_URL` defaults to `http://localhost:8000/api/v1`).
- **Production**: Netlify injects `NEXT_PUBLIC_API_URL=https://YOUR-BACKEND-DOMAIN/api/v1` at build/runtime while backend secrets stay exclusively on the backend host.
