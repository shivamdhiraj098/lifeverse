-- ============================================================================
-- LIFEVERSE SEED DATA: DETERMINISTIC BADGE CATALOG (6 CATEGORIES)
-- ============================================================================

INSERT INTO public.badge_definitions (slug, title, description, badge_category, sprite_key, rule_spec_json, points_weight)
VALUES
  -- Goal-specific badges
  ('first-business-launched', 'First Business Launched', 'Completed a verified entrepreneurship milestone or business launch goal.', 'goal_specific', 'badge_business_star', '{"type":"goal_or_milestone","category":"entrepreneurship","minCompleted":1}', 30),
  ('first-marathon-completed', 'First Marathon Completed', 'Completed a verified endurance or fitness milestone.', 'goal_specific', 'badge_fitness_boot', '{"type":"goal_or_milestone","category":"fitness","keyword":"marathon","minCompleted":1}', 30),
  ('first-book-completed', 'First Book Completed', 'Completed a verified reading or authorship learning goal.', 'goal_specific', 'badge_book_tome', '{"type":"goal_or_milestone","category":"education","keyword":"book","minCompleted":1}', 25),
  ('first-project-delivered', 'First Project Delivered', 'Delivered a completed project verified in history records or goals.', 'goal_specific', 'badge_project_flag', '{"type":"completed_project","minCount":1}', 25),

  -- Stage-specific badges
  ('completed-level-1', 'Completed Level 1', 'Cleared Level 1 of a playable Life Game journey.', 'stage_specific', 'badge_stage_l1', '{"type":"game_stage","level":1}', 10),
  ('completed-level-5', 'Completed Level 5', 'Cleared Level 5 of an extended Life Game journey.', 'stage_specific', 'badge_stage_l5', '{"type":"game_stage","level":5}', 25),
  ('completed-all-stages', 'Completed All Stages', 'Finished every stage of a playable Life Game from start to turning point.', 'stage_specific', 'badge_stage_crown', '{"type":"game_complete","completedAll":true}', 35),

  -- Consistency badges
  ('streak-7-days', '7-Day Streak', 'Recorded verified consistent progress across 7 distinct days.', 'consistency', 'badge_flame_7', '{"type":"active_day_streak","days":7}', 15),
  ('streak-30-days', '30-Day Streak', 'Sustained verified activity across 30 days.', 'consistency', 'badge_flame_30', '{"type":"active_day_streak","days":30}', 35),
  ('streak-100-days', '100-Day Streak', 'Sustained verified activity across 100 days.', 'consistency', 'badge_flame_100', '{"type":"active_day_streak","days":100}', 60),

  -- Subject-specific badges
  ('coding-explorer', 'Coding Explorer', 'Logged verified learning or project milestones in software & programming.', 'subject_specific', 'badge_code_chip', '{"type":"category_records","categories":["learning","personal_projects"],"minRecords":3}', 20),
  ('fitness-enthusiast', 'Fitness Enthusiast', 'Logged sustained verified fitness training sessions.', 'subject_specific', 'badge_heart_shield', '{"type":"category_records","categories":["fitness"],"minRecords":4}', 20),
  ('creative-builder', 'Creative Builder', 'Published an interactive Life Game and an Illustrated Story Post.', 'subject_specific', 'badge_pixel_brush', '{"type":"published_formats","minDistinctFormats":2}', 25),
  ('financial-discipline', 'Financial Discipline', 'Maintained active progress on a financial discipline goal.', 'subject_specific', 'badge_coin_vault', '{"type":"goal_progress","category":"financial_discipline","minProgressPct":50}', 25),

  -- Community badges
  ('helped-five-friends', 'Helped Five Friends', 'Encouraged or commented constructively on 5 community experiences.', 'community', 'badge_guild_hands', '{"type":"community_interactions","minDistinctTargets":5}', 25),
  ('community-supporter', 'Supported a Community Journey', 'Followed peers and cheered on a published milestone.', 'community', 'badge_beacon', '{"type":"community_interactions","minDistinctTargets":1}', 15),

  -- Personal improvement badges
  ('baseline-breakthrough', 'Baseline Breakthrough', 'Achieved measurable progress improvement above your initial period baseline.', 'personal_improvement', 'badge_level_up', '{"type":"baseline_improvement","minDeltaPct":20}', 40)
ON CONFLICT (slug) DO NOTHING;
