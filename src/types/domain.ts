export type EpistemicClass = "verified_fact" | "interpretation" | "hypothesis";
export type EvidenceStrength = "high" | "medium" | "low" | "insufficient_data";
export type GenerationSource = "gemini_live" | "local_deterministic_demo";

export type ActivityCategory =
  | "work"
  | "learning"
  | "business"
  | "personal_projects"
  | "fitness"
  | "relationships"
  | "entertainment"
  | "other";

export type DurationSource = "recorded" | "estimated" | "unavailable";

export type SourceKind =
  | "journal"
  | "calendar"
  | "csv"
  | "project_log"
  | "personal_note"
  | "activity_record"
  | "achievement_record"
  | "other";

export type ProfileVisibility = "public" | "followers_only" | "private";
export type ExperienceVisibility = "private_draft" | "public" | "followers_only" | "revoked";
export type ExperienceType = "life_game" | "goal_quest" | "illustrated_post";

export type GoalCategory =
  | "entrepreneurship"
  | "fitness"
  | "education"
  | "creativity"
  | "personal_development"
  | "financial_discipline";

export type GoalStatus = "active" | "completed" | "paused" | "abandoned";
export type PlannerBucket = "START" | "STOP" | "CONTINUE" | "IMPROVE";

export type GameThemeId = "retro_city" | "emerald_valley" | "midnight_lab" | "sunset_harbor";
export type IllustrationStylePreset = "pixel_16bit" | "retro_storybook" | "arcade_poster";

export type BadgeCategory =
  | "goal_specific"
  | "stage_specific"
  | "consistency"
  | "subject_specific"
  | "community"
  | "personal_improvement";

export type LeaderboardBoardType = "personal_improvement" | "goal_category" | "consistency";
export type LeaderboardWindowKey = "30d" | "90d" | "year";

export type FeedKind =
  | "published_life_game"
  | "published_goal_quest"
  | "published_illustrated_post"
  | "new_milestone"
  | "unlocked_badge"
  | "completed_goal"
  | "progress_update";

export type ReactionKind = "like" | "celebrate" | "inspired" | "cheer";

export interface CharacterIdentity {
  hairColor: string;
  skinTone: string;
  outfitPrimary: string;
  outfitAccent: string;
  hasGlasses: boolean;
  accessory: "none" | "headband" | "cap" | "headphones" | "scarf";
  referenceVersion: number;
  derivedFromAvatarHash?: string;
}

export interface ProfileRecord {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_storage_path: string | null;
  character_identity_json: CharacterIdentity;
  profile_visibility: ProfileVisibility;
  leaderboard_opt_in: boolean;
  show_progress_stats: boolean;
  show_badges: boolean;
  followers_count: number;
  following_count: number;
  created_at: string;
  updated_at: string;
}

export interface MonthCoverageSummary {
  monthKey: string; // YYYY-MM
  selectedDaysInMonth: number;
  coveredDaysInMonth: number;
  recordCount: number;
  hasData: boolean;
}

