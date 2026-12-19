import { z } from "zod";

export const DateIsoSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date");

export const EpistemicClassSchema = z.enum(["verified_fact", "interpretation", "hypothesis"]);
export const EvidenceStrengthSchema = z.enum(["high", "medium", "low", "insufficient_data"]);

export const ActivityCategorySchema = z.enum([
  "work",
  "learning",
  "business",
  "personal_projects",
  "fitness",
  "relationships",
  "entertainment",
  "other",
]);

export const SourceKindSchema = z.enum([
  "journal",
  "calendar",
  "csv",
  "project_log",
  "personal_note",
  "activity_record",
  "achievement_record",
  "other",
]);

export const GoalCategorySchema = z.enum([
  "entrepreneurship",
  "fitness",
  "education",
  "creativity",
  "personal_development",
  "financial_discipline",
]);

export const GoalStatusSchema = z.enum(["active", "completed", "paused", "abandoned"]);
export const PlannerBucketSchema = z.enum(["START", "STOP", "CONTINUE", "IMPROVE"]);
export const GameThemeIdSchema = z.enum(["retro_city", "emerald_valley", "midnight_lab", "sunset_harbor"]);
export const IllustrationStyleSchema = z.enum(["pixel_16bit", "retro_storybook", "arcade_poster"]);
export const ReactionKindSchema = z.enum(["like", "celebrate", "inspired", "cheer"]);

export const CharacterIdentitySchema = z.object({
  hairColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  skinTone: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  outfitPrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  outfitAccent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  hasGlasses: z.boolean(),
  accessory: z.enum(["none", "headband", "cap", "headphones", "scarf"]),
  referenceVersion: z.number().int().min(1),
  derivedFromAvatarHash: z.string().optional(),
});

// ============================================================================
// AUTH & PROFILE SCHEMAS
// ============================================================================
export const RegisterInputSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, "Username may only contain letters, numbers, and underscores"),
  displayName: z.string().trim().min(1).max(80),
});

export const LoginInputSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});

export const ProfileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  bio: z.string().max(400).optional(),
  profileVisibility: z.enum(["public", "followers_only", "private"]).optional(),
  leaderboardOptIn: z.boolean().optional(),
  showProgressStats: z.boolean().optional(),
  showBadges: z.boolean().optional(),
  characterIdentity: CharacterIdentitySchema.optional(),
});

// ============================================================================
// PERIOD, UPLOAD & INGESTION SCHEMAS
// ============================================================================
export const CreatePeriodInputSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    selectedStartDate: DateIsoSchema,
    selectedEndDate: DateIsoSchema,
    optionalGoalInput: z.string().trim().max(300).optional().nullable(),
  })
  .refine((data) => data.selectedEndDate >= data.selectedStartDate, {
    message: "End date must be on or after start date",
    path: ["selectedEndDate"],
  });

export const InlineJournalUploadSchema = z.object({
  periodId: z.string().uuid(),
  filename: z.string().trim().min(1).max(200).default("journal-entry.md"),
  sourceKind: SourceKindSchema.default("journal"),
  content: z.string().min(1, "Uploaded content cannot be empty").max(500_000),
});

// ============================================================================
// AI PERSONAL HISTORY ANALYSIS OUTPUT SCHEMA
// ============================================================================
export const AILifeEventCandidateSchema = z.object({
  eventKind: z.enum([
    "important_event",
    "milestone",
    "turning_point",
    "achievement",
    "challenge",
    "major_decision",
    "priority_change",
    "project",
  ]),
  projectLifecycle: z.enum(["active", "completed", "abandoned", "repeatedly_postponed"]).nullable(),
  title: z.string().min(1).max(140),
  summary: z.string().min(1).max(600),
  startDate: DateIsoSchema,
  endDate: DateIsoSchema.nullable(),
  epistemicClass: EpistemicClassSchema,
  evidenceStrength: z.enum(["high", "medium", "low"]),
  missingInfoNote: z.string().max(300).nullable(),
  significanceScore: z.number().int().min(0).max(100),
  supportingRecordIds: z.array(z.string()).min(1),
});

