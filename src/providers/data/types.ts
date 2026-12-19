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

export type PrivateBucketId = "raw-uploads" | "character-refs" | "experience-media";

export interface AuthenticatedActor {
  userId: string;
  email: string;
  isDemoUser: boolean;
}

export interface DataProvider {
  readonly mode: "supabase" | "local_demo";

  // Auth & Account lifecycle
  registerAccount(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
  }): Promise<{ actor: AuthenticatedActor; profile: ProfileRecord; demoSessionToken?: string }>;
  authenticateAccount(input: {
    email: string;
    password: string;
  }): Promise<{ actor: AuthenticatedActor; profile: ProfileRecord; demoSessionToken?: string }>;
  deleteAccountAndAllData(actorUserId: string): Promise<void>;

  // Profiles
  getProfileById(userId: string): Promise<ProfileRecord | null>;
  getProfileByUsername(username: string): Promise<ProfileRecord | null>;
  listDiscoverableProfiles(viewerUserId: string | null, limit?: number): Promise<ProfileRecord[]>;
  updateProfile(userId: string, patch: Partial<ProfileRecord>): Promise<ProfileRecord>;

  // Analysis periods, documents & extracted records (strictly owner-scoped)
  createAnalysisPeriod(
    actorUserId: string,
    input: Pick<AnalysisPeriodRecord, "title" | "selected_start_date" | "selected_end_date" | "optional_goal_input">,
  ): Promise<AnalysisPeriodRecord>;
  listAnalysisPeriods(actorUserId: string): Promise<AnalysisPeriodRecord[]>;
  getAnalysisPeriodForOwner(actorUserId: string, periodId: string): Promise<AnalysisPeriodRecord>;
  updateAnalysisPeriod(
    actorUserId: string,
    periodId: string,
    patch: Partial<AnalysisPeriodRecord>,
  ): Promise<AnalysisPeriodRecord>;

  findSourceDocumentByHash(actorUserId: string, periodId: string, sha256: string): Promise<SourceDocumentRecord | null>;
  createSourceDocument(
    actorUserId: string,
    doc: Omit<SourceDocumentRecord, "id" | "created_at">,
  ): Promise<SourceDocumentRecord>;
  listSourceDocuments(actorUserId: string, periodId: string): Promise<SourceDocumentRecord[]>;

  insertExtractedRecords(
    actorUserId: string,
    periodId: string,
    records: Array<Omit<ExtractedRecord, "id" | "created_at">>,
  ): Promise<{ inserted: ExtractedRecord[]; skippedDuplicates: number }>;
  listExtractedRecords(actorUserId: string, periodId: string): Promise<ExtractedRecord[]>;

  // Processing jobs
  upsertProcessingJob(
    actorUserId: string,
    job: Omit<ProcessingJobRecord, "id" | "created_at" | "updated_at"> & { id?: string },
  ): Promise<ProcessingJobRecord>;
  listProcessingJobs(actorUserId: string, periodId?: string): Promise<ProcessingJobRecord[]>;

  // Replace & query period intelligence artifacts
  replacePeriodAnalysisArtifacts(
    actorUserId: string,
    periodId: string,
    payload: {
      events: Array<
        Omit<LifeEventRecord, "id" | "created_at"> & { supportingRecordIds: string[] }
      >;
      insights: Array<
        Omit<AIInsightRecord, "id" | "created_at"> & { supportingRecordIds: string[] }
      >;
      timeInvestments: Array<Omit<TimeInvestmentRecord, "id" | "created_at">>;
      entities: Array<Omit<MentionedEntityRecord, "id" | "created_at">>;
    },
  ): Promise<{
    events: LifeEventRecord[];
    insights: AIInsightRecord[];
    evidenceLinks: InsightEvidenceLinkRecord[];
    timeInvestments: TimeInvestmentRecord[];
    entities: MentionedEntityRecord[];
  }>;

  getPeriodIntelligenceBundle(
    actorUserId: string,
    periodId: string,
  ): Promise<{
    period: AnalysisPeriodRecord;
    documents: SourceDocumentRecord[];
    records: ExtractedRecord[];
    events: LifeEventRecord[];
    insights: AIInsightRecord[];
    evidenceLinks: InsightEvidenceLinkRecord[];
    timeInvestments: TimeInvestmentRecord[];
    entities: MentionedEntityRecord[];
  }>;

  // Ask Your Life chat threads & messages
  createChatThread(actorUserId: string, periodId: string | null, title: string): Promise<ChatThreadRecord>;
  listChatThreads(actorUserId: string, periodId?: string): Promise<ChatThreadRecord[]>;
  getChatThreadForOwner(actorUserId: string, threadId: string): Promise<ChatThreadRecord>;
  appendChatMessage(
    actorUserId: string,
    msg: Omit<ChatMessageRecord, "id" | "created_at">,
  ): Promise<ChatMessageRecord>;
  listChatMessages(actorUserId: string, threadId: string): Promise<ChatMessageRecord[]>;

  // Next Year Planner & Goals
  replacePlannerRecommendations(
    actorUserId: string,
    periodId: string,
    recs: Array<Omit<PlannerRecommendationRecord, "id" | "created_at">>,
  ): Promise<PlannerRecommendationRecord[]>;
  listPlannerRecommendations(actorUserId: string, periodId: string): Promise<PlannerRecommendationRecord[]>;
  toggleSaveRecommendation(
    actorUserId: string,
    recommendationId: string,
    isSaved: boolean,
  ): Promise<PlannerRecommendationRecord>;

  createGoal(actorUserId: string, goal: Omit<UserGoalRecord, "id" | "created_at" | "updated_at">): Promise<UserGoalRecord>;
  updateGoal(
    actorUserId: string,
    goalId: string,
    patch: Partial<UserGoalRecord>,
    checkinNote?: string,
  ): Promise<UserGoalRecord>;
  listOwnerGoals(actorUserId: string): Promise<UserGoalRecord[]>;
  listPublicGoalsForUser(targetUserId: string): Promise<UserGoalRecord[]>;
  listGoalCheckins(actorUserId: string): Promise<GoalCheckinRecord[]>;

  // Experiences (Life Games, Goal Quests, Illustrated Posts)
  createDraftGameExperience(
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
  ): Promise<{ experience: PublishedExperienceRecord; blueprint: GameBlueprintRecord }>;

  createDraftIllustratedPostExperience(
    actorUserId: string,
    params: {
      experience: Omit<PublishedExperienceRecord, "id" | "created_at" | "updated_at">;
      post: Omit<IllustratedPostRecord, "id" | "experience_id" | "created_at" | "updated_at">;
    },
  ): Promise<{ experience: PublishedExperienceRecord; post: IllustratedPostRecord }>;

  updateIllustratedPostForOwner(
    actorUserId: string,
    experienceId: string,
    patch: Partial<
      Pick<IllustratedPostRecord, "headline" | "caption" | "date_label" | "style_preset" | "attached_badge_ids">
    >,
  ): Promise<{ experience: PublishedExperienceRecord; post: IllustratedPostRecord }>;

  getExperienceById(experienceId: string): Promise<{
    experience: PublishedExperienceRecord;
    creator: ProfileRecord;
    blueprint: GameBlueprintRecord | null;
    post: IllustratedPostRecord | null;
  } | null>;

  getExperienceBySlug(slug: string): Promise<{
    experience: PublishedExperienceRecord;
    creator: ProfileRecord;
    blueprint: GameBlueprintRecord | null;
    post: IllustratedPostRecord | null;
  } | null>;

  listExperiencesForOwner(actorUserId: string): Promise<PublishedExperienceRecord[]>;
  listVisibleExperiencesForUser(
    targetUserId: string,
    viewerUserId: string | null,
  ): Promise<PublishedExperienceRecord[]>;
  listExplorePublicExperiences(
    filterType?: "life_game" | "goal_quest" | "illustrated_post",
    limit?: number,
  ): Promise<Array<{ experience: PublishedExperienceRecord; creator: ProfileRecord }>>;

  publishExperienceWithConsent(
    actorUserId: string,
    experienceId: string,
    visibility: "public" | "followers_only",
  ): Promise<PublishedExperienceRecord>;

  revokePublishedExperience(actorUserId: string, experienceId: string): Promise<PublishedExperienceRecord>;

  recordGamePlaySession(params: {
    experienceId: string;
    playerUserId: string | null;
    highestLevelReached: number;
    stagesCleared: number;
    completedGame: boolean;
  }): Promise<GamePlaySessionRecord>;
  listPlaySessionsForPlayer(userId: string): Promise<GamePlaySessionRecord[]>;
  listOwnerBlueprintEvidenceLinks(actorUserId: string, blueprintId: string): Promise<BlueprintEvidenceLinkRecord[]>;

  // Social Network, Reactions, Comments, Feed & Notifications
  isFollowing(followerId: string, followingId: string): Promise<boolean>;
  followUser(followerId: string, followingId: string): Promise<FollowRecord>;
  unfollowUser(followerId: string, followingId: string): Promise<void>;
  listFollowingIds(followerId: string): Promise<string[]>;

  listFeedItems(params: {
    viewerUserId: string | null;
    cursor?: string | null;
    limit?: number;
  }): Promise<{
    items: Array<{
      feedItem: FeedItemRecord;
      actor: ProfileRecord;
      experience: PublishedExperienceRecord | null;
    }>;
    nextCursor: string | null;
  }>;

  upsertReaction(
    actorUserId: string,
    experienceId: string,
    reactionKind: ExperienceReactionRecord["reaction_kind"],
  ): Promise<{ reactionsCount: number; viewerReaction: ExperienceReactionRecord["reaction_kind"] }>;
  listReactions(experienceId: string): Promise<ExperienceReactionRecord[]>;

  addComment(
    actorUserId: string,
    experienceId: string,
    body: string,
    parentCommentId?: string | null,
  ): Promise<{ comment: ExperienceCommentRecord; author: ProfileRecord }>;
  listComments(experienceId: string): Promise<Array<{ comment: ExperienceCommentRecord; author: ProfileRecord }>>;
  countDistinctCommunityTargetsHelped(userId: string): Promise<number>;

  // Gamification & Multi-Dimensional Leaderboards
  listBadgeDefinitions(): Promise<BadgeDefinitionRecord[]>;
  listUserBadges(
    targetUserId: string,
    viewerUserId: string | null,
  ): Promise<Array<{ userBadge: UserBadgeRecord; definition: BadgeDefinitionRecord }>>;
  awardBadgeIfNew(params: {
    userId: string;
    badgeId: string;
    publicAwardSummary: string;
    ruleEvaluationTrace: Record<string, unknown>;
    supportingEntityIds: string[];
  }): Promise<UserBadgeRecord | null>;
  listOwnerBadgeEvidence(actorUserId: string): Promise<UserBadgeEvidenceRecord[]>;

  replaceUserLeaderboardSnapshots(
    userId: string,
    snapshots: Array<Omit<LeaderboardSnapshotRecord, "id" | "computed_at">>,
  ): Promise<void>;
  queryLeaderboard(params: {
    boardType: LeaderboardSnapshotRecord["board_type"];
    goalCategory?: LeaderboardSnapshotRecord["goal_category"];
    windowKey?: LeaderboardSnapshotRecord["window_key"];
    friendsOnlyForUserId?: string | null;
  }): Promise<Array<{ snapshot: LeaderboardSnapshotRecord; profile: ProfileRecord; rank: number }>>;

  // Notifications
  createNotification(notification: Omit<NotificationRecord, "id" | "created_at" | "is_read">): Promise<void>;
  listNotifications(actorUserId: string): Promise<NotificationRecord[]>;
  markNotificationsRead(actorUserId: string, notificationIds?: string[]): Promise<void>;

  // Controlled Private Storage (Buckets: raw-uploads, character-refs, experience-media)
  putPrivateMedia(bucket: PrivateBucketId, key: string, bytes: Buffer, mimeType: string): Promise<void>;
  getPrivateMedia(bucket: PrivateBucketId, key: string): Promise<{ bytes: Buffer; mimeType: string } | null>;
  deletePrivateMedia(bucket: PrivateBucketId, key: string): Promise<void>;
}
