-- ============================================================================
-- LIFEVERSE DATABASE SCHEMA (29 TABLES)
-- Incorporates cross-record foreign key constraints, composite ownership keys,
-- partial/GIN/HNSW indexes, strict opt-in privacy defaults, and epistemic enums.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS vector;

-- Reusable updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. PROFILES
-- ============================================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username CITEXT NOT NULL UNIQUE CHECK (char_length(username) BETWEEN 3 AND 30 AND username ~ '^[a-zA-Z0-9_]+$'),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  bio TEXT NOT NULL DEFAULT '' CHECK (char_length(bio) <= 400),
  avatar_storage_path TEXT,
  character_identity_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  profile_visibility TEXT NOT NULL DEFAULT 'public' CHECK (profile_visibility IN ('public', 'followers_only', 'private')),
  -- Correction #5: Leaderboard participation is explicitly opt-in by default
  leaderboard_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  show_progress_stats BOOLEAN NOT NULL DEFAULT FALSE,
  show_badges BOOLEAN NOT NULL DEFAULT TRUE,
  followers_count INT NOT NULL DEFAULT 0 CHECK (followers_count >= 0),
  following_count INT NOT NULL DEFAULT 0 CHECK (following_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. ANALYSIS PERIODS (Selected Range vs Actual Data Coverage)
-- ============================================================================
CREATE TABLE public.analysis_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  selected_start_date DATE NOT NULL,
  selected_end_date DATE NOT NULL,
  covered_start_date DATE,
  covered_end_date DATE,
  selected_days_count INT NOT NULL CHECK (selected_days_count >= 1),
  covered_days_count INT NOT NULL DEFAULT 0 CHECK (covered_days_count >= 0),
  coverage_ratio NUMERIC(5,4) NOT NULL DEFAULT 0 CHECK (coverage_ratio >= 0 AND coverage_ratio <= 1),
  coverage_months_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_goal_input TEXT CHECK (optional_goal_input IS NULL OR char_length(optional_goal_input) <= 300),
  analysis_status TEXT NOT NULL DEFAULT 'draft' CHECK (analysis_status IN ('draft', 'processing', 'completed', 'failed')),
  generation_source TEXT NOT NULL DEFAULT 'local_deterministic_demo' CHECK (generation_source IN ('gemini_live', 'local_deterministic_demo')),
  last_analyzed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_period_dates CHECK (selected_end_date >= selected_start_date),
  CONSTRAINT chk_covered_dates CHECK (covered_end_date IS NULL OR covered_start_date IS NULL OR covered_end_date >= covered_start_date),
  UNIQUE (id, user_id)
);

CREATE INDEX idx_analysis_periods_user_created ON public.analysis_periods(user_id, created_at DESC);

CREATE TRIGGER trg_analysis_periods_updated_at
  BEFORE UPDATE ON public.analysis_periods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. SOURCE DOCUMENTS (Private Original Uploads & Inline Entries)
-- ============================================================================
CREATE TABLE public.source_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  storage_path TEXT,
  original_filename TEXT NOT NULL CHECK (char_length(original_filename) BETWEEN 1 AND 255),
  mime_type TEXT NOT NULL,
  byte_size INT NOT NULL CHECK (byte_size >= 0 AND byte_size <= 10485760),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('journal', 'calendar', 'csv', 'project_log', 'personal_note', 'activity_record', 'achievement_record', 'other')),
  content_sha256 TEXT NOT NULL CHECK (char_length(content_sha256) = 64),
  extraction_status TEXT NOT NULL DEFAULT 'pending' CHECK (extraction_status IN ('pending', 'extracted', 'failed')),
  extracted_records_count INT NOT NULL DEFAULT 0 CHECK (extracted_records_count >= 0),
  earliest_record_date DATE,
  latest_record_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Cross-record ownership guarantee: source_documents.user_id MUST match analysis_periods.user_id
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE CASCADE,
  UNIQUE (id, user_id),
  UNIQUE (id, period_id, user_id),
  UNIQUE (period_id, content_sha256)
);

CREATE INDEX idx_source_documents_period ON public.source_documents(period_id, created_at DESC);