export const AIInsightCandidateSchema = z.object({
  domain: z.enum([
    "overview_slot",
    "personal_history",
    "productivity_time",
    "emotional_behavioral",
    "achievements_challenges",
    "relationships",
  ]),
  slotKey: z.string().min(1).max(80),
  headline: z.string().min(1).max(180),
  explanation: z.string().min(1).max(900),
  relevantStartDate: DateIsoSchema.nullable(),
  relevantEndDate: DateIsoSchema.nullable(),
  epistemicClass: EpistemicClassSchema,
  evidenceStrength: EvidenceStrengthSchema,
  missingInformation: z.string().max(400).nullable(),
  supportingRecordIds: z.array(z.string()),
});

export const AIMentionedEntityCandidateSchema = z.object({
  entityType: z.enum(["person", "project", "skill", "unpursued_goal"]),
  name: z.string().min(1).max(100),
  mentionCount: z.number().int().min(1),
  lifecycleState: z.enum(["completed", "abandoned", "never_pursued", "ongoing"]).nullable(),
  qualitativeRoleSummary: z.string().min(1).max(500),
  epistemicClass: EpistemicClassSchema,
  supportingRecordIds: z.array(z.string()).min(1),
});

export const AIAnalysisStructuredOutputSchema = z.object({
  coverageAcknowledgment: z.string().min(1).max(500),
  events: z.array(AILifeEventCandidateSchema),
  insights: z.array(AIInsightCandidateSchema),
  entities: z.array(AIMentionedEntityCandidateSchema),
});

// ============================================================================
// ASK YOUR LIFE CHATBOT SCHEMAS
// ============================================================================
export const AskQuestionInputSchema = z.object({
  periodId: z.string().uuid(),
  threadId: z.string().uuid().optional().nullable(),
  question: z.string().trim().min(2).max(1000),
});

export const AskYourLifeStructuredOutputSchema = z.object({
  answerMarkdown: z.string().min(1).max(4000),
  verifiedFacts: z.array(z.string().max(400)),
  interpretations: z.array(z.string().max(400)),
  hypotheses: z.array(z.string().max(400)),
  missingDataNote: z.string().max(500).nullable(),
  missingDataAcknowledged: z.boolean(),
  citedRecordIds: z.array(z.string()),
  citedInsightIds: z.array(z.string()),
});

// ============================================================================
// NEXT YEAR PLANNER & GOALS SCHEMAS
// ============================================================================
export const PlannerRecommendationCandidateSchema = z.object({
  actionBucket: PlannerBucketSchema,
  title: z.string().min(1).max(140),
  explanation: z.string().min(1).max(700),
  historicalEvidenceSummary: z.string().min(1).max(600),
  whyItMatters: z.string().min(1).max(500),
  suggestedAction: z.string().min(1).max(500),
  suggestedTimeframe: z.string().max(120).nullable(),
  epistemicClass: EpistemicClassSchema,
  supportingInsightIds: z.array(z.string()),
  supportingRecordIds: z.array(z.string()),
});

export const PlannerStructuredOutputSchema = z.object({
  recommendations: z.array(PlannerRecommendationCandidateSchema).min(1).max(16),
});

export const CreateGoalInputSchema = z.object({
  sourceRecommendationId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1).max(160),
  description: z.string().max(800).default(""),
  goalCategory: GoalCategorySchema,
  targetDate: DateIsoSchema.optional().nullable(),
  isPublic: z.boolean().default(false),
});

export const UpdateGoalInputSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().max(800).optional(),
  goalCategory: GoalCategorySchema.optional(),
  status: GoalStatusSchema.optional(),
  progressPct: z.number().int().min(0).max(100).optional(),
  targetDate: DateIsoSchema.optional().nullable(),
  isPublic: z.boolean().optional(),
  checkinNote: z.string().max(400).optional(),
});

// ============================================================================
// GAME BLUEPRINT SCHEMA (VALIDATES PHASER 4 BLUEPRINTS - ZERO CODE EXECUTION)
// ============================================================================
export const BlueprintNpcSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  roleLabel: z.string().min(1).max(80),
  dialogue: z.string().min(1).max(260),
  xPct: z.number().min(8).max(88),
});

export const BlueprintObstacleSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(["burnout_spikes", "deadline_block", "doubt_cloud", "distraction_pit"]),
  label: z.string().min(1).max(80),
  overcomeTip: z.string().min(1).max(200),
  isHypothetical: z.boolean(),
  xPct: z.number().min(12).max(86),
});

