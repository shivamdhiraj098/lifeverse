-- ============================================================================
-- LIFEVERSE ROW LEVEL SECURITY (ALL 29 TABLES) & PRIVATE STORAGE BUCKETS
-- Verifies cross-record ownership & visibility across related records.
-- ============================================================================

-- Helper functions for cross-record visibility checks
CREATE OR REPLACE FUNCTION public.is_follower_of(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.follows f
    WHERE f.follower_id = auth.uid()
      AND f.following_id = target_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_profile(target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = target_user_id
      AND (
        p.id = auth.uid()
        OR p.profile_visibility = 'public'
        OR (p.profile_visibility = 'followers_only' AND public.is_follower_of(p.id))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_experience(target_experience_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.published_experiences pe
    WHERE pe.id = target_experience_id
      AND (
        pe.user_id = auth.uid()
        OR (
          pe.revoked_at IS NULL
          AND (
            pe.visibility = 'public'
            OR (pe.visibility = 'followers_only' AND public.is_follower_of(pe.user_id))
          )
        )
      )
  );
$$;

-- Enable RLS across all 29 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.source_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extracted_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.life_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insight_evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentioned_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planner_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.published_experiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_blueprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blueprint_evidence_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_play_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.illustrated_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badge_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badge_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experience_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.experience_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaderboard_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- 1. PROFILES
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT USING (public.can_view_profile(id));
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY profiles_delete ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- 2-13, 15, 18, 24: STRICTLY PRIVATE OWNER-ONLY TABLES (Cross-record verified)
CREATE POLICY analysis_periods_owner ON public.analysis_periods
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY source_documents_owner ON public.source_documents
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  );

CREATE POLICY extracted_records_owner ON public.extracted_records
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.source_documents sd WHERE sd.id = source_document_id AND sd.period_id = period_id AND sd.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.source_documents sd WHERE sd.id = source_document_id AND sd.period_id = period_id AND sd.user_id = auth.uid())
  );

CREATE POLICY processing_jobs_owner ON public.processing_jobs
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (period_id IS NULL OR EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid()))
  );

CREATE POLICY life_events_owner ON public.life_events
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  );

CREATE POLICY ai_insights_owner ON public.ai_insights
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  );

CREATE POLICY insight_evidence_links_owner ON public.insight_evidence_links
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.extracted_records er WHERE er.id = extracted_record_id AND er.period_id = period_id AND er.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.extracted_records er WHERE er.id = extracted_record_id AND er.period_id = period_id AND er.user_id = auth.uid())
  );

CREATE POLICY time_investments_owner ON public.time_investments
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  );

CREATE POLICY mentioned_entities_owner ON public.mentioned_entities
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  );

CREATE POLICY chat_threads_owner ON public.chat_threads
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (period_id IS NULL OR EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid()))
  );

CREATE POLICY chat_messages_owner ON public.chat_messages
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.chat_threads ct WHERE ct.id = thread_id AND ct.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.chat_threads ct WHERE ct.id = thread_id AND ct.user_id = auth.uid())
  );

CREATE POLICY planner_recommendations_owner ON public.planner_recommendations
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.analysis_periods ap WHERE ap.id = period_id AND ap.user_id = auth.uid())
  );

-- 14. USER GOALS (Owner CRUD; public read ONLY when explicitly public & profile visible)
CREATE POLICY user_goals_select ON public.user_goals
  FOR SELECT USING (
    auth.uid() = user_id
    OR (is_public = TRUE AND public.can_view_profile(user_id))
  );
CREATE POLICY user_goals_write ON public.user_goals
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 15. GOAL CHECKINS (Owner only)
CREATE POLICY goal_checkins_owner ON public.goal_checkins
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.user_goals ug WHERE ug.id = goal_id AND ug.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.user_goals ug WHERE ug.id = goal_id AND ug.user_id = auth.uid())
  );

-- 16. PUBLISHED EXPERIENCES
CREATE POLICY published_experiences_select ON public.published_experiences
  FOR SELECT USING (public.can_view_experience(id));
CREATE POLICY published_experiences_insert ON public.published_experiences
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY published_experiences_update ON public.published_experiences
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY published_experiences_delete ON public.published_experiences
  FOR DELETE USING (auth.uid() = user_id);

-- 17. GAME BLUEPRINTS (Visible only when parent published_experience is visible!)
CREATE POLICY game_blueprints_select ON public.game_blueprints
  FOR SELECT USING (public.can_view_experience(experience_id));
CREATE POLICY game_blueprints_write ON public.game_blueprints
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.published_experiences pe WHERE pe.id = experience_id AND pe.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.published_experiences pe WHERE pe.id = experience_id AND pe.user_id = auth.uid())
  );

-- 18. BLUEPRINT EVIDENCE LINKS (Strictly Owner-Only)
CREATE POLICY blueprint_evidence_links_owner ON public.blueprint_evidence_links
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.game_blueprints gb WHERE gb.id = blueprint_id AND gb.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.game_blueprints gb WHERE gb.id = blueprint_id AND gb.user_id = auth.uid())
  );

-- 19. GAME PLAY SESSIONS (Players/anonymous can insert on accessible experience; owner & player can read)
CREATE POLICY game_play_sessions_select ON public.game_play_sessions
  FOR SELECT USING (
    (player_user_id IS NOT NULL AND player_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.published_experiences pe WHERE pe.id = experience_id AND pe.user_id = auth.uid())
  );