-- ============================================================================
-- 4. EXTRACTED RECORDS (Normalized Atomic Evidence Chunks)
-- ============================================================================
CREATE TABLE public.extracted_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  source_document_id UUID NOT NULL,
  record_hash TEXT NOT NULL CHECK (char_length(record_hash) = 64),
  occurred_on DATE,
  ended_on DATE,
  date_precision TEXT NOT NULL DEFAULT 'day' CHECK (date_precision IN ('timestamp', 'day', 'month', 'range', 'undated')),
  in_selected_range BOOLEAN NOT NULL DEFAULT TRUE,
  category TEXT NOT NULL CHECK (category IN ('work', 'learning', 'business', 'personal_projects', 'fitness', 'relationships', 'entertainment', 'other')),
  duration_minutes INT CHECK (duration_minutes IS NULL OR (duration_minutes >= 0 AND duration_minutes <= 1440)),
  duration_source TEXT NOT NULL DEFAULT 'unavailable' CHECK (duration_source IN ('recorded', 'estimated', 'unavailable')),
  raw_excerpt TEXT NOT NULL,
  normalized_text TEXT NOT NULL,
  mentioned_people TEXT[] NOT NULL DEFAULT '{}',
  mentioned_projects TEXT[] NOT NULL DEFAULT '{}',
  sentiment_score NUMERIC(4,2) CHECK (sentiment_score IS NULL OR (sentiment_score >= -1.0 AND sentiment_score <= 1.0)),
  search_tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', coalesce(normalized_text, '') || ' ' || coalesce(raw_excerpt, ''))) STORED,
  embedding VECTOR(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (source_document_id, period_id, user_id) REFERENCES public.source_documents(id, period_id, user_id) ON DELETE CASCADE,
  UNIQUE (id, user_id),
  UNIQUE (id, period_id, user_id),
  UNIQUE (period_id, record_hash)
);

CREATE INDEX idx_extracted_records_period_date ON public.extracted_records(period_id, occurred_on);
CREATE INDEX idx_extracted_records_category ON public.extracted_records(period_id, category);
CREATE INDEX idx_extracted_records_tsv ON public.extracted_records USING GIN (search_tsv);
CREATE INDEX idx_extracted_records_embedding ON public.extracted_records USING hnsw (embedding vector_cosine_ops);

-- ============================================================================
-- 5. PROCESSING JOBS (Async Background Pipeline & Idempotency)
-- ============================================================================
CREATE TABLE public.processing_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID,
  job_type TEXT NOT NULL CHECK (job_type IN ('ingest_and_analyze', 'generate_planner', 'generate_life_game', 'generate_goal_quest', 'generate_illustrated_post')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'extracting', 'indexing', 'analyzing', 'validating', 'completed', 'failed')),
  progress_pct INT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  step_message TEXT NOT NULL DEFAULT 'Queued',
  idempotency_key TEXT NOT NULL UNIQUE,
  attempt_count INT NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  result_entity_id UUID,
  error_code TEXT,
  error_detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_processing_jobs_user_status ON public.processing_jobs(user_id, status, created_at DESC);

CREATE TRIGGER trg_processing_jobs_updated_at
  BEFORE UPDATE ON public.processing_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. LIFE EVENTS (Interactive Chronological Timeline)
