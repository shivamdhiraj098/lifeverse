# LIFEVERSE — Manual Supabase Setup & Migration Guide

Use this guide when you are ready to connect LIFEVERSE to a **hosted Supabase project** or a **local Docker Supabase stack** and switch off isolated local demo mode.

> [!IMPORTANT]
> LIFEVERSE refuses to fall back to demo authentication or local file storage when `NODE_ENV=production`. Keep `LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION=false` in real production deployments.

---

## 1. Choose Your Supabase Environment

### Option A: Hosted Supabase Project (Recommended for Staging / Production)
1. Sign in at [supabase.com](https://supabase.com) and create a new project.
2. Save the database password securely in your password manager (never in Git).
3. In **Project Settings → API**, copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / public key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role / secret key** → `SUPABASE_SERVICE_ROLE_KEY` *(server-only; never expose to the browser)*

### Option B: Local Supabase via Docker Desktop
1. Start Docker Desktop on your machine.
2. From `lifeverse/`, initialize and start the local stack:
   ```bash
   npx supabase init
   npx supabase start
   npx supabase status
   ```
3. Copy the printed `API URL`, `anon key`, and `service_role key` into `.env.local`.

---

## 2. Apply Migrations in Exact Order

### Using the Supabase CLI
```bash
cd lifeverse
npx supabase link --project-ref <your-project-ref>   # skip for local Docker
npx supabase db push
```
Then load the deterministic badge seed catalog:
```bash
psql "$DATABASE_URL" -f supabase/seed.sql
```
*(For local Docker, `npx supabase db reset` applies all migrations and `supabase/seed.sql` together.)*

### Using the Hosted SQL Editor (Manual Copy/Paste)
Run these files **in exact order**:
1. `supabase/migrations/202612190001_lifeverse_schema.sql` — Extensions (`pgcrypto`, `citext`, `vector`), 29 tables, composite ownership FKs, GIN `tsvector` and HNSW `pgvector` indexes.
2. `supabase/migrations/202612190002_lifeverse_rls_and_storage.sql` — RLS helper functions, policies on all 29 tables, and **3 private storage buckets** (`raw-uploads`, `character-refs`, `experience-media`).
3. `supabase/migrations/202612190003_lifeverse_counters_and_triggers.sql` — Atomic `SECURITY DEFINER` triggers keeping `followers_count`, `following_count`, `likes_count`, `comments_count`, and `plays_count` synced.
4. `supabase/migrations/202612190004_expand_upload_mimes_and_job_queue.sql` — PDF/DOCX MIME types on `raw-uploads`, persistent job queue lease columns, and `claim_next_processing_job(...)` (`service_role` only).
5. `supabase/seed.sql` — 17 deterministic badge definitions across all 6 categories.

---

## 3. Configure Authentication & URLs

In **Authentication → URL Configuration**:
- **Site URL:** `http://localhost:3000` (local) or your production domain (`https://yourdomain.com`).
- **Redirect URLs:** Add `<Site URL>/login` and `<Site URL>/create`.
- **Email Auth:** Enable Email/Password. Optionally configure SMTP / Resend if you enable email confirmation.

---

## 4. Configure `.env.local`

Copy `.env.example` to `.env.local` inside `lifeverse/`:

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Disable local demo mode when Supabase is connected
LIFEVERSE_DEMO_MODE=false
LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION=false

# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>

# Gemini AI & Embeddings (server-only)
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_ANALYSIS_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=text-embedding-004

# Optional separate keys
GEMINI_EMBEDDING_API_KEY=
IMAGE_GENERATION_API_KEY=
GEMINI_IMAGE_MODEL=imagen-3.0-generate-002
EMAIL_PROVIDER_API_KEY=
EMAIL_FROM_ADDRESS=noreply@yourdomain.com
```

> [!WARNING]
> Only `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` may carry the `NEXT_PUBLIC_` prefix. All secret keys must stay server-only.

---

## 5. Verification Checklist (Run in SQL Editor)

Confirm **29 tables**, **RLS enabled on all 29**, **3 private buckets**, and **17 badge definitions**:

```sql
-- 1. Should return 29 rows, all with rowsecurity = true
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Should return 3 buckets, ALL with public = false
SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('raw-uploads', 'character-refs', 'experience-media')
ORDER BY id;

-- 3. Should return 17 seeded badges
SELECT COUNT(*) AS badge_count FROM public.badge_definitions;

-- 4. Verify counter triggers exist
SELECT trigger_name, event_object_table
FROM information_schema.triggers
WHERE trigger_schema = 'public'
ORDER BY event_object_table, trigger_name;

-- 5. Verify worker claim RPC is NOT executable by anon/authenticated
SELECT grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name = 'claim_next_processing_job';
```

---

## 6. Post-Connection Application Smoke Test

1. Start the app against Supabase:
   ```bash
   cd lifeverse
   npm run build
   npm run start
   ```
2. Visit `/api/status` and confirm:
   - `"dataBackendMode": "supabase"`
   - `"aiBackendMode": "gemini_live"` (if `GEMINI_API_KEY` is set)
   - `"hasSupabaseCredentials": true`
3. Register two test users (`User A` and `User B`):
   - Confirm `User A`'s `leaderboard_opt_in` defaults to `false`.
   - Upload a `.md`, `.csv`, `.ics`, `.pdf`, or `.docx` file as `User A`; verify the object appears inside private bucket `raw-uploads/<userA-id>/...` and is **not** publicly fetchable.
   - As `User B`, verify `GET /api/periods/<userA-period-id>` returns `403`.
   - Publish an experience as `User A`, verify anonymous access to `/play/<slug>` and `/api/media/<id>/story-png` returns `200`, then click **Revoke Access** in `/settings` and verify both return revoked/`410 Gone`.
   - Verify `User A` account deletion removes Auth user, rows, and objects across all 3 private buckets.

---

## 7. Running a Future Persistent Background Worker

Migration `004` equips `public.processing_jobs` with lease columns and `claim_next_processing_job(...)`.

When you move heavy AI analysis off request handlers onto a dedicated worker container/cron:
- Enqueue rows with `status = 'queued'` via `PersistentSupabaseJobQueue` (`src/modules/jobs/job-queue.ts`).
- Run `runWorkerPollOnce` from `src/workers/job-worker-runner.ts` inside a background process holding `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY`.
- Configure lease timeout (default `300s`) and `max_attempts` (default `3`) with exponential backoff.

---

## 8. Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| `503 CONFIGURATION_REQUIRED` in production | Missing Supabase URL/anon key with `NODE_ENV=production` | Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| `permission denied for function claim_next_processing_job` | Called with anon/authenticated client instead of server worker | Invoke only via `createSupabaseServiceRoleClient()` on trusted backend worker |
| `mime type ... is not supported` on PDF/DOCX upload | Migration `004` not applied | Run `202612190004_expand_upload_mimes_and_job_queue.sql` |
| Vector column dimension mismatch | `GEMINI_EMBEDDING_MODEL` changed from 768-dim `text-embedding-004` | Keep `text-embedding-004` (768 dims) or alter `extracted_records.embedding` vector size |
| Revoked media still cached in CDN | Reverse proxy overriding response headers | Ensure CDN respects `Cache-Control: private, no-store, max-age=0, must-revalidate` on `/api/media/*` |