export const BlueprintCollectibleSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(["milestone_star", "skill_gem", "memory_scroll", "badge_token"]),
  label: z.string().min(1).max(90),
  storyNote: z.string().min(1).max(240),
  isHypothetical: z.boolean(),
  xPct: z.number().min(10).max(90),
  yOffset: z.number().min(0).max(180),
});

export const BlueprintStageSchema = z.object({
  id: z.string().min(1).max(64),
  stageNumber: z.number().int().min(1).max(6),
  title: z.string().min(1).max(100),
  narrativeSummary: z.string().min(1).max(400),
  dateLabel: z.string().min(1).max(80),
  isHypothetical: z.boolean(),
  platformPreset: z.enum(["flat_sprint", "stepping_stones", "summit_climb", "bridge_crossing"]),
  npcs: z.array(BlueprintNpcSchema).max(4),
  obstacles: z.array(BlueprintObstacleSchema).max(5),
  collectibles: z.array(BlueprintCollectibleSchema).min(1).max(6),
  checkpointTitle: z.string().min(1).max(100),
  checkpointReflection: z.string().min(1).max(300),
});

export const BlueprintLevelSchema = z.object({
  id: z.string().min(1).max(64),
  levelNumber: z.number().int().min(1).max(8),
  archetype: z.enum(["beginning", "people", "obstacles", "achievements", "turning_point", "goal_horizon"]),
  title: z.string().min(1).max(100),
  subtitle: z.string().min(1).max(180),
  stages: z.array(BlueprintStageSchema).min(1).max(4),
});

export const GameBlueprintSchema = z.object({
  schemaVersion: z.literal(1),
  gameMode: z.enum(["life_game", "goal_quest"]),
  title: z.string().min(1).max(140),
  subtitle: z.string().min(1).max(240),
  dateRangeLabel: z.string().min(1).max(80),
  themeId: GameThemeIdSchema,
  goalStatement: z.string().max(300).optional(),
  character: CharacterIdentitySchema,
  controlsHint: z.string().min(1).max(240),
  levels: z.array(BlueprintLevelSchema).min(1).max(8),
});

export const GenerateGameInputSchema = z.object({
  periodId: z.string().uuid(),
  gameMode: z.enum(["life_game", "goal_quest"]).default("life_game"),
  customTitle: z.string().trim().min(1).max(140).optional(),
  themeId: GameThemeIdSchema.default("retro_city"),
  desiredLevelCount: z.number().int().min(1).max(6).default(4),
  stagesPerLevel: z.number().int().min(1).max(3).default(1),
  goalOverride: z.string().trim().max(300).optional(),
});

// ============================================================================
// ILLUSTRATED POST, PUBLISHING & SOCIAL SCHEMAS
// ============================================================================
export const GenerateIllustratedPostInputSchema = z.object({
  periodId: z.string().uuid(),
  eventId: z.string().uuid().optional().nullable(),
  headline: z.string().trim().min(1).max(120),
  caption: z.string().trim().min(1).max(800),
  dateLabel: z.string().trim().min(1).max(80),
  stylePreset: IllustrationStyleSchema.default("pixel_16bit"),
  attachedBadgeIds: z.array(z.string().uuid()).max(6).default([]),
});

export const UpdateIllustratedPostInputSchema = z.object({
  headline: z.string().trim().min(1).max(120).optional(),
  caption: z.string().trim().min(1).max(800).optional(),
  dateLabel: z.string().trim().min(1).max(80).optional(),
  stylePreset: IllustrationStyleSchema.optional(),
  attachedBadgeIds: z.array(z.string().uuid()).max(6).optional(),
});

export const PublishExperienceInputSchema = z.object({
  visibility: z.enum(["public", "followers_only"]),
  explicitConsentConfirmed: z.literal(true, {
    error: "Explicit publishing consent is required before sharing publicly.",
  }),
});

export const ReactionInputSchema = z.object({
  reactionKind: ReactionKindSchema,
});

export const CommentInputSchema = z.object({
  body: z.string().trim().min(1).max(1000),
  parentCommentId: z.string().uuid().optional().nullable(),
});
