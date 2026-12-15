# AZRANCE — Netlify + Supabase migration workspace

## Status

This package is a cleaned migration starting point. It is **not yet a production-ready migration**. The current storefront and admin UI are preserved, and the existing FastAPI backend is retained as the functional reference until each API has a tested Next.js replacement. Do not remove or deploy the legacy backend as the production backend until the migration and acceptance tests are complete.

## Target architecture

- **Netlify:** Next.js application hosting and server-side Route Handlers (Netlify Functions via the Next.js adapter).
- **Supabase:** managed PostgreSQL, Auth and Storage.
- **Razorpay / Shiprocket:** called only from server-side routes; credentials remain server-only.
- **Local development:** Next.js runs locally; it connects to a development Supabase project. Production should use a separate Supabase project or isolated production data.

## Important current-state findings

- The Next.js application is in `frontend/`. Run npm commands from that directory.
- The existing `frontend/src/lib/api.ts` still defaults to the legacy FastAPI URL (`http://localhost:8000/api/v1`). The API client must be changed as each corresponding Next.js route is implemented.
- The current frontend has no replacement API route set for the FastAPI routers. The backend migration is therefore still outstanding.
- The current backend source is retained under `backend/` for reference. It is not executed by Netlify.
- `render.yaml` is retained as a legacy reference only; it is not part of the target deployment.
- No existing local SQLite database is included in this cleaned package. Do not migrate local demo/test customer or order records into production.

## Local setup

1. Install Node.js 20 or newer.
2. Open PowerShell in `frontend/`.
3. Copy `.env.example` to `.env.local` and fill in the Supabase project URL and publishable/anon key. Keep the service-role/secret key server-only.
4. Install dependencies and run the current frontend:

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

5. Baseline production build:

   ```powershell
   npm run build
   ```

## Supabase configuration

In the Supabase project dashboard, obtain the Project URL and publishable key (or legacy anon key). Put those in `frontend/.env.local` using the names shown in `frontend/.env.example`.

The service-role/secret key bypasses Row Level Security. It must only be used by trusted server-side code, never by client components, never in a `NEXT_PUBLIC_` variable, and never committed to source control.

Do not create production tables by guessing. First map every SQLAlchemy model and relationship to PostgreSQL, then create reviewed SQL migrations with constraints, indexes, RLS policies and least-privilege access. Supabase Auth identity mapping and admin authorization must be designed before enabling customer/admin writes.

## Migration order

1. Inventory the existing FastAPI endpoints, SQLAlchemy models, validation schemas and service behavior.
2. Design Supabase schema and migration scripts from the actual models.
3. Implement server-side Supabase access and authentication/session handling.
4. Migrate catalogue, cart and customer/address endpoints.
5. Migrate checkout and order creation with atomic stock reservation and idempotency.
6. Migrate Razorpay order creation, signature verification, webhook verification, capture and refunds.
7. Migrate Shiprocket serviceability, shipment, AWB, tracking and reverse pickup.
8. Migrate every admin section with server-side role checks and audit logging.
9. Add integration tests, webhook replay tests, RLS tests, backup/restore checks and production smoke tests.
10. Switch the frontend API client to same-origin `/api/...` routes only after each route is implemented and tested.

## Netlify deployment

The root `netlify.toml` is configured to build the Next.js app from `frontend/`. Deploy from the project root after local dependencies are installed and the production build passes:

```powershell
netlify login
netlify link
netlify deploy --build --prod
```

Set environment variables in Netlify Site configuration. Do not put secrets in `netlify.toml`. The deployment is not a substitute for completing the FastAPI migration.

## Production safety checklist

- Separate development and production Supabase data.
- Enable RLS for customer-accessible tables and test cross-customer isolation.
- Keep service-role keys and payment/shipping secrets server-side.
- Use secure HttpOnly cookies for admin/customer sessions where appropriate.
- Verify Razorpay signatures and webhook signatures against the raw request body.
- Make payment and shipping webhooks idempotent.
- Use database transactions/RPC for stock reservation, order creation and refunds.
- Back up database data and Supabase Storage objects; database backups alone do not contain uploaded object binaries.
- Never import local demo users/orders as real production data.
