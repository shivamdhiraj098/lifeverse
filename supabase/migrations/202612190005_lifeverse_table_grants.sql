-- ============================================================================
-- LIFEVERSE MIGRATION 005: Explicit least-privilege table grants
-- Required on Supabase projects where default table privileges for `anon`,
-- `authenticated`, and `service_role` do not include DML grants on new tables.
-- All row access remains strictly governed by RLS policies from migration 002.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 1. Trusted server-side `service_role`: full DML on all 29 LIFEVERSE tables
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.ai_insights,
  public.analysis_periods,
  public.badge_definitions,
  public.blueprint_evidence_links,
  public.chat_messages,
  public.chat_threads,
  public.experience_comments,
  public.experience_reactions,
  public.extracted_records,
  public.feed_items,
  public.follows,
  public.game_blueprints,
  public.game_play_sessions,
  public.goal_checkins,
  public.illustrated_posts,
  public.insight_evidence_links,
  public.leaderboard_snapshots,
  public.life_events,
  public.mentioned_entities,
  public.notifications,
  public.planner_recommendations,
  public.processing_jobs,
  public.profiles,
  public.published_experiences,
  public.source_documents,
  public.time_investments,
  public.user_badge_evidence,
  public.user_badges,
  public.user_goals
TO service_role;

-- 2. Anonymous visitors (`anon` / publishable key): read-only on public-facing tables
-- RLS filters strictly to public, non-revoked, opted-in records only.
GRANT SELECT ON TABLE
  public.badge_definitions,
  public.experience_comments,
  public.experience_reactions,
  public.feed_items,
  public.follows,
  public.game_blueprints,
  public.illustrated_posts,
  public.leaderboard_snapshots,
  public.profiles,
  public.published_experiences,
  public.user_badges,
  public.user_goals
TO anon;

-- 3. Authenticated users: read-only on server-managed gamification/ranking tables
GRANT SELECT ON TABLE
  public.badge_definitions,
  public.leaderboard_snapshots,
  public.user_badge_evidence,
  public.user_badges
TO authenticated;

-- 4. Authenticated users: DML on user-owned & social tables (strictly gated by RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.ai_insights,
  public.analysis_periods,
  public.blueprint_evidence_links,
  public.chat_messages,
  public.chat_threads,
  public.experience_comments,
  public.experience_reactions,
  public.extracted_records,
  public.feed_items,
  public.follows,
  public.game_blueprints,
  public.game_play_sessions,
  public.goal_checkins,
  public.illustrated_posts,
  public.insight_evidence_links,
  public.life_events,
  public.mentioned_entities,
  public.notifications,
  public.planner_recommendations,
  public.processing_jobs,
  public.profiles,
  public.published_experiences,
  public.source_documents,
  public.time_investments,
  public.user_goals
TO authenticated;
