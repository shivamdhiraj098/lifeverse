import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getEnvConfig } from "@/config/env";
import {
  hashPasswordScrypt,
  signDemoSessionToken,
  verifyPasswordScrypt,
} from "@/lib/crypto-session";
import {
  AuthenticationError,
  AuthorizationError,
  ConflictError,
  NotFoundError,
} from "@/lib/errors";
import { enumerateDaysInclusive } from "@/modules/extraction/date-coverage";
import {
  assertViewerCanAccessExperience,
  canViewerAccessProfile,
} from "@/modules/privacy/sanitizers";
import {
  renderIllustratedPostSvg,
  renderInstagramStory9x16Svg,
  renderOpenGraph1200x630Svg,
} from "@/providers/image/image-providers";
import {
  DEFAULT_CHARACTER_IDENTITY,
  SEEDED_BADGE_DEFINITIONS,
} from "@/providers/data/seed-data";
import type {
  AuthenticatedActor,
  DataProvider,
  PrivateBucketId,
} from "@/providers/data/types";
import type {
  AIInsightRecord,
  AnalysisPeriodRecord,
  BadgeDefinitionRecord,
  BlueprintEvidenceLinkRecord,
  ChatMessageRecord,
  ChatThreadRecord,
  ExperienceCommentRecord,
  ExperienceReactionRecord,
  ExtractedRecord,
  FeedItemRecord,
  FollowRecord,
  GameBlueprintRecord,
  GamePlaySessionRecord,
  GoalCheckinRecord,
  IllustratedPostRecord,
  InsightEvidenceLinkRecord,
  LeaderboardSnapshotRecord,
  LifeEventRecord,
  MentionedEntityRecord,
  NotificationRecord,
  PlannerRecommendationRecord,
  ProcessingJobRecord,
  ProfileRecord,
  PublishedExperienceRecord,
  SourceDocumentRecord,
  TimeInvestmentRecord,
  UserBadgeEvidenceRecord,
  UserBadgeRecord,
  UserGoalRecord,
} from "@/types/domain";

interface DemoCredentialRecord {
  userId: string;
  email: string;
  passwordHash: string;
}

interface PersistedDemoState {
  version: 1;
  credentials: DemoCredentialRecord[];
  profiles: ProfileRecord[];
  analysis_periods: AnalysisPeriodRecord[];
  source_documents: SourceDocumentRecord[];
  extracted_records: ExtractedRecord[];
  processing_jobs: ProcessingJobRecord[];
  life_events: LifeEventRecord[];
  ai_insights: AIInsightRecord[];
  insight_evidence_links: InsightEvidenceLinkRecord[];
  time_investments: TimeInvestmentRecord[];
  mentioned_entities: MentionedEntityRecord[];
  chat_threads: ChatThreadRecord[];
  chat_messages: ChatMessageRecord[];
  planner_recommendations: PlannerRecommendationRecord[];
  user_goals: UserGoalRecord[];
  goal_checkins: GoalCheckinRecord[];
  published_experiences: PublishedExperienceRecord[];
  game_blueprints: GameBlueprintRecord[];
  blueprint_evidence_links: BlueprintEvidenceLinkRecord[];
  game_play_sessions: GamePlaySessionRecord[];
  illustrated_posts: IllustratedPostRecord[];
  follows: FollowRecord[];
  badge_definitions: BadgeDefinitionRecord[];
  user_badges: UserBadgeRecord[];
  user_badge_evidence: UserBadgeEvidenceRecord[];
  feed_items: FeedItemRecord[];
  experience_reactions: ExperienceReactionRecord[];
  experience_comments: ExperienceCommentRecord[];
  leaderboard_snapshots: LeaderboardSnapshotRecord[];
  notifications: NotificationRecord[];
}

const MAYA_ID = "11111111-1111-4111-8111-111111111111";
const ALEX_ID = "22222222-2222-4222-8222-222222222222";
const MAYA_PERIOD_ID = "33333333-3333-4333-8333-333333333333";
const MAYA_GAME_EXP_ID = "44444444-4444-4444-8444-444444444444";
const ALEX_POST_EXP_ID = "55555555-5555-4555-8555-555555555555";

