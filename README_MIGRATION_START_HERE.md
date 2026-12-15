# AZRANCE migration package — start here

1. Read `docs/NETLIFY_SUPABASE_MIGRATION.md`.
2. The Next.js project is `frontend/`; run `npm ci` and `npm run build` there.
3. Copy `frontend/.env.example` to `frontend/.env.local` and add your Supabase URL and public key.
4. Do not put your Supabase service-role key in client-side code or share it in chat.
5. The FastAPI backend is preserved under `backend/` as the reference implementation. It has not yet been fully migrated to Netlify.
