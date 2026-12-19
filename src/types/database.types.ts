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

type MappedRow<T> = { [K in keyof T]: T[K] };
type MappedPartial<T> = { [K in keyof T]?: T[K] };

type TableSpec<Row> = {
  Row: MappedRow<Row>;
  Insert: MappedPartial<Row>;
  Update: MappedPartial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: TableSpec<ProfileRecord>;
      analysis_periods: TableSpec<AnalysisPeriodRecord>;
      source_documents: TableSpec<SourceDocumentRecord>;
      extracted_records: TableSpec<ExtractedRecord>;
      processing_jobs: TableSpec<ProcessingJobRecord>;
      life_events: TableSpec<LifeEventRecord>;
      ai_insights: TableSpec<AIInsightRecord>;
      insight_evidence_links: TableSpec<InsightEvidenceLinkRecord>;
      time_investments: TableSpec<TimeInvestmentRecord>;
      mentioned_entities: TableSpec<MentionedEntityRecord>;
      chat_threads: TableSpec<ChatThreadRecord>;
      chat_messages: TableSpec<ChatMessageRecord>;
      planner_recommendations: TableSpec<PlannerRecommendationRecord>;
      user_goals: TableSpec<UserGoalRecord>;
      goal_checkins: TableSpec<GoalCheckinRecord>;
      published_experiences: TableSpec<PublishedExperienceRecord>;
      game_blueprints: TableSpec<GameBlueprintRecord>;
      blueprint_evidence_links: TableSpec<BlueprintEvidenceLinkRecord>;
      game_play_sessions: TableSpec<GamePlaySessionRecord>;
      illustrated_posts: TableSpec<IllustratedPostRecord>;
      follows: TableSpec<FollowRecord>;
      badge_definitions: TableSpec<BadgeDefinitionRecord>;
      user_badges: TableSpec<UserBadgeRecord>;
      user_badge_evidence: TableSpec<UserBadgeEvidenceRecord>;
      feed_items: TableSpec<FeedItemRecord>;
      experience_reactions: TableSpec<ExperienceReactionRecord>;
      experience_comments: TableSpec<ExperienceCommentRecord>;
      leaderboard_snapshots: TableSpec<LeaderboardSnapshotRecord>;
      notifications: TableSpec<NotificationRecord>;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_follower_of: {
        Args: { target_user_id: string };
        Returns: boolean;
      };
      can_view_profile: {
        Args: { target_user_id: string };
        Returns: boolean;
      };
      can_view_experience: {
        Args: { target_experience_id: string };
        Returns: boolean;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