function buildInitialSeedState(storageRoot: string): PersistedDemoState {
  const now = "2026-04-01T10:00:00.000Z";
  const demoPasswordHash = hashPasswordScrypt("DemoQuest2026!", "a1b2c3d4e5f60718293a4b5c6d7e8f90");

  const mayaChar = {
    hairColor: "#312e81",
    skinTone: "#e0a370",
    outfitPrimary: "#059669",
    outfitAccent: "#facc15",
    hasGlasses: true,
    accessory: "headphones" as const,
    referenceVersion: 1,
  };

  const alexChar = {
    hairColor: "#8c4a1c",
    skinTone: "#f3c69f",
    outfitPrimary: "#ea580c",
    outfitAccent: "#38bdf8",
    hasGlasses: false,
    accessory: "headband" as const,
    referenceVersion: 1,
  };

  const profiles: ProfileRecord[] = [
    {
      id: MAYA_ID,
      username: "maya_pixel",
      display_name: "Maya Chen (Sample Demo)",
      bio: "Indie builder turning Q1 maker logs into 16-bit side-scrollers.",
      avatar_storage_path: null,
      character_identity_json: mayaChar,
      profile_visibility: "public",
      leaderboard_opt_in: true,
      show_progress_stats: true,
      show_badges: true,
      followers_count: 1,
      following_count: 1,
      created_at: now,
      updated_at: now,
    },
    {
      id: ALEX_ID,
      username: "alex_runner",
      display_name: "Alex Rivera (Sample Demo)",
      bio: "First-time marathon finisher & weekend Python learner.",
      avatar_storage_path: null,
      character_identity_json: alexChar,
      profile_visibility: "public",
      leaderboard_opt_in: true,
      show_progress_stats: true,
      show_badges: true,
      followers_count: 1,
      following_count: 1,
      created_at: now,
      updated_at: now,
    },
  ];

  // Seed private media blobs for Maya's published game & Alex's published post
  const writeMedia = (bucket: PrivateBucketId, key: string, bytes: Buffer, mimeType: string) => {
    const filePath = path.join(/* turbopackIgnore: true */ storageRoot, bucket, key.replace(/\//g, "__"));
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, bytes);
    fs.writeFileSync(`${filePath}.meta.json`, JSON.stringify({ mimeType }));
  };

  const mayaCoverKey = `${MAYA_ID}/${MAYA_GAME_EXP_ID}/cover.svg`;
  const mayaStoryKey = `${MAYA_ID}/${MAYA_GAME_EXP_ID}/story.svg`;
  const mayaOgKey = `${MAYA_ID}/${MAYA_GAME_EXP_ID}/og.svg`;

  writeMedia(
    "experience-media",
    mayaCoverKey,
    renderIllustratedPostSvg(
      {
        headline: "Maya's Q1 2026 Maker Quest",
        caption: "From stacked March deadlines to shipping PixelHabit beta with friends.",
        dateLabel: "Jan–Mar 2026 (3 of 12 Months Covered)",
        stylePreset: "pixel_16bit",
        character: mayaChar,
        badgeTitles: ["First Project Delivered", "Coding Explorer"],
      },
      true,
    ),
    "image/svg+xml",
  );
  writeMedia(
    "experience-media",
    mayaStoryKey,
    renderInstagramStory9x16Svg({
      experienceType: "life_game",
      title: "Maya's Q1 2026 Maker Quest",
      subtitle: "Play through 3 levels of real indie project milestones & challenges.",
      creatorUsername: "maya_pixel",
      invitationText: "Play my 2026 journey",
      shareUrl: "http://localhost:3000/play/maya-q1-2026-quest",
      character: mayaChar,
      isDemoGenerated: true,
    }),
    "image/svg+xml",
  );
  writeMedia(
    "experience-media",
    mayaOgKey,
    renderOpenGraph1200x630Svg({
      experienceType: "life_game",
      title: "Maya's Q1 2026 Maker Quest",
      subtitle: "Playable 16-bit Life Game on LIFEVERSE",
      creatorUsername: "maya_pixel",
      dateRangeLabel: "Jan–Mar 2026",
      character: mayaChar,
    }),
    "image/svg+xml",
  );

  const alexIllKey = `${ALEX_ID}/${ALEX_POST_EXP_ID}/illustration.svg`;
  const alexStoryKey = `${ALEX_ID}/${ALEX_POST_EXP_ID}/story.svg`;
  const alexOgKey = `${ALEX_ID}/${ALEX_POST_EXP_ID}/og.svg`;

  const alexIllBytes = renderIllustratedPostSvg(
    {
      headline: "Crossed My First Half-Marathon Finish Line",
      caption: "12 weeks of chilly morning runs paid off at Sunrise Harbor.",
      dateLabel: "March 2026",
      stylePreset: "arcade_poster",
      character: alexChar,
      badgeTitles: ["First Marathon Completed"],
    },
    true,
  );
  writeMedia("experience-media", alexIllKey, alexIllBytes, "image/svg+xml");
  writeMedia(
    "experience-media",
    alexStoryKey,
    renderInstagramStory9x16Svg({
      experienceType: "illustrated_post",
      title: "Crossed My First Half-Marathon Finish Line",
      subtitle: "12 weeks of morning training runs illustrated on LIFEVERSE.",
      creatorUsername: "alex_runner",
      invitationText: "View my milestone story",
      shareUrl: "http://localhost:3000/post/alex-marathon-milestone",
      character: alexChar,
      isDemoGenerated: true,
    }),
    "image/svg+xml",
  );
  writeMedia(
    "experience-media",
    alexOgKey,
    renderOpenGraph1200x630Svg({
      experienceType: "illustrated_post",
      title: "Crossed My First Half-Marathon Finish Line",
      subtitle: "Illustrated Milestone Story on LIFEVERSE",
      creatorUsername: "alex_runner",
      dateRangeLabel: "March 2026",
      character: alexChar,
    }),
    "image/svg+xml",
  );

  const published_experiences: PublishedExperienceRecord[] = [
    {
      id: MAYA_GAME_EXP_ID,
      public_slug: "maya-q1-2026-quest",
      user_id: MAYA_ID,
      period_id: MAYA_PERIOD_ID,
      experience_type: "life_game",
      title: "Maya's Q1 2026 Maker Quest",
      short_description: "Play through 3 retro levels covering Project PixelHabit, March crunch obstacles, and launch day.",
      date_range_label: "Jan 1 – Mar 31, 2026",
      visibility: "public",
      published_consent_at: now,
      revoked_at: null,
      cover_media_key: mayaCoverKey,
      story_9x16_media_key: mayaStoryKey,
      og_1200x630_media_key: mayaOgKey,
      generation_source: "local_deterministic_demo",
      likes_count: 1,
      comments_count: 1,
      plays_count: 3,
      created_at: now,
      published_at: now,
      updated_at: now,
    },
    {
      id: ALEX_POST_EXP_ID,
      public_slug: "alex-marathon-milestone",
      user_id: ALEX_ID,
      period_id: null,
      experience_type: "illustrated_post",
      title: "Crossed My First Half-Marathon Finish Line",
      short_description: "12 weeks of chilly morning runs paid off at Sunrise Harbor.",
      date_range_label: "March 2026",
      visibility: "public",
      published_consent_at: now,
      revoked_at: null,
      cover_media_key: alexIllKey,
      story_9x16_media_key: alexStoryKey,
      og_1200x630_media_key: alexOgKey,
      generation_source: "local_deterministic_demo",
      likes_count: 1,
      comments_count: 0,
      plays_count: 0,
      created_at: now,
      published_at: now,
      updated_at: now,
    },
  ];

  const game_blueprints: GameBlueprintRecord[] = [
    {
      id: "66666666-6666-4666-8666-666666666666",
      experience_id: MAYA_GAME_EXP_ID,
      user_id: MAYA_ID,
      game_mode: "life_game",
      goal_statement: null,
      theme_id: "retro_city",
      schema_version: 1,
      blueprint_json: {
        schemaVersion: 1,
        gameMode: "life_game",
        title: "Maya's Q1 2026 Maker Quest",
        subtitle: "Sample Demo 16-bit Journey (Jan–Mar 2026 Evidence)",
        dateRangeLabel: "2026-01-01 → 2026-03-31",
        themeId: "retro_city",
        character: mayaChar,
        controlsHint: "Move: Arrow Keys / A-D · Jump: Space / W · Pause: P · Touch controls below on mobile",
        levels: [
          {
            id: "seed-l1",
            levelNumber: 1,
            archetype: "beginning",
            title: "Level 1: The Beginning",
            subtitle: "Kicking off Project PixelHabit",
            stages: [
              {
                id: "seed-l1-s1",
                stageNumber: 1,
                title: "Prototype Kickoff with Priya",
                narrativeSummary: "Started Project PixelHabit in January and practiced TypeScript generics.",
                dateLabel: "2026-01-08",
                isHypothetical: false,
                platformPreset: "flat_sprint",
                npcs: [
                  {
                    id: "npc-priya",
                    name: "Priya",
                    roleLabel: "Co-Builder & Supporter",
                    dialogue: "Pairing on the architecture saved us days of rework!",
                    xPct: 32,
                  },
                ],
                obstacles: [],
                collectibles: [
                  {
                    id: "col-ts",
                    kind: "skill_gem",
                    label: "TypeScript Architecture",
                    storyNote: "Logged 3 recorded hours building clean foundations.",
                    isHypothetical: false,
                    xPct: 58,
                    yOffset: 46,
                  },
                ],
                checkpointTitle: "Foundation Laid",
                checkpointReflection: "First prototype up and running!",
              },
            ],
          },
          {
            id: "seed-l2",
            levelNumber: 2,
            archetype: "obstacles",
            title: "Level 2: The Obstacles",
            subtitle: "March Deadline Crunch",
            stages: [
              {
                id: "seed-l2-s1",
                stageNumber: 1,
                title: "Navigating Stacked Deadlines",
                narrativeSummary: "Overcame a tough March deployment blocker and shelved distracting side tasks.",
                dateLabel: "2026-03-11",
                isHypothetical: false,
                platformPreset: "stepping_stones",
                npcs: [],
                obstacles: [
                  {
                    id: "obs-march",
                    kind: "burnout_spikes",
                    label: "March Deployment Crunch",
                    overcomeTip: "Focus on one active initiative at a time and leap clear!",
                    isHypothetical: false,
                    xPct: 50,
                  },
                ],
                collectibles: [
                  {
                    id: "col-focus",
                    kind: "memory_scroll",
                    label: "WIP Limit Realization",
                    storyNote: "Shelved OldBlogEngine to protect core focus.",
                    isHypothetical: false,
                    xPct: 72,
                    yOffset: 54,
                  },
                ],
                checkpointTitle: "Crunch Cleared",
                checkpointReflection: "Turned stress into a sustainable single-project rule.",
              },
            ],
          },
          {
            id: "seed-l3",
            levelNumber: 3,
            archetype: "turning_point",
            title: "Level 3: Turning Point & Launch",
            subtitle: "Shipping PixelHabit Beta",
            stages: [
              {
                id: "seed-l3-s1",
                stageNumber: 1,
                title: "PixelHabit Beta Shipped!",
                narrativeSummary: "Capped WIP to one project and celebrated shipping the beta release.",
                dateLabel: "2026-03-24",
                isHypothetical: false,
                platformPreset: "summit_climb",
                npcs: [
                  {
                    id: "npc-arjun",
                    name: "Arjun",
                    roleLabel: "Running & Launch Buddy",
                    dialogue: "Keeping your morning runs alive made launch week way smoother!",
                    xPct: 36,
                  },
                ],
                obstacles: [],
                collectibles: [
                  {
                    id: "col-launch",
                    kind: "milestone_star",
                    label: "PixelHabit Beta Live",
                    storyNote: "Verified Q1 milestone unlocked.",
                    isHypothetical: false,
                    xPct: 70,
                    yOffset: 62,
                  },
                ],
                checkpointTitle: "Q1 Chapter Complete!",
                checkpointReflection: "Focused execution beat scattered multitasking.",
              },
            ],
          },
        ],
      },
      created_at: now,
      updated_at: now,
    },
  ];

  const illustrated_posts: IllustratedPostRecord[] = [
    {
      id: "77777777-7777-4777-8777-777777777777",
      experience_id: ALEX_POST_EXP_ID,
      user_id: ALEX_ID,
      headline: "Crossed My First Half-Marathon Finish Line",
      caption: "12 weeks of chilly morning runs paid off at Sunrise Harbor.",
      date_label: "March 2026",
      illustration_media_key: alexIllKey,
      style_preset: "arcade_poster",
      character_seed_version: 1,
      attached_badge_ids: ["88888888-8888-4888-8888-888888888802"],
      created_at: now,
      updated_at: now,
    },
  ];

  const user_badges: UserBadgeRecord[] = [
    {
      id: "88888888-8888-4888-8888-888888888801",
      user_id: MAYA_ID,
      badge_id: "00000000-0000-4000-8000-000000000104",
      is_public: true,
      public_award_summary: "Delivered verified completed project PixelHabit.",
      awarded_at: now,
    },
    {
      id: "88888888-8888-4888-8888-888888888802",
      user_id: ALEX_ID,
      badge_id: "00000000-0000-4000-8000-000000000102",
      is_public: true,
      public_award_summary: "Completed verified endurance milestone.",
      awarded_at: now,
    },
  ];

  const feed_items: FeedItemRecord[] = [
    {
      id: "99999999-9999-4999-8999-999999999901",
      actor_user_id: MAYA_ID,
      feed_kind: "published_life_game",
      experience_id: MAYA_GAME_EXP_ID,
      user_badge_id: null,
      goal_id: null,
      summary_json: {
        headline: "Maya's Q1 2026 Maker Quest",
        subtext: "Published a 3-level playable 16-bit Life Game (Sample Demo)",
        experienceSlug: "maya-q1-2026-quest",
        experienceType: "life_game",
      },
      visibility: "public",
      created_at: "2026-04-01T10:05:00.000Z",
    },
    {
      id: "99999999-9999-4999-8999-999999999902",
      actor_user_id: ALEX_ID,
      feed_kind: "published_illustrated_post",
      experience_id: ALEX_POST_EXP_ID,
      user_badge_id: null,
      goal_id: null,
      summary_json: {
        headline: "Crossed My First Half-Marathon Finish Line",
        subtext: "Published an Illustrated Milestone Story (Sample Demo)",
        experienceSlug: "alex-marathon-milestone",
        experienceType: "illustrated_post",
      },
      visibility: "public",
      created_at: "2026-04-01T09:50:00.000Z",
    },
  ];

  const leaderboard_snapshots: LeaderboardSnapshotRecord[] = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
      user_id: MAYA_ID,
      board_type: "personal_improvement",
      goal_category: null,
      window_key: "year",
      normalized_score: 78.5,
      formula_explanation_json: {
        formulaName: "Normalized Personal Baseline Delta (0–100)",
        description: "Sample Demo score computed from verified goal completion progress and Q1 milestones.",
        inputs: { averageGoalProgressPct: 82, forwardCheckins: 3, verifiedAchievementsCapped: 2 },
        antiGamingNote: "Normalized against own baseline; raw file size has zero weight.",
      },
      computed_at: now,
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02",
      user_id: ALEX_ID,
      board_type: "personal_improvement",
      goal_category: null,
      window_key: "year",
      normalized_score: 74.0,
      formula_explanation_json: {
        formulaName: "Normalized Personal Baseline Delta (0–100)",
        description: "Sample Demo score computed from verified marathon training progression.",
        inputs: { averageGoalProgressPct: 88, forwardCheckins: 2, verifiedAchievementsCapped: 1 },
        antiGamingNote: "Normalized against own baseline; raw file size has zero weight.",
      },
      computed_at: now,
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa03",
      user_id: ALEX_ID,
      board_type: "goal_category",
      goal_category: "fitness",
      window_key: "year",
      normalized_score: 88.5,
      formula_explanation_json: {
        formulaName: "fitness Normalized Progress (0–100)",
        description: "75% average fitness goal completion + verified completion bonus.",
        inputs: { categoryGoalsTracked: 1, averageCategoryProgressPct: 100, completedCategoryGoals: 1 },
        antiGamingNote: "Uses average completion rate rather than goal count.",
      },
      computed_at: now,
    },
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa04",
      user_id: MAYA_ID,
      board_type: "consistency",
      goal_category: null,
      window_key: "year",
      normalized_score: 69.0,
      formula_explanation_json: {
        formulaName: "Sustained Cadence Index (0–100)",
        description: "Combines distinct active calendar days with longest consecutive streak.",
        inputs: { distinctActiveDays: 22, longestStreakDays: 10 },
        antiGamingNote: "Multiple uploads on the same date count once.",
      },
      computed_at: now,
    },
  ];

  return {
    version: 1,
    credentials: [
      { userId: MAYA_ID, email: "maya@demo.lifeverse.local", passwordHash: demoPasswordHash },
      { userId: ALEX_ID, email: "alex@demo.lifeverse.local", passwordHash: demoPasswordHash },
    ],
    profiles,
    analysis_periods: [
      {
        id: MAYA_PERIOD_ID,
        user_id: MAYA_ID,
        title: "Maya's 2026 Review (Sample Q1 Coverage)",
        selected_start_date: "2026-01-01",
        selected_end_date: "2026-12-31",
        covered_start_date: "2026-01-08",
        covered_end_date: "2026-03-24",
        selected_days_count: 365,
        covered_days_count: 5,
        coverage_ratio: 0.0137,
        coverage_months_json: [],
        optional_goal_input: null,
        analysis_status: "completed",
        generation_source: "local_deterministic_demo",
        last_analyzed_at: now,
        created_at: now,
        updated_at: now,
      },
    ],
    source_documents: [],
    extracted_records: [],
    processing_jobs: [],
    life_events: [],
    ai_insights: [],
    insight_evidence_links: [],
    time_investments: [],
    mentioned_entities: [],
    chat_threads: [],
    chat_messages: [],
    planner_recommendations: [],
    user_goals: [],
    goal_checkins: [],
    published_experiences,
    game_blueprints,
    blueprint_evidence_links: [],
    game_play_sessions: [],
    illustrated_posts,
    follows: [
      { follower_id: MAYA_ID, following_id: ALEX_ID, created_at: now },
      { follower_id: ALEX_ID, following_id: MAYA_ID, created_at: now },
    ],
    badge_definitions: [...SEEDED_BADGE_DEFINITIONS],
    user_badges,
    user_badge_evidence: [],
    feed_items,
    experience_reactions: [
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01",
        experience_id: MAYA_GAME_EXP_ID,
        user_id: ALEX_ID,
        reaction_kind: "celebrate",
        created_at: now,
      },
    ],
    experience_comments: [
      {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccc01",
        experience_id: MAYA_GAME_EXP_ID,
        author_user_id: ALEX_ID,
        parent_comment_id: null,
        body: "Level 2 felt way too relatable—awesome seeing PixelHabit ship in Level 3!",
        created_at: now,
        updated_at: now,
      },
    ],
    leaderboard_snapshots,
    notifications: [],
  };
}