-- ============================================================================
CREATE TABLE public.life_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  event_kind TEXT NOT NULL CHECK (event_kind IN ('important_event', 'milestone', 'turning_point', 'achievement', 'challenge', 'major_decision', 'priority_change', 'project')),
  project_lifecycle TEXT CHECK (project_lifecycle IS NULL OR project_lifecycle IN ('active', 'completed', 'abandoned', 'repeatedly_postponed')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  month_key TEXT NOT NULL CHECK (month_key ~ '^\d{4}-\d{2}$'),
  epistemic_class TEXT NOT NULL CHECK (epistemic_class IN ('verified_fact', 'interpretation', 'hypothesis')),
  evidence_strength TEXT NOT NULL CHECK (evidence_strength IN ('high', 'medium', 'low')),
  missing_info_note TEXT,
  significance_score INT NOT NULL DEFAULT 50 CHECK (significance_score BETWEEN 0 AND 100),
  generation_source TEXT NOT NULL DEFAULT 'local_deterministic_demo' CHECK (generation_source IN ('gemini_live', 'local_deterministic_demo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE CASCADE,
  UNIQUE (id, user_id),
  UNIQUE (id, period_id, user_id)
);

CREATE INDEX idx_life_events_period_month ON public.life_events(period_id, month_key, start_date);

-- ============================================================================
-- 7. AI INSIGHTS (Private Dashboard Overview & Behavioral Analysis)
-- ============================================================================
CREATE TABLE public.ai_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  domain TEXT NOT NULL CHECK (domain IN ('overview_slot', 'personal_history', 'productivity_time', 'emotional_behavioral', 'achievements_challenges', 'relationships')),
  slot_key TEXT NOT NULL,
  headline TEXT NOT NULL,
  explanation TEXT NOT NULL,
  relevant_start_date DATE,
  relevant_end_date DATE,
  epistemic_class TEXT NOT NULL CHECK (epistemic_class IN ('verified_fact', 'interpretation', 'hypothesis')),
  evidence_strength TEXT NOT NULL CHECK (evidence_strength IN ('high', 'medium', 'low', 'insufficient_data')),
  missing_information TEXT,
  structured_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  generation_source TEXT NOT NULL DEFAULT 'local_deterministic_demo' CHECK (generation_source IN ('gemini_live', 'local_deterministic_demo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE CASCADE,
  UNIQUE (id, user_id),
  UNIQUE (id, period_id, user_id)
);

CREATE INDEX idx_ai_insights_period_domain ON public.ai_insights(period_id, domain, slot_key);

-- ============================================================================
-- 8. INSIGHT EVIDENCE LINKS (Provenance Graph to Extracted Records)
-- ============================================================================
CREATE TABLE public.insight_evidence_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  insight_id UUID,
  life_event_id UUID,
  extracted_record_id UUID NOT NULL,
  source_document_id UUID NOT NULL,
  evidence_quote TEXT NOT NULL,
  rationale TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_evidence_target CHECK (insight_id IS NOT NULL OR life_event_id IS NOT NULL),
  FOREIGN KEY (insight_id, period_id, user_id) REFERENCES public.ai_insights(id, period_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (life_event_id, period_id, user_id) REFERENCES public.life_events(id, period_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (extracted_record_id, period_id, user_id) REFERENCES public.extracted_records(id, period_id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (source_document_id, period_id, user_id) REFERENCES public.source_documents(id, period_id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_insight_evidence_insight ON public.insight_evidence_links(insight_id);
CREATE INDEX idx_insight_evidence_event ON public.insight_evidence_links(life_event_id);

-- ============================================================================
-- 9. TIME INVESTMENTS (Recorded vs Estimated Time Breakdown)
-- ============================================================================
CREATE TABLE public.time_investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  month_key TEXT CHECK (month_key IS NULL OR month_key ~ '^\d{4}-\d{2}$'),
  category TEXT NOT NULL CHECK (category IN ('work', 'learning', 'business', 'personal_projects', 'fitness', 'relationships', 'entertainment', 'other')),
  recorded_minutes INT NOT NULL DEFAULT 0 CHECK (recorded_minutes >= 0),
  estimated_minutes INT NOT NULL DEFAULT 0 CHECK (estimated_minutes >= 0),
  recorded_share_pct NUMERIC(5,2) CHECK (recorded_share_pct IS NULL OR (recorded_share_pct >= 0 AND recorded_share_pct <= 100)),
  availability_status TEXT NOT NULL CHECK (availability_status IN ('verified_recorded', 'partially_estimated', 'insufficient_data')),
  supporting_record_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_time_investments_period ON public.time_investments(period_id, month_key, category);

-- ============================================================================
-- 10. MENTIONED ENTITIES (People, Projects, Skills, Unpursued Ambitions)
-- ============================================================================
CREATE TABLE public.mentioned_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('person', 'project', 'skill', 'unpursued_goal')),
  name TEXT NOT NULL,
  mention_count INT NOT NULL DEFAULT 1 CHECK (mention_count >= 1),
  lifecycle_state TEXT CHECK (lifecycle_state IS NULL OR lifecycle_state IN ('completed', 'abandoned', 'never_pursued', 'ongoing')),
  qualitative_role_summary TEXT NOT NULL,
  epistemic_class TEXT NOT NULL CHECK (epistemic_class IN ('verified_fact', 'interpretation', 'hypothesis')),
  supporting_record_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_mentioned_entities_period_type ON public.mentioned_entities(period_id, entity_type);

-- ============================================================================
-- 11. CHAT THREADS (Ask Your Life)
-- ============================================================================
CREATE TABLE public.chat_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE SET NULL,
  UNIQUE (id, user_id)
);

CREATE INDEX idx_chat_threads_user ON public.chat_threads(user_id, updated_at DESC);

CREATE TRIGGER trg_chat_threads_updated_at
  BEFORE UPDATE ON public.chat_threads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 12. CHAT MESSAGES (Ask Your Life with Epistemic Citations)
-- ============================================================================
CREATE TABLE public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  epistemic_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_data_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  generation_source TEXT NOT NULL DEFAULT 'local_deterministic_demo' CHECK (generation_source IN ('gemini_live', 'local_deterministic_demo', 'user_input')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (thread_id, user_id) REFERENCES public.chat_threads(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_chat_messages_thread ON public.chat_messages(thread_id, created_at ASC);

-- ============================================================================
-- 13. PLANNER RECOMMENDATIONS (Next Year Planner: START / STOP / CONTINUE / IMPROVE)
-- ============================================================================
CREATE TABLE public.planner_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID NOT NULL,
  action_bucket TEXT NOT NULL CHECK (action_bucket IN ('START', 'STOP', 'CONTINUE', 'IMPROVE')),
  title TEXT NOT NULL,
  explanation TEXT NOT NULL,
  historical_evidence_summary TEXT NOT NULL,
  why_it_matters TEXT NOT NULL,
  suggested_action TEXT NOT NULL,
  suggested_timeframe TEXT,
  epistemic_class TEXT NOT NULL CHECK (epistemic_class IN ('verified_fact', 'interpretation', 'hypothesis')),
  supporting_insight_ids UUID[] NOT NULL DEFAULT '{}',
  supporting_record_ids UUID[] NOT NULL DEFAULT '{}',
  is_saved BOOLEAN NOT NULL DEFAULT FALSE,
  generation_source TEXT NOT NULL DEFAULT 'local_deterministic_demo' CHECK (generation_source IN ('gemini_live', 'local_deterministic_demo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE CASCADE,
  UNIQUE (id, user_id)
);

CREATE INDEX idx_planner_recommendations_period ON public.planner_recommendations(period_id, action_bucket);

-- ============================================================================
-- 14. USER GOALS (Private by Default)
-- ============================================================================
CREATE TABLE public.user_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_recommendation_id UUID,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  description TEXT NOT NULL DEFAULT '',
  goal_category TEXT NOT NULL CHECK (goal_category IN ('entrepreneurship', 'fitness', 'education', 'creativity', 'personal_development', 'financial_discipline')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused', 'abandoned')),
  progress_pct INT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  target_date DATE,
  completed_at TIMESTAMPTZ,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (source_recommendation_id, user_id) REFERENCES public.planner_recommendations(id, user_id) ON DELETE SET NULL,
  UNIQUE (id, user_id)
);

CREATE INDEX idx_user_goals_user_status ON public.user_goals(user_id, status, created_at DESC);

CREATE TRIGGER trg_user_goals_updated_at
  BEFORE UPDATE ON public.user_goals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 15. GOAL CHECKINS
-- ============================================================================
CREATE TABLE public.goal_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  progress_pct_before INT NOT NULL CHECK (progress_pct_before BETWEEN 0 AND 100),
  progress_pct_after INT NOT NULL CHECK (progress_pct_after BETWEEN 0 AND 100),
  note TEXT NOT NULL DEFAULT '',
  evidence_record_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (goal_id, user_id) REFERENCES public.user_goals(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (evidence_record_id, user_id) REFERENCES public.extracted_records(id, user_id) ON DELETE SET NULL
);

CREATE INDEX idx_goal_checkins_goal ON public.goal_checkins(goal_id, created_at DESC);

-- ============================================================================
-- 16. PUBLISHED EXPERIENCES (Unified Consent & Revocation Envelope)
-- ============================================================================
CREATE TABLE public.published_experiences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_slug TEXT NOT NULL UNIQUE CHECK (public_slug ~ '^[a-z0-9-]+$'),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID,
  experience_type TEXT NOT NULL CHECK (experience_type IN ('life_game', 'goal_quest', 'illustrated_post')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  short_description TEXT NOT NULL DEFAULT '' CHECK (char_length(short_description) <= 500),
  date_range_label TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'private_draft' CHECK (visibility IN ('private_draft', 'public', 'followers_only', 'revoked')),
  published_consent_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  -- Correction #4: Keys inside PRIVATE bucket `experience-media`, served via controlled endpoint
  cover_media_key TEXT,
  story_9x16_media_key TEXT,
  og_1200x630_media_key TEXT,
  generation_source TEXT NOT NULL DEFAULT 'local_deterministic_demo' CHECK (generation_source IN ('gemini_live', 'local_deterministic_demo')),
  likes_count INT NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  comments_count INT NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
  plays_count INT NOT NULL DEFAULT 0 CHECK (plays_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_publish_consent CHECK (
    visibility NOT IN ('public', 'followers_only') OR published_consent_at IS NOT NULL
  ),
  FOREIGN KEY (period_id, user_id) REFERENCES public.analysis_periods(id, user_id) ON DELETE SET NULL,
  UNIQUE (id, user_id)
);

CREATE INDEX idx_published_experiences_slug ON public.published_experiences(public_slug);
CREATE INDEX idx_published_experiences_user_vis ON public.published_experiences(user_id, visibility, published_at DESC);
CREATE INDEX idx_published_experiences_public_recent ON public.published_experiences(visibility, experience_type, published_at DESC);

CREATE TRIGGER trg_published_experiences_updated_at
  BEFORE UPDATE ON public.published_experiences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 17. GAME BLUEPRINTS (Sanitized JSON Blueprint for Phaser Engine)
-- ============================================================================
CREATE TABLE public.game_blueprints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experience_id UUID NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  game_mode TEXT NOT NULL CHECK (game_mode IN ('life_game', 'goal_quest')),
  goal_statement TEXT,
  theme_id TEXT NOT NULL CHECK (theme_id IN ('retro_city', 'emerald_valley', 'midnight_lab', 'sunset_harbor')),
  schema_version INT NOT NULL DEFAULT 1,
  blueprint_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (experience_id, user_id) REFERENCES public.published_experiences(id, user_id) ON DELETE CASCADE,
  UNIQUE (id, user_id)
);

CREATE TRIGGER trg_game_blueprints_updated_at
  BEFORE UPDATE ON public.game_blueprints
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 18. BLUEPRINT EVIDENCE LINKS (Owner-Only Private Provenance Table)
-- ============================================================================
CREATE TABLE public.blueprint_evidence_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blueprint_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blueprint_node_id TEXT NOT NULL,
  life_event_id UUID,
  extracted_record_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (blueprint_id, user_id) REFERENCES public.game_blueprints(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (life_event_id, user_id) REFERENCES public.life_events(id, user_id) ON DELETE SET NULL,
  FOREIGN KEY (extracted_record_id, user_id) REFERENCES public.extracted_records(id, user_id) ON DELETE SET NULL
);

CREATE INDEX idx_blueprint_evidence_blueprint ON public.blueprint_evidence_links(blueprint_id);

-- ============================================================================
-- 19. GAME PLAY SESSIONS
-- ============================================================================
CREATE TABLE public.game_play_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experience_id UUID NOT NULL REFERENCES public.published_experiences(id) ON DELETE CASCADE,
  player_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  highest_level_reached INT NOT NULL DEFAULT 1 CHECK (highest_level_reached >= 1),
  stages_cleared INT NOT NULL DEFAULT 0 CHECK (stages_cleared >= 0),
  completed_game BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX idx_game_play_sessions_exp ON public.game_play_sessions(experience_id, started_at DESC);
CREATE INDEX idx_game_play_sessions_player ON public.game_play_sessions(player_user_id, started_at DESC);

-- ============================================================================
-- 20. ILLUSTRATED POSTS (Character-Consistent 2D Posts)
-- ============================================================================
CREATE TABLE public.illustrated_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experience_id UUID NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  headline TEXT NOT NULL CHECK (char_length(headline) BETWEEN 1 AND 120),
  caption TEXT NOT NULL CHECK (char_length(caption) <= 800),
  date_label TEXT NOT NULL CHECK (char_length(date_label) <= 80),
  illustration_media_key TEXT NOT NULL,
  style_preset TEXT NOT NULL CHECK (style_preset IN ('pixel_16bit', 'retro_storybook', 'arcade_poster')),
  character_seed_version INT NOT NULL DEFAULT 1,
  attached_badge_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (experience_id, user_id) REFERENCES public.published_experiences(id, user_id) ON DELETE CASCADE
);

CREATE TRIGGER trg_illustrated_posts_updated_at
  BEFORE UPDATE ON public.illustrated_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 21. FOLLOWS (Social Graph)
-- ============================================================================
CREATE TABLE public.follows (
  follower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT chk_no_self_follow CHECK (follower_id <> following_id)
);

CREATE INDEX idx_follows_following ON public.follows(following_id, created_at DESC);

-- ============================================================================
-- 22. BADGE DEFINITIONS (Deterministic Rules Across 6 Categories)
-- ============================================================================
CREATE TABLE public.badge_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  badge_category TEXT NOT NULL CHECK (badge_category IN ('goal_specific', 'stage_specific', 'consistency', 'subject_specific', 'community', 'personal_improvement')),
  sprite_key TEXT NOT NULL,
  rule_spec_json JSONB NOT NULL,
  points_weight INT NOT NULL DEFAULT 10 CHECK (points_weight >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 23. USER BADGES (Publicly Displayable Earned Badges)
-- ============================================================================
CREATE TABLE public.user_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_id UUID NOT NULL REFERENCES public.badge_definitions(id) ON DELETE CASCADE,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  public_award_summary TEXT NOT NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, badge_id),
  UNIQUE (id, user_id)
);

CREATE INDEX idx_user_badges_user ON public.user_badges(user_id, awarded_at DESC);

-- ============================================================================
-- 24. USER BADGE EVIDENCE (Owner-Only Private Rule Trace)
-- ============================================================================
CREATE TABLE public.user_badge_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_badge_id UUID NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rule_evaluation_trace_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  supporting_entity_ids UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (user_badge_id, user_id) REFERENCES public.user_badges(id, user_id) ON DELETE CASCADE
);

-- ============================================================================
-- 25. FEED ITEMS (Purpose-Driven Social Feed)
-- ============================================================================
CREATE TABLE public.feed_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  feed_kind TEXT NOT NULL CHECK (feed_kind IN (
    'published_life_game',
    'published_goal_quest',
    'published_illustrated_post',
    'new_milestone',
    'unlocked_badge',
    'completed_goal',
    'progress_update'
  )),
  experience_id UUID,
  user_badge_id UUID,
  goal_id UUID,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers_only')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (experience_id, actor_user_id) REFERENCES public.published_experiences(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (user_badge_id, actor_user_id) REFERENCES public.user_badges(id, user_id) ON DELETE CASCADE,
  FOREIGN KEY (goal_id, actor_user_id) REFERENCES public.user_goals(id, user_id) ON DELETE CASCADE
);

CREATE INDEX idx_feed_items_created ON public.feed_items(visibility, created_at DESC);
CREATE INDEX idx_feed_items_actor ON public.feed_items(actor_user_id, created_at DESC);

-- ============================================================================
-- 26. EXPERIENCE REACTIONS
-- ============================================================================
CREATE TABLE public.experience_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experience_id UUID NOT NULL REFERENCES public.published_experiences(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction_kind TEXT NOT NULL CHECK (reaction_kind IN ('like', 'celebrate', 'inspired', 'cheer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (experience_id, user_id)
);

CREATE INDEX idx_experience_reactions_exp ON public.experience_reactions(experience_id);

-- ============================================================================
-- 27. EXPERIENCE COMMENTS
-- ============================================================================
CREATE TABLE public.experience_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  experience_id UUID NOT NULL REFERENCES public.published_experiences(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id UUID REFERENCES public.experience_comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_experience_comments_exp ON public.experience_comments(experience_id, created_at ASC);

CREATE TRIGGER trg_experience_comments_updated_at
  BEFORE UPDATE ON public.experience_comments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 28. LEADERBOARD SNAPSHOTS (Normalized Multi-Dimensional Rankings)
-- ============================================================================
CREATE TABLE public.leaderboard_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  board_type TEXT NOT NULL CHECK (board_type IN ('personal_improvement', 'goal_category', 'consistency')),
  goal_category TEXT CHECK (goal_category IS NULL OR goal_category IN ('entrepreneurship', 'fitness', 'education', 'creativity', 'personal_development', 'financial_discipline')),
  window_key TEXT NOT NULL CHECK (window_key IN ('30d', '90d', 'year')),
  normalized_score NUMERIC(6,2) NOT NULL CHECK (normalized_score >= 0 AND normalized_score <= 100),
  formula_explanation_json JSONB NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_board_category CHECK (
    (board_type = 'goal_category' AND goal_category IS NOT NULL) OR
    (board_type <> 'goal_category' AND goal_category IS NULL)
  )
);

CREATE INDEX idx_leaderboard_board_score ON public.leaderboard_snapshots(board_type, goal_category, window_key, normalized_score DESC);

-- ============================================================================
-- 29. NOTIFICATIONS
-- ============================================================================
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('new_follower', 'experience_reaction', 'experience_comment', 'badge_unlocked', 'job_completed', 'goal_milestone')),
  target_url TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_recipient ON public.notifications(recipient_user_id, is_read, created_at DESC);