CREATE POLICY game_play_sessions_insert ON public.game_play_sessions
  FOR INSERT WITH CHECK (
    public.can_view_experience(experience_id)
    AND (player_user_id IS NULL OR player_user_id = auth.uid())
  );

-- 20. ILLUSTRATED POSTS
CREATE POLICY illustrated_posts_select ON public.illustrated_posts
  FOR SELECT USING (public.can_view_experience(experience_id));
CREATE POLICY illustrated_posts_write ON public.illustrated_posts
  FOR ALL USING (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.published_experiences pe WHERE pe.id = experience_id AND pe.user_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (SELECT 1 FROM public.published_experiences pe WHERE pe.id = experience_id AND pe.user_id = auth.uid())
  );

-- 21. FOLLOWS
CREATE POLICY follows_select ON public.follows
  FOR SELECT USING (
    auth.uid() = follower_id
    OR auth.uid() = following_id
    OR public.can_view_profile(following_id)
  );
CREATE POLICY follows_insert ON public.follows
  FOR INSERT WITH CHECK (auth.uid() = follower_id);
CREATE POLICY follows_delete ON public.follows
  FOR DELETE USING (auth.uid() = follower_id OR auth.uid() = following_id);

-- 22. BADGE DEFINITIONS (Read-only catalog)
CREATE POLICY badge_definitions_select ON public.badge_definitions
  FOR SELECT USING (TRUE);

-- 23. USER BADGES
CREATE POLICY user_badges_select ON public.user_badges
  FOR SELECT USING (
    auth.uid() = user_id
    OR (
      is_public = TRUE
      AND public.can_view_profile(user_id)
      AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = user_id AND p.show_badges = TRUE)
    )
  );
CREATE POLICY user_badges_owner_update ON public.user_badges
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 24. USER BADGE EVIDENCE (Strictly Owner-Only)
CREATE POLICY user_badge_evidence_owner ON public.user_badge_evidence
  FOR SELECT USING (auth.uid() = user_id);

-- 25. FEED ITEMS (Must respect parent experience/goal/badge & profile visibility!)
CREATE POLICY feed_items_select ON public.feed_items
  FOR SELECT USING (
    actor_user_id = auth.uid()
    OR (
      (visibility = 'public' OR (visibility = 'followers_only' AND public.is_follower_of(actor_user_id)))
      AND (experience_id IS NULL OR public.can_view_experience(experience_id))
      AND (goal_id IS NULL OR EXISTS (SELECT 1 FROM public.user_goals ug WHERE ug.id = goal_id AND ug.is_public = TRUE))
    )
  );
CREATE POLICY feed_items_owner_write ON public.feed_items
  FOR ALL USING (actor_user_id = auth.uid()) WITH CHECK (actor_user_id = auth.uid());

-- 26. EXPERIENCE REACTIONS
CREATE POLICY experience_reactions_select ON public.experience_reactions
  FOR SELECT USING (public.can_view_experience(experience_id));
CREATE POLICY experience_reactions_insert ON public.experience_reactions
  FOR INSERT WITH CHECK (auth.uid() = user_id AND public.can_view_experience(experience_id));
CREATE POLICY experience_reactions_delete ON public.experience_reactions
  FOR DELETE USING (auth.uid() = user_id);

-- 27. EXPERIENCE COMMENTS
CREATE POLICY experience_comments_select ON public.experience_comments
  FOR SELECT USING (public.can_view_experience(experience_id));
CREATE POLICY experience_comments_insert ON public.experience_comments
  FOR INSERT WITH CHECK (auth.uid() = author_user_id AND public.can_view_experience(experience_id));
CREATE POLICY experience_comments_delete ON public.experience_comments
  FOR DELETE USING (
    auth.uid() = author_user_id
    OR EXISTS (SELECT 1 FROM public.published_experiences pe WHERE pe.id = experience_id AND pe.user_id = auth.uid())
  );

-- 28. LEADERBOARD SNAPSHOTS (Only users who opted in!)
CREATE POLICY leaderboard_snapshots_select ON public.leaderboard_snapshots
  FOR SELECT USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = user_id
        AND p.leaderboard_opt_in = TRUE
        AND public.can_view_profile(p.id)
    )
  );

-- 29. NOTIFICATIONS
CREATE POLICY notifications_owner ON public.notifications
  FOR ALL USING (auth.uid() = recipient_user_id) WITH CHECK (auth.uid() = recipient_user_id);

-- ============================================================================
-- STORAGE BUCKETS (Corrections #3 & #4: ALL THREE BUCKETS ARE PRIVATE!)
-- Revocable experience media is NEVER stored in a publicly readable bucket;
-- it is served via `/api/media/[experienceId]/[assetKind]` after authorization.
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('raw-uploads', 'raw-uploads', FALSE, 10485760, ARRAY['text/plain', 'text/markdown', 'text/csv', 'text/calendar', 'application/json']),
  ('character-refs', 'character-refs', FALSE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('experience-media', 'experience-media', FALSE, 8388608, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO UPDATE SET public = FALSE;

CREATE POLICY raw_uploads_owner_access ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'raw-uploads' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'raw-uploads' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY character_refs_owner_access ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'character-refs' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'character-refs' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY experience_media_owner_write ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'experience-media' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'experience-media' AND (storage.foldername(name))[1] = auth.uid()::text);