export class DemoDataProvider implements DataProvider {
  public readonly mode = "local_demo" as const;
  private readonly baseDir: string;
  private readonly statePath: string;
  private readonly storageDir: string;

  constructor(customDir?: string) {
    const dirName = customDir ?? getEnvConfig().localDataDir;
    this.baseDir = path.isAbsolute(dirName)
      ? dirName
      : path.join(/* turbopackIgnore: true */ process.cwd(), dirName);
    this.statePath = path.join(/* turbopackIgnore: true */ this.baseDir, "state.json");
    this.storageDir = path.join(/* turbopackIgnore: true */ this.baseDir, "storage");
  }

  private readState(): PersistedDemoState {
    fs.mkdirSync(this.storageDir, { recursive: true });
    if (!fs.existsSync(this.statePath)) {
      const initial = buildInitialSeedState(this.storageDir);
      this.writeState(initial);
      return initial;
    }
    const raw = fs.readFileSync(this.statePath, "utf8");
    return JSON.parse(raw) as PersistedDemoState;
  }

  private writeState(state: PersistedDemoState): void {
    fs.mkdirSync(this.baseDir, { recursive: true });
    const tmpPath = `${this.statePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmpPath, this.statePath);
  }

  private isFollowerSync(state: PersistedDemoState, followerId: string | null, followingId: string): boolean {
    if (!followerId) return false;
    return state.follows.some((f) => f.follower_id === followerId && f.following_id === followingId);
  }

  public async registerAccount(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
  }): Promise<{ actor: AuthenticatedActor; profile: ProfileRecord; demoSessionToken?: string }> {
    const state = this.readState();
    const normEmail = input.email.trim().toLowerCase();
    const normUser = input.username.trim();

    if (state.credentials.some((c) => c.email.toLowerCase() === normEmail)) {
      throw new ConflictError("An account with this email already exists.");
    }
    if (state.profiles.some((p) => p.username.toLowerCase() === normUser.toLowerCase())) {
      throw new ConflictError("That username is already taken.");
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const profile: ProfileRecord = {
      id: userId,
      username: normUser,
      display_name: input.displayName.trim(),
      bio: "",
      avatar_storage_path: null,
      character_identity_json: { ...DEFAULT_CHARACTER_IDENTITY },
      profile_visibility: "public",
      // Correction #5: Explicitly opt-in by default
      leaderboard_opt_in: false,
      show_progress_stats: false,
      show_badges: true,
      followers_count: 0,
      following_count: 0,
      created_at: now,
      updated_at: now,
    };

    state.credentials.push({
      userId,
      email: normEmail,
      passwordHash: hashPasswordScrypt(input.password),
    });
    state.profiles.push(profile);
    this.writeState(state);

    return {
      actor: { userId, email: normEmail, isDemoUser: true },
      profile,
      demoSessionToken: signDemoSessionToken(userId, normEmail),
    };
  }

  public async authenticateAccount(input: {
    email: string;
    password: string;
  }): Promise<{ actor: AuthenticatedActor; profile: ProfileRecord; demoSessionToken?: string }> {
    const state = this.readState();
    const normEmail = input.email.trim().toLowerCase();
    const cred = state.credentials.find((c) => c.email.toLowerCase() === normEmail);
    if (!cred || !verifyPasswordScrypt(input.password, cred.passwordHash)) {
      throw new AuthenticationError("Invalid email or password.");
    }
    const profile = state.profiles.find((p) => p.id === cred.userId);
    if (!profile) {
      throw new NotFoundError("Account profile missing.");
    }
    return {
      actor: { userId: profile.id, email: cred.email, isDemoUser: true },
      profile,
      demoSessionToken: signDemoSessionToken(profile.id, cred.email),
    };
  }

  public async deleteAccountAndAllData(actorUserId: string): Promise<void> {
    const state = this.readState();
    state.credentials = state.credentials.filter((c) => c.userId !== actorUserId);
    state.profiles = state.profiles.filter((p) => p.id !== actorUserId);
    state.analysis_periods = state.analysis_periods.filter((r) => r.user_id !== actorUserId);
    state.source_documents = state.source_documents.filter((r) => r.user_id !== actorUserId);
    state.extracted_records = state.extracted_records.filter((r) => r.user_id !== actorUserId);
    state.processing_jobs = state.processing_jobs.filter((r) => r.user_id !== actorUserId);
    state.life_events = state.life_events.filter((r) => r.user_id !== actorUserId);
    state.ai_insights = state.ai_insights.filter((r) => r.user_id !== actorUserId);
    state.insight_evidence_links = state.insight_evidence_links.filter((r) => r.user_id !== actorUserId);
    state.time_investments = state.time_investments.filter((r) => r.user_id !== actorUserId);
    state.mentioned_entities = state.mentioned_entities.filter((r) => r.user_id !== actorUserId);
    state.chat_threads = state.chat_threads.filter((r) => r.user_id !== actorUserId);
    state.chat_messages = state.chat_messages.filter((r) => r.user_id !== actorUserId);
    state.planner_recommendations = state.planner_recommendations.filter((r) => r.user_id !== actorUserId);
    state.user_goals = state.user_goals.filter((r) => r.user_id !== actorUserId);
    state.goal_checkins = state.goal_checkins.filter((r) => r.user_id !== actorUserId);
    const deletedExpIds = new Set(
      state.published_experiences.filter((e) => e.user_id === actorUserId).map((e) => e.id),
    );
    state.published_experiences = state.published_experiences.filter((r) => r.user_id !== actorUserId);
    state.game_blueprints = state.game_blueprints.filter((r) => r.user_id !== actorUserId);
    state.blueprint_evidence_links = state.blueprint_evidence_links.filter((r) => r.user_id !== actorUserId);
    state.game_play_sessions = state.game_play_sessions.filter(
      (r) => r.player_user_id !== actorUserId && !deletedExpIds.has(r.experience_id),
    );
    state.illustrated_posts = state.illustrated_posts.filter((r) => r.user_id !== actorUserId);
    state.follows = state.follows.filter(
      (f) => f.follower_id !== actorUserId && f.following_id !== actorUserId,
    );
    state.user_badges = state.user_badges.filter((r) => r.user_id !== actorUserId);
    state.user_badge_evidence = state.user_badge_evidence.filter((r) => r.user_id !== actorUserId);
    state.feed_items = state.feed_items.filter((r) => r.actor_user_id !== actorUserId);
    state.experience_reactions = state.experience_reactions.filter(
      (r) => r.user_id !== actorUserId && !deletedExpIds.has(r.experience_id),
    );
    state.experience_comments = state.experience_comments.filter(
      (r) => r.author_user_id !== actorUserId && !deletedExpIds.has(r.experience_id),
    );
    state.leaderboard_snapshots = state.leaderboard_snapshots.filter((r) => r.user_id !== actorUserId);
    state.notifications = state.notifications.filter(
      (r) => r.recipient_user_id !== actorUserId && r.actor_user_id !== actorUserId,
    );

    // Recalculate follower counts
    for (const p of state.profiles) {
      p.followers_count = state.follows.filter((f) => f.following_id === p.id).length;
      p.following_count = state.follows.filter((f) => f.follower_id === p.id).length;
    }

    this.writeState(state);

    // Wipe private files prefixed by userId across all 3 private buckets
    for (const bucket of ["raw-uploads", "character-refs", "experience-media"] as const) {
      const bucketDir = path.join(/* turbopackIgnore: true */ this.storageDir, bucket);
      if (fs.existsSync(bucketDir)) {
        for (const entry of fs.readdirSync(bucketDir)) {
          if (entry.startsWith(`${actorUserId}__`)) {
            fs.rmSync(path.join(/* turbopackIgnore: true */ bucketDir, entry), { force: true });
          }
        }
      }
    }
  }

  public async getProfileById(userId: string): Promise<ProfileRecord | null> {
    return this.readState().profiles.find((p) => p.id === userId) ?? null;
  }

  public async getProfileByUsername(username: string): Promise<ProfileRecord | null> {
    const lower = username.toLowerCase();
    return this.readState().profiles.find((p) => p.username.toLowerCase() === lower) ?? null;
  }

  public async listDiscoverableProfiles(viewerUserId: string | null, limit = 24): Promise<ProfileRecord[]> {
    const state = this.readState();
    return state.profiles
      .filter((p) => canViewerAccessProfile(p, viewerUserId, this.isFollowerSync(state, viewerUserId, p.id)))
      .slice(0, limit);
  }

  public async updateProfile(userId: string, patch: Partial<ProfileRecord>): Promise<ProfileRecord> {
    const state = this.readState();
    const profile = state.profiles.find((p) => p.id === userId);
    if (!profile) throw new NotFoundError("Profile not found.");

    Object.assign(profile, {
      ...patch,
      id: profile.id,
      username: profile.username,
      updated_at: new Date().toISOString(),
    });

    // If user opts out of leaderboards, immediately purge public snapshots
    if (patch.leaderboard_opt_in === false) {
      state.leaderboard_snapshots = state.leaderboard_snapshots.filter((s) => s.user_id !== userId);
    }

    this.writeState(state);
    return profile;
  }

  public async createAnalysisPeriod(
    actorUserId: string,
    input: Pick<AnalysisPeriodRecord, "title" | "selected_start_date" | "selected_end_date" | "optional_goal_input">,
  ): Promise<AnalysisPeriodRecord> {
    const state = this.readState();
    const selectedDays = enumerateDaysInclusive(input.selected_start_date, input.selected_end_date).length;
    const now = new Date().toISOString();
    const period: AnalysisPeriodRecord = {
      id: crypto.randomUUID(),
      user_id: actorUserId,
      title: input.title,
      selected_start_date: input.selected_start_date,
      selected_end_date: input.selected_end_date,
      covered_start_date: null,
      covered_end_date: null,
      selected_days_count: selectedDays,
      covered_days_count: 0,
      coverage_ratio: 0,
      coverage_months_json: [],
      optional_goal_input: input.optional_goal_input ?? null,
      analysis_status: "draft",
      generation_source: "local_deterministic_demo",
      last_analyzed_at: null,
      created_at: now,
      updated_at: now,
    };
    state.analysis_periods.unshift(period);
    this.writeState(state);
    return period;
  }

  public async listAnalysisPeriods(actorUserId: string): Promise<AnalysisPeriodRecord[]> {
    return this.readState()
      .analysis_periods.filter((p) => p.user_id === actorUserId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  public async getAnalysisPeriodForOwner(actorUserId: string, periodId: string): Promise<AnalysisPeriodRecord> {
    const period = this.readState().analysis_periods.find((p) => p.id === periodId);
    if (!period) throw new NotFoundError("Analysis period not found.");
    if (period.user_id !== actorUserId) {
      throw new AuthorizationError("Cross-user access to analysis periods is forbidden.");
    }
    return period;
  }

  public async updateAnalysisPeriod(
    actorUserId: string,
    periodId: string,
    patch: Partial<AnalysisPeriodRecord>,
  ): Promise<AnalysisPeriodRecord> {
    const state = this.readState();
    const period = state.analysis_periods.find((p) => p.id === periodId);
    if (!period) throw new NotFoundError("Analysis period not found.");
    if (period.user_id !== actorUserId) throw new AuthorizationError();

    Object.assign(period, {
      ...patch,
      id: period.id,
      user_id: period.user_id,
      updated_at: new Date().toISOString(),
    });
    this.writeState(state);
    return period;
  }

  public async findSourceDocumentByHash(
    actorUserId: string,
    periodId: string,
    sha256: string,
  ): Promise<SourceDocumentRecord | null> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    return (
      this.readState().source_documents.find(
        (d) => d.period_id === periodId && d.user_id === actorUserId && d.content_sha256 === sha256,
      ) ?? null
    );
  }

  public async createSourceDocument(
    actorUserId: string,
    doc: Omit<SourceDocumentRecord, "id" | "created_at">,
  ): Promise<SourceDocumentRecord> {
    const state = this.readState();
    const period = state.analysis_periods.find((p) => p.id === doc.period_id);
    if (!period) throw new NotFoundError("Analysis period not found.");
    if (period.user_id !== actorUserId || doc.user_id !== actorUserId) {
      throw new AuthorizationError("Cross-record ownership mismatch on source document.");
    }

    const created: SourceDocumentRecord = {
      ...doc,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
    };
    state.source_documents.push(created);
    this.writeState(state);
    return created;
  }

  public async listSourceDocuments(actorUserId: string, periodId: string): Promise<SourceDocumentRecord[]> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    return this.readState().source_documents.filter((d) => d.period_id === periodId && d.user_id === actorUserId);
  }

  public async insertExtractedRecords(
    actorUserId: string,
    periodId: string,
    records: Array<Omit<ExtractedRecord, "id" | "created_at">>,
  ): Promise<{ inserted: ExtractedRecord[]; skippedDuplicates: number }> {
    const state = this.readState();
    const period = state.analysis_periods.find((p) => p.id === periodId);
    if (!period || period.user_id !== actorUserId) {
      throw new AuthorizationError("Cross-record ownership check failed on extracted records.");
    }

    const validDocIds = new Set(
      state.source_documents
        .filter((d) => d.period_id === periodId && d.user_id === actorUserId)
        .map((d) => d.id),
    );
    const existingHashes = new Set(
      state.extracted_records.filter((r) => r.period_id === periodId).map((r) => r.record_hash),
    );

    const inserted: ExtractedRecord[] = [];
    let skippedDuplicates = 0;
    const now = new Date().toISOString();

    for (const rec of records) {
      if (rec.user_id !== actorUserId || rec.period_id !== periodId || !validDocIds.has(rec.source_document_id)) {
        throw new AuthorizationError("Invalid parent source document ownership.");
      }
      if (existingHashes.has(rec.record_hash)) {
        skippedDuplicates += 1;
        continue;
      }
      existingHashes.add(rec.record_hash);
      const row: ExtractedRecord = {
        ...rec,
        id: crypto.randomUUID(),
        created_at: now,
      };
      state.extracted_records.push(row);
      inserted.push(row);
    }

    this.writeState(state);
    return { inserted, skippedDuplicates };
  }

  public async listExtractedRecords(actorUserId: string, periodId: string): Promise<ExtractedRecord[]> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    return this.readState()
      .extracted_records.filter((r) => r.period_id === periodId && r.user_id === actorUserId)
      .sort((a, b) => (a.occurred_on ?? "9999-12-31").localeCompare(b.occurred_on ?? "9999-12-31"));
  }

  public async upsertProcessingJob(
    actorUserId: string,
    job: Omit<ProcessingJobRecord, "id" | "created_at" | "updated_at"> & { id?: string },
  ): Promise<ProcessingJobRecord> {
    const state = this.readState();
    if (job.period_id) {
      const p = state.analysis_periods.find((x) => x.id === job.period_id);
      if (!p || p.user_id !== actorUserId) throw new AuthorizationError();
    }
    const existing = state.processing_jobs.find(
      (j) => (job.id && j.id === job.id) || j.idempotency_key === job.idempotency_key,
    );
    const now = new Date().toISOString();

    if (existing) {
      if (existing.user_id !== actorUserId) throw new AuthorizationError();
      Object.assign(existing, {
        ...job,
        id: existing.id,
        updated_at: now,
      });
      this.writeState(state);
      return existing;
    }

    const created: ProcessingJobRecord = {
      ...job,
      id: job.id ?? crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    state.processing_jobs.unshift(created);
    this.writeState(state);
    return created;
  }

  public async listProcessingJobs(actorUserId: string, periodId?: string): Promise<ProcessingJobRecord[]> {
    return this.readState().processing_jobs.filter(
      (j) => j.user_id === actorUserId && (!periodId || j.period_id === periodId),
    );
  }

  public async replacePeriodAnalysisArtifacts(
    actorUserId: string,
    periodId: string,
    payload: {
      events: Array<Omit<LifeEventRecord, "id" | "created_at"> & { supportingRecordIds: string[] }>;
      insights: Array<Omit<AIInsightRecord, "id" | "created_at"> & { supportingRecordIds: string[] }>;
      timeInvestments: Array<Omit<TimeInvestmentRecord, "id" | "created_at">>;
      entities: Array<Omit<MentionedEntityRecord, "id" | "created_at">>;
    },
  ) {
    const state = this.readState();
    const period = state.analysis_periods.find((p) => p.id === periodId);
    if (!period || period.user_id !== actorUserId) throw new AuthorizationError();

    const recordMap = new Map(
      state.extracted_records
        .filter((r) => r.period_id === periodId && r.user_id === actorUserId)
        .map((r) => [r.id, r]),
    );

    // Clear previous period analysis artifacts idempotently
    state.life_events = state.life_events.filter((x) => x.period_id !== periodId);
    state.ai_insights = state.ai_insights.filter((x) => x.period_id !== periodId);
    state.insight_evidence_links = state.insight_evidence_links.filter((x) => x.period_id !== periodId);
    state.time_investments = state.time_investments.filter((x) => x.period_id !== periodId);
    state.mentioned_entities = state.mentioned_entities.filter((x) => x.period_id !== periodId);

    const now = new Date().toISOString();
    const events: LifeEventRecord[] = [];
    const insights: AIInsightRecord[] = [];
    const evidenceLinks: InsightEvidenceLinkRecord[] = [];
    const timeInvestments: TimeInvestmentRecord[] = [];
    const entities: MentionedEntityRecord[] = [];

    for (const evDraft of payload.events) {
      const { supportingRecordIds, ...rest } = evDraft;
      const ev: LifeEventRecord = { ...rest, id: crypto.randomUUID(), created_at: now };
      events.push(ev);
      state.life_events.push(ev);

      for (const recId of supportingRecordIds) {
        const rec = recordMap.get(recId);
        if (!rec) continue;
        const link: InsightEvidenceLinkRecord = {
          id: crypto.randomUUID(),
          user_id: actorUserId,
          period_id: periodId,
          insight_id: null,
          life_event_id: ev.id,
          extracted_record_id: rec.id,
          source_document_id: rec.source_document_id,
          evidence_quote: rec.normalized_text.slice(0, 280),
          rationale: `Supports ${ev.event_kind}: ${ev.title}`,
          created_at: now,
        };
        evidenceLinks.push(link);
        state.insight_evidence_links.push(link);
      }
    }

    for (const insDraft of payload.insights) {
      const { supportingRecordIds, ...rest } = insDraft;
      const ins: AIInsightRecord = { ...rest, id: crypto.randomUUID(), created_at: now };
      insights.push(ins);
      state.ai_insights.push(ins);

      for (const recId of supportingRecordIds) {
        const rec = recordMap.get(recId);
        if (!rec) continue;
        const link: InsightEvidenceLinkRecord = {
          id: crypto.randomUUID(),
          user_id: actorUserId,
          period_id: periodId,
          insight_id: ins.id,
          life_event_id: null,
          extracted_record_id: rec.id,
          source_document_id: rec.source_document_id,
          evidence_quote: rec.normalized_text.slice(0, 280),
          rationale: `Evidence for ${ins.slot_key}`,
          created_at: now,
        };
        evidenceLinks.push(link);
        state.insight_evidence_links.push(link);
      }
    }

    for (const tiDraft of payload.timeInvestments) {
      const ti: TimeInvestmentRecord = { ...tiDraft, id: crypto.randomUUID(), created_at: now };
      timeInvestments.push(ti);
      state.time_investments.push(ti);
    }

    for (const entDraft of payload.entities) {
      const ent: MentionedEntityRecord = { ...entDraft, id: crypto.randomUUID(), created_at: now };
      entities.push(ent);
      state.mentioned_entities.push(ent);
    }

    this.writeState(state);
    return { events, insights, evidenceLinks, timeInvestments, entities };
  }

  public async getPeriodIntelligenceBundle(actorUserId: string, periodId: string) {
    const state = this.readState();
    const period = state.analysis_periods.find((p) => p.id === periodId);
    if (!period) throw new NotFoundError("Analysis period not found.");
    if (period.user_id !== actorUserId) throw new AuthorizationError();

    return {
      period,
      documents: state.source_documents.filter((d) => d.period_id === periodId && d.user_id === actorUserId),
      records: state.extracted_records
        .filter((r) => r.period_id === periodId && r.user_id === actorUserId)
        .sort((a, b) => (a.occurred_on ?? "9999-12-31").localeCompare(b.occurred_on ?? "9999-12-31")),
      events: state.life_events
        .filter((e) => e.period_id === periodId && e.user_id === actorUserId)
        .sort((a, b) => a.start_date.localeCompare(b.start_date)),
      insights: state.ai_insights.filter((i) => i.period_id === periodId && i.user_id === actorUserId),
      evidenceLinks: state.insight_evidence_links.filter(
        (l) => l.period_id === periodId && l.user_id === actorUserId,
      ),
      timeInvestments: state.time_investments.filter(
        (t) => t.period_id === periodId && t.user_id === actorUserId,
      ),
      entities: state.mentioned_entities.filter((e) => e.period_id === periodId && e.user_id === actorUserId),
    };
  }

  public async createChatThread(
    actorUserId: string,
    periodId: string | null,
    title: string,
  ): Promise<ChatThreadRecord> {
    const state = this.readState();
    if (periodId) {
      const p = state.analysis_periods.find((x) => x.id === periodId);
      if (!p || p.user_id !== actorUserId) throw new AuthorizationError();
    }
    const now = new Date().toISOString();
    const thread: ChatThreadRecord = {
      id: crypto.randomUUID(),
      user_id: actorUserId,
      period_id: periodId,
      title,
      created_at: now,
      updated_at: now,
    };
    state.chat_threads.unshift(thread);
    this.writeState(state);
    return thread;
  }

  public async listChatThreads(actorUserId: string, periodId?: string): Promise<ChatThreadRecord[]> {
    return this.readState()
      .chat_threads.filter((t) => t.user_id === actorUserId && (!periodId || t.period_id === periodId))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  public async getChatThreadForOwner(actorUserId: string, threadId: string): Promise<ChatThreadRecord> {
    const thread = this.readState().chat_threads.find((t) => t.id === threadId);
    if (!thread) throw new NotFoundError("Chat thread not found.");
    if (thread.user_id !== actorUserId) throw new AuthorizationError("Cannot access another user's private chatbot thread.");
    return thread;
  }

  public async appendChatMessage(
    actorUserId: string,
    msg: Omit<ChatMessageRecord, "id" | "created_at">,
  ): Promise<ChatMessageRecord> {
    const state = this.readState();
    const thread = state.chat_threads.find((t) => t.id === msg.thread_id);
    if (!thread) throw new NotFoundError("Chat thread not found.");
    if (thread.user_id !== actorUserId || msg.user_id !== actorUserId) {
      throw new AuthorizationError("Cross-record ownership mismatch on chat message.");
    }
    const now = new Date().toISOString();
    const created: ChatMessageRecord = {
      ...msg,
      id: crypto.randomUUID(),
      created_at: now,
    };
    thread.updated_at = now;
    state.chat_messages.push(created);
    this.writeState(state);
    return created;
  }

  public async listChatMessages(actorUserId: string, threadId: string): Promise<ChatMessageRecord[]> {
    await this.getChatThreadForOwner(actorUserId, threadId);
    return this.readState()
      .chat_messages.filter((m) => m.thread_id === threadId && m.user_id === actorUserId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  public async replacePlannerRecommendations(
    actorUserId: string,
    periodId: string,
    recs: Array<Omit<PlannerRecommendationRecord, "id" | "created_at">>,
  ): Promise<PlannerRecommendationRecord[]> {
    const state = this.readState();
    const period = state.analysis_periods.find((p) => p.id === periodId);
    if (!period || period.user_id !== actorUserId) throw new AuthorizationError();

    state.planner_recommendations = state.planner_recommendations.filter((r) => r.period_id !== periodId);
    const now = new Date().toISOString();
    const created = recs.map((r) => ({
      ...r,
      id: crypto.randomUUID(),
      created_at: now,
    }));
    state.planner_recommendations.push(...created);
    this.writeState(state);
    return created;
  }

  public async listPlannerRecommendations(
    actorUserId: string,
    periodId: string,
  ): Promise<PlannerRecommendationRecord[]> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    return this.readState().planner_recommendations.filter(
      (r) => r.period_id === periodId && r.user_id === actorUserId,
    );
  }

  public async toggleSaveRecommendation(
    actorUserId: string,
    recommendationId: string,
    isSaved: boolean,
  ): Promise<PlannerRecommendationRecord> {
    const state = this.readState();
    const rec = state.planner_recommendations.find((r) => r.id === recommendationId);
    if (!rec) throw new NotFoundError("Recommendation not found.");
    if (rec.user_id !== actorUserId) throw new AuthorizationError();
    rec.is_saved = isSaved;
    this.writeState(state);
    return rec;
  }

  public async createGoal(
    actorUserId: string,
    goal: Omit<UserGoalRecord, "id" | "created_at" | "updated_at">,
  ): Promise<UserGoalRecord> {
    const state = this.readState();
    if (goal.user_id !== actorUserId) throw new AuthorizationError();
    if (goal.source_recommendation_id) {
      const rec = state.planner_recommendations.find((r) => r.id === goal.source_recommendation_id);
      if (!rec || rec.user_id !== actorUserId) {
        throw new AuthorizationError("Invalid planner recommendation ownership.");
      }
      rec.is_saved = true;
    }

    const now = new Date().toISOString();
    const created: UserGoalRecord = {
      ...goal,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    state.user_goals.unshift(created);

    if (created.is_public) {
      state.feed_items.unshift({
        id: crypto.randomUUID(),
        actor_user_id: actorUserId,
        feed_kind: created.status === "completed" ? "completed_goal" : "progress_update",
        experience_id: null,
        user_badge_id: null,
        goal_id: created.id,
        summary_json: {
          headline: created.title,
          subtext: `Started tracking public ${created.goal_category.replace(/_/g, " ")} goal (${created.progress_pct}%)`,
        },
        visibility: "public",
        created_at: now,
      });
    }

    this.writeState(state);
    return created;
  }

  public async updateGoal(
    actorUserId: string,
    goalId: string,
    patch: Partial<UserGoalRecord>,
    checkinNote?: string,
  ): Promise<UserGoalRecord> {
    const state = this.readState();
    const goal = state.user_goals.find((g) => g.id === goalId);
    if (!goal) throw new NotFoundError("Goal not found.");
    if (goal.user_id !== actorUserId) throw new AuthorizationError();

    const prevProgress = goal.progress_pct;
    const prevStatus = goal.status;
    const now = new Date().toISOString();

    const nextProgress =
      patch.status === "completed"
        ? 100
        : typeof patch.progress_pct === "number"
          ? patch.progress_pct
          : goal.progress_pct;

    Object.assign(goal, {
      ...patch,
      id: goal.id,
      user_id: goal.user_id,
      progress_pct: nextProgress,
      completed_at: patch.status === "completed" ? goal.completed_at ?? now : goal.completed_at,
      updated_at: now,
    });

    if (nextProgress !== prevProgress || checkinNote) {
      state.goal_checkins.unshift({
        id: crypto.randomUUID(),
        goal_id: goal.id,
        user_id: actorUserId,
        progress_pct_before: prevProgress,
        progress_pct_after: nextProgress,
        note: checkinNote ?? "",
        evidence_record_id: null,
        created_at: now,
      });
    }

    if (goal.is_public && goal.status === "completed" && prevStatus !== "completed") {
      state.feed_items.unshift({
        id: crypto.randomUUID(),
        actor_user_id: actorUserId,
        feed_kind: "completed_goal",
        experience_id: null,
        user_badge_id: null,
        goal_id: goal.id,
        summary_json: {
          headline: `Completed Goal: ${goal.title}`,
          subtext: `100% progress achieved in ${goal.goal_category.replace(/_/g, " ")}`,
        },
        visibility: "public",
        created_at: now,
      });
    }

    // If goal made private, remove any public feed entries referencing it
    if (patch.is_public === false) {
      state.feed_items = state.feed_items.filter((f) => f.goal_id !== goal.id);
    }

    this.writeState(state);
    return goal;
  }

  public async listOwnerGoals(actorUserId: string): Promise<UserGoalRecord[]> {
    return this.readState().user_goals.filter((g) => g.user_id === actorUserId);
  }

  public async listPublicGoalsForUser(targetUserId: string): Promise<UserGoalRecord[]> {
    return this.readState().user_goals.filter((g) => g.user_id === targetUserId && g.is_public);
  }

  public async listGoalCheckins(actorUserId: string): Promise<GoalCheckinRecord[]> {
    return this.readState().goal_checkins.filter((c) => c.user_id === actorUserId);
  }

  public async createDraftGameExperience(
    actorUserId: string,
    params: {
      experience: Omit<PublishedExperienceRecord, "id" | "created_at" | "updated_at">;
      blueprint: Omit<GameBlueprintRecord, "id" | "experience_id" | "created_at" | "updated_at">;
      evidenceLinks: Array<{
        blueprintNodeId: string;
        lifeEventId: string | null;
        extractedRecordId: string | null;
      }>;
    },
  ): Promise<{ experience: PublishedExperienceRecord; blueprint: GameBlueprintRecord }> {
    const state = this.readState();
    if (params.experience.user_id !== actorUserId || params.blueprint.user_id !== actorUserId) {
      throw new AuthorizationError();
    }
    if (params.experience.period_id) {
      const p = state.analysis_periods.find((x) => x.id === params.experience.period_id);
      if (!p || p.user_id !== actorUserId) throw new AuthorizationError();
    }

    const now = new Date().toISOString();
    const experience: PublishedExperienceRecord = {
      ...params.experience,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    const blueprint: GameBlueprintRecord = {
      ...params.blueprint,
      id: crypto.randomUUID(),
      experience_id: experience.id,
      created_at: now,
      updated_at: now,
    };

    state.published_experiences.unshift(experience);
    state.game_blueprints.push(blueprint);

    for (const link of params.evidenceLinks) {
      state.blueprint_evidence_links.push({
        id: crypto.randomUUID(),
        blueprint_id: blueprint.id,
        user_id: actorUserId,
        blueprint_node_id: link.blueprintNodeId,
        life_event_id: link.lifeEventId,
        extracted_record_id: link.extractedRecordId,
        created_at: now,
      });
    }

    this.writeState(state);
    return { experience, blueprint };
  }

  public async createDraftIllustratedPostExperience(
    actorUserId: string,
    params: {
      experience: Omit<PublishedExperienceRecord, "id" | "created_at" | "updated_at">;
      post: Omit<IllustratedPostRecord, "id" | "experience_id" | "created_at" | "updated_at">;
    },
  ): Promise<{ experience: PublishedExperienceRecord; post: IllustratedPostRecord }> {
    const state = this.readState();
    if (params.experience.user_id !== actorUserId || params.post.user_id !== actorUserId) {
      throw new AuthorizationError();
    }
    if (params.experience.period_id) {
      const p = state.analysis_periods.find((x) => x.id === params.experience.period_id);
      if (!p || p.user_id !== actorUserId) throw new AuthorizationError();
    }

    const now = new Date().toISOString();
    const experience: PublishedExperienceRecord = {
      ...params.experience,
      id: crypto.randomUUID(),
      created_at: now,
      updated_at: now,
    };
    const post: IllustratedPostRecord = {
      ...params.post,
      id: crypto.randomUUID(),
      experience_id: experience.id,
      created_at: now,
      updated_at: now,
    };

    state.published_experiences.unshift(experience);
    state.illustrated_posts.push(post);
    this.writeState(state);
    return { experience, post };
  }

  public async updateIllustratedPostForOwner(
    actorUserId: string,
    experienceId: string,
    patch: Partial<
      Pick<IllustratedPostRecord, "headline" | "caption" | "date_label" | "style_preset" | "attached_badge_ids">
    >,
  ): Promise<{ experience: PublishedExperienceRecord; post: IllustratedPostRecord }> {
    const state = this.readState();
    const experience = state.published_experiences.find((e) => e.id === experienceId);
    const post = state.illustrated_posts.find((p) => p.experience_id === experienceId);
    if (!experience || !post) throw new NotFoundError("Illustrated post not found.");
    if (experience.user_id !== actorUserId || post.user_id !== actorUserId) {
      throw new AuthorizationError();
    }

    const now = new Date().toISOString();
    if (patch.headline) {
      post.headline = patch.headline;
      experience.title = patch.headline;
    }
    if (patch.caption !== undefined) {
      post.caption = patch.caption;
      experience.short_description = patch.caption.slice(0, 480);
    }
    if (patch.date_label) {
      post.date_label = patch.date_label;
      experience.date_range_label = patch.date_label;
    }
    if (patch.style_preset) {
      post.style_preset = patch.style_preset;
    }
    if (patch.attached_badge_ids !== undefined) {
      post.attached_badge_ids = patch.attached_badge_ids;
    }
    post.updated_at = now;
    experience.updated_at = now;
    this.writeState(state);
    return { experience, post };
  }

  public async getExperienceById(experienceId: string) {
    const state = this.readState();
    const experience = state.published_experiences.find((e) => e.id === experienceId);
    if (!experience) return null;
    const creator = state.profiles.find((p) => p.id === experience.user_id);
    if (!creator) return null;
    const blueprint = state.game_blueprints.find((b) => b.experience_id === experience.id) ?? null;
    const post = state.illustrated_posts.find((p) => p.experience_id === experience.id) ?? null;
    return { experience, creator, blueprint, post };
  }

  public async getExperienceBySlug(slug: string) {
    const state = this.readState();
    const experience = state.published_experiences.find((e) => e.public_slug === slug);
    if (!experience) return null;
    return this.getExperienceById(experience.id);
  }

  public async listExperiencesForOwner(actorUserId: string): Promise<PublishedExperienceRecord[]> {
    return this.readState().published_experiences.filter((e) => e.user_id === actorUserId);
  }

  public async listVisibleExperiencesForUser(
    targetUserId: string,
    viewerUserId: string | null,
  ): Promise<PublishedExperienceRecord[]> {
    const state = this.readState();
    const isOwner = viewerUserId === targetUserId;
    const isFollower = this.isFollowerSync(state, viewerUserId, targetUserId);

    return state.published_experiences.filter((e) => {
      if (e.user_id !== targetUserId) return false;
      if (isOwner) return true;
      if (e.revoked_at !== null || e.visibility === "revoked" || e.visibility === "private_draft") {
        return false;
      }
      if (e.visibility === "public") return true;
      if (e.visibility === "followers_only" && isFollower) return true;
      return false;
    });
  }

  public async listExplorePublicExperiences(
    filterType?: "life_game" | "goal_quest" | "illustrated_post",
    limit = 24,
  ): Promise<Array<{ experience: PublishedExperienceRecord; creator: ProfileRecord }>> {
    const state = this.readState();
    const results: Array<{ experience: PublishedExperienceRecord; creator: ProfileRecord }> = [];

    for (const exp of state.published_experiences) {
      if (exp.visibility !== "public" || exp.revoked_at !== null) continue;
      if (filterType && exp.experience_type !== filterType) continue;
      const creator = state.profiles.find((p) => p.id === exp.user_id);
      if (!creator || creator.profile_visibility === "private") continue;
      results.push({ experience: exp, creator });
      if (results.length >= limit) break;
    }
    return results;
  }

  public async publishExperienceWithConsent(
    actorUserId: string,
    experienceId: string,
    visibility: "public" | "followers_only",
  ): Promise<PublishedExperienceRecord> {
    const state = this.readState();
    const exp = state.published_experiences.find((e) => e.id === experienceId);
    if (!exp) throw new NotFoundError("Experience not found.");
    if (exp.user_id !== actorUserId) throw new AuthorizationError();

    const now = new Date().toISOString();
    exp.visibility = visibility;
    exp.published_consent_at = now;
    exp.published_at = exp.published_at ?? now;
    exp.revoked_at = null;
    exp.updated_at = now;

    // Emit purpose-driven feed item idempotently
    const feedKind: FeedItemRecord["feed_kind"] =
      exp.experience_type === "life_game"
        ? "published_life_game"
        : exp.experience_type === "goal_quest"
          ? "published_goal_quest"
          : "published_illustrated_post";

    const existingFeed = state.feed_items.find((f) => f.experience_id === exp.id);
    if (existingFeed) {
      existingFeed.visibility = visibility;
      existingFeed.summary_json = {
        headline: exp.title,
        subtext: exp.short_description,
        experienceSlug: exp.public_slug,
        experienceType: exp.experience_type,
      };
    } else {
      state.feed_items.unshift({
        id: crypto.randomUUID(),
        actor_user_id: actorUserId,
        feed_kind: feedKind,
        experience_id: exp.id,
        user_badge_id: null,
        goal_id: null,
        summary_json: {
          headline: exp.title,
          subtext: exp.short_description,
          experienceSlug: exp.public_slug,
          experienceType: exp.experience_type,
        },
        visibility,
        created_at: now,
      });
    }

    this.writeState(state);
    return exp;
  }

  public async revokePublishedExperience(
    actorUserId: string,
    experienceId: string,
  ): Promise<PublishedExperienceRecord> {
    const state = this.readState();
    const exp = state.published_experiences.find((e) => e.id === experienceId);
    if (!exp) throw new NotFoundError("Experience not found.");
    if (exp.user_id !== actorUserId) throw new AuthorizationError();

    const now = new Date().toISOString();
    exp.visibility = "revoked";
    exp.revoked_at = now;
    exp.updated_at = now;

    // Immediately remove from public/followers feed
    state.feed_items = state.feed_items.filter((f) => f.experience_id !== exp.id);
    this.writeState(state);
    return exp;
  }

  public async recordGamePlaySession(params: {
    experienceId: string;
    playerUserId: string | null;
    highestLevelReached: number;
    stagesCleared: number;
    completedGame: boolean;
  }): Promise<GamePlaySessionRecord> {
    const state = this.readState();
    const exp = state.published_experiences.find((e) => e.id === params.experienceId);
    if (!exp) throw new NotFoundError("Experience not found.");
    assertViewerCanAccessExperience(
      exp,
      params.playerUserId,
      this.isFollowerSync(state, params.playerUserId, exp.user_id),
    );

    const now = new Date().toISOString();
    const session: GamePlaySessionRecord = {
      id: crypto.randomUUID(),
      experience_id: exp.id,
      player_user_id: params.playerUserId,
      highest_level_reached: params.highestLevelReached,
      stages_cleared: params.stagesCleared,
      completed_game: params.completedGame,
      started_at: now,
      completed_at: params.completedGame ? now : null,
    };
    state.game_play_sessions.push(session);
    exp.plays_count += 1;
    this.writeState(state);
    return session;
  }

  public async listPlaySessionsForPlayer(userId: string): Promise<GamePlaySessionRecord[]> {
    return this.readState().game_play_sessions.filter((s) => s.player_user_id === userId);
  }

  public async listOwnerBlueprintEvidenceLinks(
    actorUserId: string,
    blueprintId: string,
  ): Promise<BlueprintEvidenceLinkRecord[]> {
    const state = this.readState();
    const bp = state.game_blueprints.find((b) => b.id === blueprintId);
    if (!bp) throw new NotFoundError("Blueprint not found.");
    if (bp.user_id !== actorUserId) {
      throw new AuthorizationError("Blueprint evidence links are strictly private to the owner.");
    }
    return state.blueprint_evidence_links.filter((l) => l.blueprint_id === blueprintId && l.user_id === actorUserId);
  }

  public async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    return this.isFollowerSync(this.readState(), followerId, followingId);
  }

  public async followUser(followerId: string, followingId: string): Promise<FollowRecord> {
    if (followerId === followingId) {
      throw new ConflictError("You cannot follow yourself.");
    }
    const state = this.readState();
    const follower = state.profiles.find((p) => p.id === followerId);
    const following = state.profiles.find((p) => p.id === followingId);
    if (!follower || !following) throw new NotFoundError("User profile not found.");

    const existing = state.follows.find(
      (f) => f.follower_id === followerId && f.following_id === followingId,
    );
    if (existing) return existing;

    const now = new Date().toISOString();
    const record: FollowRecord = { follower_id: followerId, following_id: followingId, created_at: now };
    state.follows.push(record);
    follower.following_count += 1;
    following.followers_count += 1;

    state.notifications.unshift({
      id: crypto.randomUUID(),
      recipient_user_id: followingId,
      actor_user_id: followerId,
      kind: "new_follower",
      target_url: `/u/${follower.username}`,
      payload_json: { actorUsername: follower.username, actorDisplayName: follower.display_name },
      is_read: false,
      created_at: now,
    });

    this.writeState(state);
    return record;
  }

  public async unfollowUser(followerId: string, followingId: string): Promise<void> {
    const state = this.readState();
    const before = state.follows.length;
    state.follows = state.follows.filter(
      (f) => !(f.follower_id === followerId && f.following_id === followingId),
    );
    if (state.follows.length !== before) {
      const follower = state.profiles.find((p) => p.id === followerId);
      const following = state.profiles.find((p) => p.id === followingId);
      if (follower) follower.following_count = Math.max(0, follower.following_count - 1);
      if (following) following.followers_count = Math.max(0, following.followers_count - 1);
      this.writeState(state);
    }
  }

  public async listFollowingIds(followerId: string): Promise<string[]> {
    return this.readState()
      .follows.filter((f) => f.follower_id === followerId)
      .map((f) => f.following_id);
  }

  public async listFeedItems(params: {
    viewerUserId: string | null;
    cursor?: string | null;
    limit?: number;
  }) {
    const state = this.readState();
    const limit = Math.min(30, Math.max(1, params.limit ?? 12));

    const visible = state.feed_items
      .filter((item) => {
        const actor = state.profiles.find((p) => p.id === item.actor_user_id);
        if (!actor) return false;
        const isOwner = params.viewerUserId === actor.id;
        const isFollower = this.isFollowerSync(state, params.viewerUserId, actor.id);

        if (!isOwner && !canViewerAccessProfile(actor, params.viewerUserId, isFollower)) {
          return false;
        }
        if (!isOwner && item.visibility === "followers_only" && !isFollower) {
          return false;
        }
        if (item.experience_id) {
          const exp = state.published_experiences.find((e) => e.id === item.experience_id);
          if (!exp || exp.revoked_at !== null || exp.visibility === "revoked" || exp.visibility === "private_draft") {
            return false;
          }
        }
        if (item.goal_id) {
          const goal = state.user_goals.find((g) => g.id === item.goal_id);
          if (!goal || (!isOwner && !goal.is_public)) {
            return false;
          }
        }
        if (params.cursor && item.created_at >= params.cursor) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const page = visible.slice(0, limit);
    const nextCursor = visible.length > limit ? (page[page.length - 1]?.created_at ?? null) : null;

    return {
      items: page.map((feedItem) => ({
        feedItem,
        actor: state.profiles.find((p) => p.id === feedItem.actor_user_id)!,
        experience: feedItem.experience_id
          ? (state.published_experiences.find((e) => e.id === feedItem.experience_id) ?? null)
          : null,
      })),
      nextCursor,
    };
  }

  public async upsertReaction(
    actorUserId: string,
    experienceId: string,
    reactionKind: ExperienceReactionRecord["reaction_kind"],
  ) {
    const state = this.readState();
    const exp = state.published_experiences.find((e) => e.id === experienceId);
    if (!exp) throw new NotFoundError("Experience not found.");
    assertViewerCanAccessExperience(exp, actorUserId, this.isFollowerSync(state, actorUserId, exp.user_id));

    const existing = state.experience_reactions.find(
      (r) => r.experience_id === experienceId && r.user_id === actorUserId,
    );
    const now = new Date().toISOString();
    if (existing) {
      existing.reaction_kind = reactionKind;
    } else {
      state.experience_reactions.push({
        id: crypto.randomUUID(),
        experience_id: experienceId,
        user_id: actorUserId,
        reaction_kind: reactionKind,
        created_at: now,
      });
    }

    const reactionsCount = state.experience_reactions.filter((r) => r.experience_id === experienceId).length;
    exp.likes_count = reactionsCount;

    if (exp.user_id !== actorUserId) {
      const actor = state.profiles.find((p) => p.id === actorUserId);
      state.notifications.unshift({
        id: crypto.randomUUID(),
        recipient_user_id: exp.user_id,
        actor_user_id: actorUserId,
        kind: "experience_reaction",
        target_url:
          exp.experience_type === "illustrated_post" ? `/post/${exp.public_slug}` : `/play/${exp.public_slug}`,
        payload_json: {
          actorUsername: actor?.username ?? "someone",
          reactionKind,
          experienceTitle: exp.title,
        },
        is_read: false,
        created_at: now,
      });
    }

    this.writeState(state);
    return { reactionsCount, viewerReaction: reactionKind };
  }

  public async listReactions(experienceId: string): Promise<ExperienceReactionRecord[]> {
    return this.readState().experience_reactions.filter((r) => r.experience_id === experienceId);
  }

  public async addComment(
    actorUserId: string,
    experienceId: string,
    body: string,
    parentCommentId: string | null = null,
  ) {
    const state = this.readState();
    const exp = state.published_experiences.find((e) => e.id === experienceId);
    if (!exp) throw new NotFoundError("Experience not found.");
    assertViewerCanAccessExperience(exp, actorUserId, this.isFollowerSync(state, actorUserId, exp.user_id));

    const author = state.profiles.find((p) => p.id === actorUserId);
    if (!author) throw new NotFoundError("Author profile not found.");

    const now = new Date().toISOString();
    const comment: ExperienceCommentRecord = {
      id: crypto.randomUUID(),
      experience_id: experienceId,
      author_user_id: actorUserId,
      parent_comment_id: parentCommentId,
      body: body.trim(),
      created_at: now,
      updated_at: now,
    };
    state.experience_comments.push(comment);
    exp.comments_count = state.experience_comments.filter((c) => c.experience_id === experienceId).length;

    if (exp.user_id !== actorUserId) {
      state.notifications.unshift({
        id: crypto.randomUUID(),
        recipient_user_id: exp.user_id,
        actor_user_id: actorUserId,
        kind: "experience_comment",
        target_url:
          exp.experience_type === "illustrated_post" ? `/post/${exp.public_slug}` : `/play/${exp.public_slug}`,
        payload_json: {
          actorUsername: author.username,
          experienceTitle: exp.title,
          commentPreview: comment.body.slice(0, 80),
        },
        is_read: false,
        created_at: now,
      });
    }

    this.writeState(state);
    return { comment, author };
  }

  public async listComments(experienceId: string) {
    const state = this.readState();
    return state.experience_comments
      .filter((c) => c.experience_id === experienceId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((comment) => ({
        comment,
        author: state.profiles.find((p) => p.id === comment.author_user_id)!,
      }))
      .filter((x) => Boolean(x.author));
  }

  public async countDistinctCommunityTargetsHelped(userId: string): Promise<number> {
    const state = this.readState();
    const targets = new Set<string>();
    for (const r of state.experience_reactions) {
      if (r.user_id === userId) {
        const exp = state.published_experiences.find((e) => e.id === r.experience_id);
        if (exp && exp.user_id !== userId) targets.add(exp.user_id);
      }
    }
    for (const c of state.experience_comments) {
      if (c.author_user_id === userId) {
        const exp = state.published_experiences.find((e) => e.id === c.experience_id);
        if (exp && exp.user_id !== userId) targets.add(exp.user_id);
      }
    }
    return targets.size;
  }

  public async listBadgeDefinitions(): Promise<BadgeDefinitionRecord[]> {
    return this.readState().badge_definitions;
  }

  public async listUserBadges(targetUserId: string, viewerUserId: string | null) {
    const state = this.readState();
    const profile = state.profiles.find((p) => p.id === targetUserId);
    if (!profile) return [];
    const isOwner = viewerUserId === targetUserId;
    if (!isOwner && !profile.show_badges) return [];

    return state.user_badges
      .filter((ub) => ub.user_id === targetUserId && (isOwner || ub.is_public))
      .map((userBadge) => ({
        userBadge,
        definition: state.badge_definitions.find((d) => d.id === userBadge.badge_id)!,
      }))
      .filter((x) => Boolean(x.definition));
  }

  public async awardBadgeIfNew(params: {
    userId: string;
    badgeId: string;
    publicAwardSummary: string;
    ruleEvaluationTrace: Record<string, unknown>;
    supportingEntityIds: string[];
  }): Promise<UserBadgeRecord | null> {
    const state = this.readState();
    if (state.user_badges.some((b) => b.user_id === params.userId && b.badge_id === params.badgeId)) {
      return null;
    }
    const def = state.badge_definitions.find((d) => d.id === params.badgeId);
    if (!def) return null;

    const now = new Date().toISOString();
    const userBadge: UserBadgeRecord = {
      id: crypto.randomUUID(),
      user_id: params.userId,
      badge_id: params.badgeId,
      is_public: true,
      public_award_summary: params.publicAwardSummary,
      awarded_at: now,
    };
    state.user_badges.unshift(userBadge);

    state.user_badge_evidence.push({
      id: crypto.randomUUID(),
      user_badge_id: userBadge.id,
      user_id: params.userId,
      rule_evaluation_trace_json: params.ruleEvaluationTrace,
      supporting_entity_ids: params.supportingEntityIds,
      created_at: now,
    });

    const profile = state.profiles.find((p) => p.id === params.userId);
    if (profile && profile.show_badges && profile.profile_visibility !== "private") {
      state.feed_items.unshift({
        id: crypto.randomUUID(),
        actor_user_id: params.userId,
        feed_kind: "unlocked_badge",
        experience_id: null,
        user_badge_id: userBadge.id,
        goal_id: null,
        summary_json: {
          headline: `Unlocked Badge: ${def.title}`,
          subtext: params.publicAwardSummary,
          badgeSlug: def.slug,
        },
        visibility: profile.profile_visibility === "followers_only" ? "followers_only" : "public",
        created_at: now,
      });
    }

    state.notifications.unshift({
      id: crypto.randomUUID(),
      recipient_user_id: params.userId,
      actor_user_id: null,
      kind: "badge_unlocked",
      target_url: profile ? `/u/${profile.username}` : "/dashboard",
      payload_json: { badgeTitle: def.title, badgeSlug: def.slug },
      is_read: false,
      created_at: now,
    });

    this.writeState(state);
    return userBadge;
  }

  public async listOwnerBadgeEvidence(actorUserId: string): Promise<UserBadgeEvidenceRecord[]> {
    return this.readState().user_badge_evidence.filter((e) => e.user_id === actorUserId);
  }

  public async replaceUserLeaderboardSnapshots(
    userId: string,
    snapshots: Array<Omit<LeaderboardSnapshotRecord, "id" | "computed_at">>,
  ): Promise<void> {
    const state = this.readState();
    state.leaderboard_snapshots = state.leaderboard_snapshots.filter((s) => s.user_id !== userId);
    const now = new Date().toISOString();
    for (const snap of snapshots) {
      state.leaderboard_snapshots.push({
        ...snap,
        id: crypto.randomUUID(),
        computed_at: now,
      });
    }
    this.writeState(state);
  }

  public async queryLeaderboard(params: {
    boardType: LeaderboardSnapshotRecord["board_type"];
    goalCategory?: LeaderboardSnapshotRecord["goal_category"];
    windowKey?: LeaderboardSnapshotRecord["window_key"];
    friendsOnlyForUserId?: string | null;
  }) {
    const state = this.readState();
    const windowKey = params.windowKey ?? "year";
    const friendSet = params.friendsOnlyForUserId
      ? new Set([
          params.friendsOnlyForUserId,
          ...state.follows
            .filter((f) => f.follower_id === params.friendsOnlyForUserId)
            .map((f) => f.following_id),
        ])
      : null;

    const matching = state.leaderboard_snapshots
      .filter((s) => {
        if (s.board_type !== params.boardType) return false;
        if (s.window_key !== windowKey) return false;
        if (params.boardType === "goal_category" && s.goal_category !== (params.goalCategory ?? "fitness")) {
          return false;
        }
        if (friendSet && !friendSet.has(s.user_id)) return false;
        const profile = state.profiles.find((p) => p.id === s.user_id);
        if (!profile || !profile.leaderboard_opt_in || profile.profile_visibility === "private") {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.normalized_score - a.normalized_score);

    return matching.map((snapshot, index) => ({
      snapshot,
      profile: state.profiles.find((p) => p.id === snapshot.user_id)!,
      rank: index + 1,
    }));
  }

  public async createNotification(
    notification: Omit<NotificationRecord, "id" | "created_at" | "is_read">,
  ): Promise<void> {
    const state = this.readState();
    state.notifications.unshift({
      ...notification,
      id: crypto.randomUUID(),
      is_read: false,
      created_at: new Date().toISOString(),
    });
    this.writeState(state);
  }

  public async listNotifications(actorUserId: string): Promise<NotificationRecord[]> {
    return this.readState()
      .notifications.filter((n) => n.recipient_user_id === actorUserId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  public async markNotificationsRead(actorUserId: string, notificationIds?: string[]): Promise<void> {
    const state = this.readState();
    const idSet = notificationIds ? new Set(notificationIds) : null;
    for (const n of state.notifications) {
      if (n.recipient_user_id === actorUserId && (!idSet || idSet.has(n.id))) {
        n.is_read = true;
      }
    }
    this.writeState(state);
  }

  private resolveStoragePath(bucket: PrivateBucketId, key: string): string {
    const safeKey = key.replace(/[^a-zA-Z0-9._/-]/g, "_").replace(/\.\./g, "_").replace(/\//g, "__");
    return path.join(/* turbopackIgnore: true */ this.storageDir, bucket, safeKey);
  }

  public async putPrivateMedia(
    bucket: PrivateBucketId,
    key: string,
    bytes: Buffer,
    mimeType: string,
  ): Promise<void> {
    const filePath = this.resolveStoragePath(bucket, key);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, bytes);
    fs.writeFileSync(`${filePath}.meta.json`, JSON.stringify({ mimeType }), "utf8");
  }

  public async getPrivateMedia(
    bucket: PrivateBucketId,
    key: string,
  ): Promise<{ bytes: Buffer; mimeType: string } | null> {
    const filePath = this.resolveStoragePath(bucket, key);
    if (!fs.existsSync(filePath)) return null;
    const bytes = fs.readFileSync(filePath);
    let mimeType = "application/octet-stream";
    if (fs.existsSync(`${filePath}.meta.json`)) {
      try {
        const meta = JSON.parse(fs.readFileSync(`${filePath}.meta.json`, "utf8")) as { mimeType?: string };
        if (meta.mimeType) mimeType = meta.mimeType;
      } catch {
        // default fallback
      }
    }
    return { bytes, mimeType };
  }

  public async deletePrivateMedia(bucket: PrivateBucketId, key: string): Promise<void> {
    const filePath = this.resolveStoragePath(bucket, key);
    fs.rmSync(filePath, { force: true });
    fs.rmSync(`${filePath}.meta.json`, { force: true });
  }
}