export interface AnalysisPeriodRecord {
  id: string;
  user_id: string;
  title: string;
  selected_start_date: string;
  selected_end_date: string;
  covered_start_date: string | null;
  covered_end_date: string | null;
  selected_days_count: number;
  covered_days_count: number;
  coverage_ratio: number;
  coverage_months_json: MonthCoverageSummary[];
  optional_goal_input: string | null;
  analysis_status: "draft" | "processing" | "completed" | "failed";
  generation_source: GenerationSource;
  last_analyzed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SourceDocumentRecord {
  id: string;
  user_id: string;
  period_id: string;
  storage_path: string | null;
  original_filename: string;
  mime_type: string;
  byte_size: number;
  source_kind: SourceKind;
  content_sha256: string;
  extraction_status: "pending" | "extracted" | "failed";
  extracted_records_count: number;
  earliest_record_date: string | null;
  latest_record_date: string | null;
  created_at: string;
}

export interface ExtractedRecord {
  id: string;
  user_id: string;
  period_id: string;
  source_document_id: string;
  record_hash: string;
  occurred_on: string | null;
  ended_on: string | null;
  date_precision: "timestamp" | "day" | "month" | "range" | "undated";
  in_selected_range: boolean;
  category: ActivityCategory;
  duration_minutes: number | null;
  duration_source: DurationSource;
  raw_excerpt: string;
  normalized_text: string;
  mentioned_people: string[];
  mentioned_projects: string[];
  sentiment_score: number | null;
  embedding: number[] | null;
  created_at: string;
}

export interface ProcessingJobRecord {
  id: string;
  user_id: string;
  period_id: string | null;
  job_type:
    | "ingest_and_analyze"
    | "generate_planner"
    | "generate_life_game"
    | "generate_goal_quest"
    | "generate_illustrated_post";
  status: "queued" | "extracting" | "indexing" | "analyzing" | "validating" | "completed" | "failed";
  progress_pct: number;
  step_message: string;
  idempotency_key: string;
  attempt_count: number;
  result_entity_id: string | null;
  error_code: string | null;
  error_detail: string | null;
  payload_json?: Record<string, unknown>;
  max_attempts?: number;
  next_run_at?: string;
  locked_at?: string | null;
  locked_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type LifeEventKind =
  | "important_event"
  | "milestone"
  | "turning_point"
  | "achievement"
  | "challenge"
  | "major_decision"
  | "priority_change"
  | "project";

export interface LifeEventRecord {
  id: string;
  user_id: string;
  period_id: string;
  event_kind: LifeEventKind;
  project_lifecycle: "active" | "completed" | "abandoned" | "repeatedly_postponed" | null;
  title: string;
  summary: string;
  start_date: string;
  end_date: string | null;
  month_key: string;
  epistemic_class: EpistemicClass;
  evidence_strength: "high" | "medium" | "low";
  missing_info_note: string | null;
  significance_score: number;
  generation_source: GenerationSource;
  created_at: string;
}

export type InsightDomain =
  | "overview_slot"
  | "personal_history"
  | "productivity_time"
  | "emotional_behavioral"
  | "achievements_challenges"
  | "relationships";

export type OverviewSlotKey =
  | "hardest_month"
  | "happiest_period"
  | "most_productive_period"
  | "least_productive_period"
  | "biggest_achievement"
  | "biggest_challenge"
  | "significant_turning_point"
  | "most_time_consuming_activity"
  | "important_projects"
  | "important_people"
  | "repeated_ambitions"
  | "abandoned_projects"
  | "areas_of_improvement"
  | "behavioral_patterns"
  | "skills_learned";

export interface AIInsightRecord {
  id: string;
  user_id: string;
  period_id: string;
  domain: InsightDomain;
  slot_key: string;
  headline: string;
  explanation: string;
  relevant_start_date: string | null;
  relevant_end_date: string | null;
  epistemic_class: EpistemicClass;
  evidence_strength: EvidenceStrength;
  missing_information: string | null;
  structured_data: Record<string, unknown>;
  generation_source: GenerationSource;
  created_at: string;
}

export interface InsightEvidenceLinkRecord {
  id: string;
  user_id: string;
  period_id: string;
  insight_id: string | null;
  life_event_id: string | null;
  extracted_record_id: string;
  source_document_id: string;
  evidence_quote: string;
  rationale: string | null;
  created_at: string;
}

export interface TimeInvestmentRecord {
  id: string;
  user_id: string;
  period_id: string;
  month_key: string | null;
  category: ActivityCategory;
  recorded_minutes: number;
  estimated_minutes: number;
  recorded_share_pct: number | null;
  availability_status: "verified_recorded" | "partially_estimated" | "insufficient_data";
  supporting_record_ids: string[];
  created_at: string;
}

export interface MentionedEntityRecord {
  id: string;
  user_id: string;
  period_id: string;
  entity_type: "person" | "project" | "skill" | "unpursued_goal";
  name: string;
  mention_count: number;
  lifecycle_state: "completed" | "abandoned" | "never_pursued" | "ongoing" | null;
  qualitative_role_summary: string;
  epistemic_class: EpistemicClass;
  supporting_record_ids: string[];
  created_at: string;
}

export interface ChatThreadRecord {
  id: string;
  user_id: string;
  period_id: string | null;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatCitation {
  recordId?: string;
  insightId?: string;
  sourceFilename?: string;
  occurredOn: string | null;
  epistemicClass: EpistemicClass;
  excerpt: string;
}

export interface ChatEpistemicBreakdown {
  verifiedFacts: string[];
  interpretations: string[];
  hypotheses: string[];
  missingDataNote: string | null;
}

export interface ChatMessageRecord {
  id: string;
  thread_id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  epistemic_breakdown: ChatEpistemicBreakdown;
  citations: ChatCitation[];
  missing_data_acknowledged: boolean;
  generation_source: GenerationSource | "user_input";
  created_at: string;
}

export interface PlannerRecommendationRecord {
  id: string;
  user_id: string;
  period_id: string;
  action_bucket: PlannerBucket;
  title: string;
  explanation: string;
  historical_evidence_summary: string;
  why_it_matters: string;
  suggested_action: string;
  suggested_timeframe: string | null;
  epistemic_class: EpistemicClass;
  supporting_insight_ids: string[];
  supporting_record_ids: string[];
  is_saved: boolean;
  generation_source: GenerationSource;
  created_at: string;
}

export interface UserGoalRecord {
  id: string;
  user_id: string;
  source_recommendation_id: string | null;
  title: string;
  description: string;
  goal_category: GoalCategory;
  status: GoalStatus;
  progress_pct: number;
  target_date: string | null;
  completed_at: string | null;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

export interface GoalCheckinRecord {
  id: string;
  goal_id: string;
  user_id: string;
  progress_pct_before: number;
  progress_pct_after: number;
  note: string;
  evidence_record_id: string | null;
  created_at: string;
}

export interface PublishedExperienceRecord {
  id: string;
  public_slug: string;
  user_id: string;
  period_id: string | null;
  experience_type: ExperienceType;
  title: string;
  short_description: string;
  date_range_label: string;
  visibility: ExperienceVisibility;
  published_consent_at: string | null;
  revoked_at: string | null;
  cover_media_key: string | null;
  story_9x16_media_key: string | null;
  og_1200x630_media_key: string | null;
  generation_source: GenerationSource;
  likes_count: number;
  comments_count: number;
  plays_count: number;
  created_at: string;
  published_at: string | null;
  updated_at: string;
}

export interface BlueprintNpc {
  id: string;
  name: string;
  roleLabel: string;
  dialogue: string;
  xPct: number;
}

export interface BlueprintObstacle {
  id: string;
  kind: "burnout_spikes" | "deadline_block" | "doubt_cloud" | "distraction_pit";
  label: string;
  overcomeTip: string;
  isHypothetical: boolean;
  xPct: number;
}

export interface BlueprintCollectible {
  id: string;
  kind: "milestone_star" | "skill_gem" | "memory_scroll" | "badge_token";
  label: string;
  storyNote: string;
  isHypothetical: boolean;
  xPct: number;
  yOffset: number;
}

export interface BlueprintStage {
  id: string;
  stageNumber: number;
  title: string;
  narrativeSummary: string;
  dateLabel: string;
  isHypothetical: boolean;
  platformPreset: "flat_sprint" | "stepping_stones" | "summit_climb" | "bridge_crossing";
  npcs: BlueprintNpc[];
  obstacles: BlueprintObstacle[];
  collectibles: BlueprintCollectible[];
  checkpointTitle: string;
  checkpointReflection: string;
}

export interface BlueprintLevel {
  id: string;
  levelNumber: number;
  archetype: "beginning" | "people" | "obstacles" | "achievements" | "turning_point" | "goal_horizon";
  title: string;
  subtitle: string;
  stages: BlueprintStage[];
}

export interface GameBlueprintPayload {
  schemaVersion: 1;
  gameMode: "life_game" | "goal_quest";
  title: string;
  subtitle: string;
  dateRangeLabel: string;
  themeId: GameThemeId;
  goalStatement?: string;
  character: CharacterIdentity;
  controlsHint: string;
  levels: BlueprintLevel[];
}

export interface GameBlueprintRecord {
  id: string;
  experience_id: string;
  user_id: string;
  game_mode: "life_game" | "goal_quest";
  goal_statement: string | null;
  theme_id: GameThemeId;
  schema_version: number;
  blueprint_json: GameBlueprintPayload;
  created_at: string;
  updated_at: string;
}

export interface BlueprintEvidenceLinkRecord {
  id: string;
  blueprint_id: string;
  user_id: string;
  blueprint_node_id: string;
  life_event_id: string | null;
  extracted_record_id: string | null;
  created_at: string;
}

export interface GamePlaySessionRecord {
  id: string;
  experience_id: string;
  player_user_id: string | null;
  highest_level_reached: number;
  stages_cleared: number;
  completed_game: boolean;
  started_at: string;
  completed_at: string | null;
}

export interface IllustratedPostRecord {
  id: string;
  experience_id: string;
  user_id: string;
  headline: string;
  caption: string;
  date_label: string;
  illustration_media_key: string;
  style_preset: IllustrationStylePreset;
  character_seed_version: number;
  attached_badge_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface FollowRecord {
  follower_id: string;
  following_id: string;
  created_at: string;
}

export interface BadgeDefinitionRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  badge_category: BadgeCategory;
  sprite_key: string;
  rule_spec_json: Record<string, unknown>;
  points_weight: number;
  created_at: string;
}

export interface UserBadgeRecord {
  id: string;
  user_id: string;
  badge_id: string;
  is_public: boolean;
  public_award_summary: string;
  awarded_at: string;
}

export interface UserBadgeEvidenceRecord {
  id: string;
  user_badge_id: string;
  user_id: string;
  rule_evaluation_trace_json: Record<string, unknown>;
  supporting_entity_ids: string[];
  created_at: string;
}

export interface FeedItemRecord {
  id: string;
  actor_user_id: string;
  feed_kind: FeedKind;
  experience_id: string | null;
  user_badge_id: string | null;
  goal_id: string | null;
  summary_json: {
    headline: string;
    subtext: string;
    experienceSlug?: string;
    experienceType?: ExperienceType;
    badgeSlug?: string;
  };
  visibility: "public" | "followers_only";
  created_at: string;
}

export interface ExperienceReactionRecord {
  id: string;
  experience_id: string;
  user_id: string;
  reaction_kind: ReactionKind;
  created_at: string;
}

export interface ExperienceCommentRecord {
  id: string;
  experience_id: string;
  author_user_id: string;
  parent_comment_id: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface LeaderboardFormulaExplanation {
  formulaName: string;
  description: string;
  inputs: Record<string, number | string>;
  antiGamingNote: string;
}

export interface LeaderboardSnapshotRecord {
  id: string;
  user_id: string;
  board_type: LeaderboardBoardType;
  goal_category: GoalCategory | null;
  window_key: LeaderboardWindowKey;
  normalized_score: number;
  formula_explanation_json: LeaderboardFormulaExplanation;
  computed_at: string;
}

export interface NotificationRecord {
  id: string;
  recipient_user_id: string;
  actor_user_id: string | null;
  kind:
    | "new_follower"
    | "experience_reaction"
    | "experience_comment"
    | "badge_unlocked"
    | "job_completed"
    | "goal_milestone";
  target_url: string;
  payload_json: Record<string, unknown>;
  is_read: boolean;
  created_at: string;
}

// ============================================================================
// STRICT PUBLIC DTOs (Guaranteed free of raw uploads, evidence, or private data)
// ============================================================================
export interface PublicProfileDTO {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  character: CharacterIdentity;
  avatarUrl: string | null;
  profileVisibility: ProfileVisibility;
  followersCount: number;
  followingCount: number;
  isFollowedByViewer: boolean;
  publicProgressStats: {
    publishedGamesCount: number;
    publishedPostsCount: number;
    completedPublicGoalsCount: number;
    unlockedPublicBadgesCount: number;
  } | null;
  leaderboardOptIn: boolean;
}

export interface PublicExperienceDTO {
  id: string;
  publicSlug: string;
  experienceType: ExperienceType;
  title: string;
  shortDescription: string;
  dateRangeLabel: string;
  visibility: "public" | "followers_only";
  generationSource: GenerationSource;
  publishedAt: string | null;
  likesCount: number;
  commentsCount: number;
  playsCount: number;
  coverMediaUrl: string;
  story9x16MediaUrl: string;
  ogMediaUrl: string;
  creator: {
    id: string;
    username: string;
    displayName: string;
    character: CharacterIdentity;
  };
  gameBlueprint?: GameBlueprintPayload;
  illustratedPost?: {
    headline: string;
    caption: string;
    dateLabel: string;
    illustrationUrl: string;
    stylePreset: IllustrationStylePreset;
    badges: Array<{ slug: string; title: string; spriteKey: string }>;
  };
}
