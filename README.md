# LIFEVERSE — AI-Powered Social Network for Playable Life Experiences

LIFEVERSE transforms real-life journals, project logs, calendar exports, and CSV records into:
1. **Playable 2D 16-Bit Pixel-Art Life Games** (powered by a deterministic Phaser 4.3.0 blueprint engine—zero AI-generated executable code).
2. **Character-Consistent 2D Illustrated Social Posts** anchored to the creator's profile picture.
3. **Private Personal Intelligence Dashboard** with Selected Window vs. Actual Data Coverage tracking, 15 epistemic overview insights (`Verified Fact`, `Interpretation`, `Hypothesis`, `Insufficient Data`), an interactive monthly timeline, and recorded-vs-estimated time-investment charts.
4. **Ask Your Life** — a private RAG personal history chatbot with source citations and missing-data acknowledgment.
5. **Next Year Planner** — `START` / `STOP` / `CONTINUE` / `IMPROVE` history-grounded recommendations and private-by-default Goal Tracking.
6. **Optional Goal Quest** — an independent playable projection toward future goals with hypothetical steps transparently labeled.
7. **Purpose-Driven Social Network, Gaming Badges, Opt-In Normalized Leaderboards, and 9:16 Instagram Story Sharing** with revocable public links and private storage media streaming.

---

## Quick Start (Zero External Credentials Required)

```bash
cd lifeverse
npm install
npm run dev
```

Open `http://localhost:3000`. When external keys are omitted in development, LIFEVERSE automatically runs in **clearly labelled Isolated Local Demo Mode** backed by `.lifeverse-local/` with sample accounts (`@maya_pixel`, `@alex_runner`) and full registration/upload/analysis/game workflows.

> **Production Security Rule:** In `NODE_ENV=production`, LIFEVERSE **never** silently falls back to mock authentication or demo data storage. Configure Supabase credentials before running in production.

---

## Environment Configuration (`.env.local`)

Copy `.env.example` to `.env.local` and populate credentials when available:

| Variable | Scope | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | Public | Base canonical URL for shareable `/play/[slug]` and `/post/[slug]` links & Open Graph cards |
| `LIFEVERSE_DEMO_MODE` | Server | `true` enables isolated local demo storage in dev/CI; set `false` when connecting Supabase |
| `LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION` | Server | Must remain `false` in real production; prevents accidental production mock fallback |
| `LIFEVERSE_SESSION_SECRET` | Server-only | 32+ char HMAC secret for local demo session signing |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Supabase anon/public key (enforces 29-table Row Level Security) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Used strictly on server for revocable private storage delivery & full account deletion |
| `GEMINI_API_KEY` | **Server-only** | Enables live `GeminiAIProvider` (`@google/genai`) for structured analysis, RAG chat, planner, and game blueprints |
| `GEMINI_EMBEDDING_API_KEY` | **Server-only** | Optional separate key for embeddings (falls back to `GEMINI_API_KEY`) |
| `IMAGE_GENERATION_API_KEY` | **Server-only** | Optional separate key for live AI post illustrations (falls back to `GEMINI_API_KEY`) |
| `EMAIL_PROVIDER_API_KEY` | **Server-only** | Optional transactional email provider key |

---

## Supabase Database Setup (29 Tables + Cross-Record RLS + 3 Private Buckets)

See the full step-by-step manual guide: **[docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md)**.

Apply the SQL migrations in order against local Supabase (`npx supabase db reset`) or a hosted Supabase SQL Editor:
1. `supabase/migrations/202612190001_lifeverse_schema.sql` — All 29 tables, composite ownership foreign keys, `pgvector` HNSW & `tsvector` GIN indexes.
2. `supabase/migrations/202612190002_lifeverse_rls_and_storage.sql` — Cross-record RLS policies on all 29 tables and 3 private buckets (`raw-uploads`, `character-refs`, `experience-media`).
3. `supabase/migrations/202612190003_lifeverse_counters_and_triggers.sql` — Atomic `SECURITY DEFINER` triggers keeping `followers_count`, `following_count`, `likes_count`, `comments_count`, and `plays_count` accurate under RLS.
4. `supabase/migrations/202612190004_expand_upload_mimes_and_job_queue.sql` — PDF/DOCX MIME allowlist on `raw-uploads`, persistent job queue lease columns, and `claim_next_processing_job(...)` (`service_role` only).
5. `supabase/seed.sql` — Deterministic 17-badge catalog across all 6 badge categories.

## Supported Uploads & Exports
- **Uploads (non-executing, validated):** `.txt`, `.md`, `.csv`, `.ics`, `.json`, `.log`, `.pdf` (`unpdf`), and macro-free `.docx` (`jszip` safety pre-scan + `mammoth`). Macro-enabled `.docm` and legacy `.doc` are rejected.
- **Instagram Story Export:** Real `1080×1920` PNG download via `/api/media/[experienceId]/story-png` (`next/og`), gated by current publishing status and returning `410 Gone` immediately after revocation.

## Background Job Queue
- Local demo mode uses `InlineDemoJobQueue` (`src/modules/jobs/job-queue.ts`) writing full status/progress/retry metadata to `processing_jobs` (inspectable via `GET /api/jobs`).
- Production Supabase mode ships `PersistentSupabaseJobQueue` + `src/workers/job-worker-runner.ts` using atomic `FOR UPDATE SKIP LOCKED` lease claiming.

---

## Quality & Verification Commands

```bash
npm run lint        # ESLint flat config (Next.js core-web-vitals + TypeScript)
npm run typecheck   # Strict TypeScript (strict + noUncheckedIndexedAccess)
npm run test        # Vitest unit & integration test suites
npm run build       # Production Next.js 16 build
npm run test:e2e    # Playwright full 13-step E2E journey + failure cases + axe-core WCAG 2.2 AA audit
```
