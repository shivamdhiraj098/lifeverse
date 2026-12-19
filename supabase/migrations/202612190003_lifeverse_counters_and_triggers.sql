-- ============================================================================
-- LIFEVERSE ATOMIC COUNTER TRIGGERS (FOLLOWS, REACTIONS, COMMENTS, PLAYS)
-- Keeps denormalized social counters accurate under RLS without granting
-- broad UPDATE permissions on other users' profiles or experiences.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_follow_counts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.profiles SET following_count = following_count + 1 WHERE id = NEW.follower_id;
    UPDATE public.profiles SET followers_count = followers_count + 1 WHERE id = NEW.following_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.profiles SET following_count = GREATEST(0, following_count - 1) WHERE id = OLD.follower_id;
    UPDATE public.profiles SET followers_count = GREATEST(0, followers_count - 1) WHERE id = OLD.following_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_follow_counts ON public.follows;
CREATE TRIGGER trg_sync_follow_counts
  AFTER INSERT OR DELETE ON public.follows
  FOR EACH ROW EXECUTE FUNCTION public.sync_follow_counts();

CREATE OR REPLACE FUNCTION public.sync_reaction_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_exp UUID := COALESCE(NEW.experience_id, OLD.experience_id);
BEGIN
  UPDATE public.published_experiences pe
  SET likes_count = (
    SELECT COUNT(*)::INT FROM public.experience_reactions er WHERE er.experience_id = target_exp
  )
  WHERE pe.id = target_exp;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_reaction_count ON public.experience_reactions;
CREATE TRIGGER trg_sync_reaction_count
  AFTER INSERT OR DELETE ON public.experience_reactions
  FOR EACH ROW EXECUTE FUNCTION public.sync_reaction_count();

CREATE OR REPLACE FUNCTION public.sync_comment_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_exp UUID := COALESCE(NEW.experience_id, OLD.experience_id);
BEGIN
  UPDATE public.published_experiences pe
  SET comments_count = (
    SELECT COUNT(*)::INT FROM public.experience_comments ec WHERE ec.experience_id = target_exp
  )
  WHERE pe.id = target_exp;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_comment_count ON public.experience_comments;
CREATE TRIGGER trg_sync_comment_count
  AFTER INSERT OR DELETE ON public.experience_comments
  FOR EACH ROW EXECUTE FUNCTION public.sync_comment_count();

CREATE OR REPLACE FUNCTION public.sync_play_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.published_experiences pe
  SET plays_count = plays_count + 1
  WHERE pe.id = NEW.experience_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_play_count ON public.game_play_sessions;
CREATE TRIGGER trg_sync_play_count
  AFTER INSERT ON public.game_play_sessions
  FOR EACH ROW EXECUTE FUNCTION public.sync_play_count();
