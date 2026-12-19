import {
  AuthenticationError,
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { enumerateDaysInclusive } from "@/modules/extraction/date-coverage";
import { DEFAULT_CHARACTER_IDENTITY } from "@/providers/data/seed-data";
import type { AuthenticatedActor, DataProvider, PrivateBucketId } from "@/providers/data/types";
import {
  createSupabaseServiceRoleClient,
  createSupabaseSsrClient,
} from "@/providers/supabase/clients";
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

/**
 * Production Supabase PostgreSQL + Auth + Private Storage implementation of `DataProvider`.
 * Operates under RLS using the SSR user session client, using service-role strictly for
 * controlled private media delivery after application & RLS visibility checks pass, and account deletion.
 */
export class SupabaseDataProvider implements DataProvider {
  public readonly mode = "supabase" as const;

  public async registerAccount(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
  }): Promise<{ actor: AuthenticatedActor; profile: ProfileRecord }> {
    const supabase = await createSupabaseSsrClient();
    const existingUsername = await supabase
      .from("profiles")
      .select("id")
      .eq("username", input.username)
      .maybeSingle();
    if (existingUsername.data) {
      throw new ConflictError("That username is already taken.");
    }

    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
    });
    if (error || !data.user) {
      throw new ValidationError(error?.message ?? "Unable to register Supabase account.");
    }

    const profileInsert: Partial<ProfileRecord> = {
      id: data.user.id,
      username: input.username,
      display_name: input.displayName,
      bio: "",
      character_identity_json: DEFAULT_CHARACTER_IDENTITY,
      profile_visibility: "public",
      leaderboard_opt_in: false,
      show_progress_stats: false,
      show_badges: true,
    };

    const { data: profile, error: profErr } = await supabase
      .from("profiles")
      .insert(profileInsert)
      .select("*")
      .single();

    if (profErr || !profile) {
      throw new ValidationError(profErr?.message ?? "Failed to initialize profile.");
    }

    return {
      actor: { userId: data.user.id, email: data.user.email ?? input.email, isDemoUser: false },
      profile: profile as ProfileRecord,
    };
  }

  public async authenticateAccount(input: {
    email: string;
    password: string;
  }): Promise<{ actor: AuthenticatedActor; profile: ProfileRecord }> {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    if (error || !data.user) {
      throw new AuthenticationError(error?.message ?? "Invalid email or password.");
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", data.user.id)
      .single();
    if (!profile) {
      throw new NotFoundError("Profile record not found for authenticated user.");
    }
    return {
      actor: { userId: data.user.id, email: data.user.email ?? input.email, isDemoUser: false },
      profile: profile as ProfileRecord,
    };
  }

  public async deleteAccountAndAllData(actorUserId: string): Promise<void> {
    const admin = createSupabaseServiceRoleClient();
    for (const bucket of ["raw-uploads", "character-refs", "experience-media"] as const) {
      const { data: files } = await admin.storage.from(bucket).list(actorUserId);
      if (files && files.length > 0) {
        await admin.storage
          .from(bucket)
          .remove(files.map((f) => `${actorUserId}/${f.name}`));
      }
    }
    const { error } = await admin.auth.admin.deleteUser(actorUserId);
    if (error) {
      throw new ValidationError(error.message);
    }
  }

  public async getProfileById(userId: string): Promise<ProfileRecord | null> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    return (data as ProfileRecord | null) ?? null;
  }

  public async getProfileByUsername(username: string): Promise<ProfileRecord | null> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("profiles").select("*").ilike("username", username).maybeSingle();
    return (data as ProfileRecord | null) ?? null;
  }

  public async listDiscoverableProfiles(_viewerUserId: string | null, limit = 24): Promise<ProfileRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("profiles").select("*").limit(limit);
    return (data as ProfileRecord[] | null) ?? [];
  }

  public async updateProfile(userId: string, patch: Partial<ProfileRecord>): Promise<ProfileRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", userId)
      .select("*")
      .single();
    if (error || !data) throw new AuthorizationError(error?.message ?? "Unable to update profile.");
    if (patch.leaderboard_opt_in === false) {
      await supabase.from("leaderboard_snapshots").delete().eq("user_id", userId);
    }
    return data as ProfileRecord;
  }

  public async createAnalysisPeriod(
    actorUserId: string,
    input: Pick<AnalysisPeriodRecord, "title" | "selected_start_date" | "selected_end_date" | "optional_goal_input">,
  ): Promise<AnalysisPeriodRecord> {
    const supabase = await createSupabaseSsrClient();
    const selectedDays = enumerateDaysInclusive(input.selected_start_date, input.selected_end_date).length;
    const { data, error } = await supabase
      .from("analysis_periods")
      .insert({
        user_id: actorUserId,
        title: input.title,
        selected_start_date: input.selected_start_date,
        selected_end_date: input.selected_end_date,
        selected_days_count: selectedDays,
        optional_goal_input: input.optional_goal_input,
      })
      .select("*")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Failed to create analysis period.");
    return data as AnalysisPeriodRecord;
  }

  public async listAnalysisPeriods(actorUserId: string): Promise<AnalysisPeriodRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("analysis_periods")
      .select("*")
      .eq("user_id", actorUserId)
      .order("created_at", { ascending: false });
    return (data as AnalysisPeriodRecord[] | null) ?? [];
  }

  public async getAnalysisPeriodForOwner(actorUserId: string, periodId: string): Promise<AnalysisPeriodRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("analysis_periods")
      .select("*")
      .eq("id", periodId)
      .maybeSingle();
    if (!data) throw new NotFoundError("Analysis period not found.");
    const row = data as AnalysisPeriodRecord;
    if (row.user_id !== actorUserId) throw new AuthorizationError();
    return row;
  }

  public async updateAnalysisPeriod(
    actorUserId: string,
    periodId: string,
    patch: Partial<AnalysisPeriodRecord>,
  ): Promise<AnalysisPeriodRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("analysis_periods")
      .update(patch)
      .eq("id", periodId)
      .eq("user_id", actorUserId)
      .select("*")
      .single();
    if (error || !data) throw new AuthorizationError(error?.message ?? "Unable to update analysis period.");
    return data as AnalysisPeriodRecord;
  }

  public async findSourceDocumentByHash(
    actorUserId: string,
    periodId: string,
    sha256: string,
  ): Promise<SourceDocumentRecord | null> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("source_documents")
      .select("*")
      .eq("period_id", periodId)
      .eq("user_id", actorUserId)
      .eq("content_sha256", sha256)
      .maybeSingle();
    return (data as SourceDocumentRecord | null) ?? null;
  }

  public async createSourceDocument(
    actorUserId: string,
    doc: Omit<SourceDocumentRecord, "id" | "created_at">,
  ): Promise<SourceDocumentRecord> {
    await this.getAnalysisPeriodForOwner(actorUserId, doc.period_id);
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase.from("source_documents").insert(doc).select("*").single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to store source document.");
    return data as SourceDocumentRecord;
  }

  public async listSourceDocuments(actorUserId: string, periodId: string): Promise<SourceDocumentRecord[]> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("source_documents")
      .select("*")
      .eq("period_id", periodId)
      .eq("user_id", actorUserId);
    return (data as SourceDocumentRecord[] | null) ?? [];
  }

  public async insertExtractedRecords(
    actorUserId: string,
    periodId: string,
    records: Array<Omit<ExtractedRecord, "id" | "created_at">>,
  ): Promise<{ inserted: ExtractedRecord[]; skippedDuplicates: number }> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    if (records.length === 0) return { inserted: [], skippedDuplicates: 0 };
    const supabase = await createSupabaseSsrClient();
    const { data: existing } = await supabase
      .from("extracted_records")
      .select("record_hash")
      .eq("period_id", periodId)
      .eq("user_id", actorUserId);
    const existingSet = new Set((existing ?? []).map((r) => (r as { record_hash: string }).record_hash));
    const fresh = records.filter((r) => !existingSet.has(r.record_hash));
    const skippedDuplicates = records.length - fresh.length;
    if (fresh.length === 0) return { inserted: [], skippedDuplicates };

    const { data, error } = await supabase.from("extracted_records").insert(fresh).select("*");
    if (error) throw new ValidationError(error.message);
    return { inserted: (data as ExtractedRecord[] | null) ?? [], skippedDuplicates };
  }

  public async listExtractedRecords(actorUserId: string, periodId: string): Promise<ExtractedRecord[]> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("extracted_records")
      .select("*")
      .eq("period_id", periodId)
      .eq("user_id", actorUserId)
      .order("occurred_on", { ascending: true });
    return (data as ExtractedRecord[] | null) ?? [];
  }

  public async upsertProcessingJob(
    actorUserId: string,
    job: Omit<ProcessingJobRecord, "id" | "created_at" | "updated_at"> & { id?: string },
  ): Promise<ProcessingJobRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("processing_jobs")
      .upsert({ ...job, user_id: actorUserId }, { onConflict: "idempotency_key" })
      .select("*")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to update processing job.");
    return data as ProcessingJobRecord;
  }

  public async listProcessingJobs(actorUserId: string, periodId?: string): Promise<ProcessingJobRecord[]> {
    const supabase = await createSupabaseSsrClient();
    let q = supabase.from("processing_jobs").select("*").eq("user_id", actorUserId);
    if (periodId) q = q.eq("period_id", periodId);
    const { data } = await q.order("created_at", { ascending: false });
    return (data as ProcessingJobRecord[] | null) ?? [];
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
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    const supabase = await createSupabaseSsrClient();
    const records = await this.listExtractedRecords(actorUserId, periodId);
    const recMap = new Map(records.map((r) => [r.id, r]));

    await supabase.from("insight_evidence_links").delete().eq("period_id", periodId).eq("user_id", actorUserId);
    await supabase.from("life_events").delete().eq("period_id", periodId).eq("user_id", actorUserId);
    await supabase.from("ai_insights").delete().eq("period_id", periodId).eq("user_id", actorUserId);
    await supabase.from("time_investments").delete().eq("period_id", periodId).eq("user_id", actorUserId);
    await supabase.from("mentioned_entities").delete().eq("period_id", periodId).eq("user_id", actorUserId);

    const events: LifeEventRecord[] = [];
    const insights: AIInsightRecord[] = [];
    const linkDrafts: Array<Omit<InsightEvidenceLinkRecord, "id" | "created_at">> = [];

    for (const evDraft of payload.events) {
      const { supportingRecordIds, ...row } = evDraft;
      const { data } = await supabase.from("life_events").insert(row).select("*").single();
      if (data) {
        const ev = data as LifeEventRecord;
        events.push(ev);
        for (const rid of supportingRecordIds) {
          const rec = recMap.get(rid);
          if (rec) {
            linkDrafts.push({
              user_id: actorUserId,
              period_id: periodId,
              insight_id: null,
              life_event_id: ev.id,
              extracted_record_id: rec.id,
              source_document_id: rec.source_document_id,
              evidence_quote: rec.normalized_text.slice(0, 280),
              rationale: `Supports ${ev.event_kind}`,
            });
          }
        }
      }
    }

    for (const insDraft of payload.insights) {
      const { supportingRecordIds, ...row } = insDraft;
      const { data } = await supabase.from("ai_insights").insert(row).select("*").single();
      if (data) {
        const ins = data as AIInsightRecord;
        insights.push(ins);
        for (const rid of supportingRecordIds) {
          const rec = recMap.get(rid);
          if (rec) {
            linkDrafts.push({
              user_id: actorUserId,
              period_id: periodId,
              insight_id: ins.id,
              life_event_id: null,
              extracted_record_id: rec.id,
              source_document_id: rec.source_document_id,
              evidence_quote: rec.normalized_text.slice(0, 280),
              rationale: `Supports ${ins.slot_key}`,
            });
          }
        }
      }
    }

    const { data: linkRows } =
      linkDrafts.length > 0
        ? await supabase.from("insight_evidence_links").insert(linkDrafts).select("*")
        : { data: [] };

    const { data: tiRows } =
      payload.timeInvestments.length > 0
        ? await supabase.from("time_investments").insert(payload.timeInvestments).select("*")
        : { data: [] };

    const { data: entRows } =
      payload.entities.length > 0
        ? await supabase.from("mentioned_entities").insert(payload.entities).select("*")
        : { data: [] };

    return {
      events,
      insights,
      evidenceLinks: (linkRows as InsightEvidenceLinkRecord[] | null) ?? [],
      timeInvestments: (tiRows as TimeInvestmentRecord[] | null) ?? [],
      entities: (entRows as MentionedEntityRecord[] | null) ?? [],
    };
  }

  public async getPeriodIntelligenceBundle(actorUserId: string, periodId: string) {
    const period = await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    const supabase = await createSupabaseSsrClient();
    const [docs, recs, evs, ins, links, tis, ents] = await Promise.all([
      this.listSourceDocuments(actorUserId, periodId),
      this.listExtractedRecords(actorUserId, periodId),
      supabase.from("life_events").select("*").eq("period_id", periodId).eq("user_id", actorUserId),
      supabase.from("ai_insights").select("*").eq("period_id", periodId).eq("user_id", actorUserId),
      supabase.from("insight_evidence_links").select("*").eq("period_id", periodId).eq("user_id", actorUserId),
      supabase.from("time_investments").select("*").eq("period_id", periodId).eq("user_id", actorUserId),
      supabase.from("mentioned_entities").select("*").eq("period_id", periodId).eq("user_id", actorUserId),
    ]);

    return {
      period,
      documents: docs,
      records: recs,
      events: (evs.data as LifeEventRecord[] | null) ?? [],
      insights: (ins.data as AIInsightRecord[] | null) ?? [],
      evidenceLinks: (links.data as InsightEvidenceLinkRecord[] | null) ?? [],
      timeInvestments: (tis.data as TimeInvestmentRecord[] | null) ?? [],
      entities: (ents.data as MentionedEntityRecord[] | null) ?? [],
    };
  }

  public async createChatThread(
    actorUserId: string,
    periodId: string | null,
    title: string,
  ): Promise<ChatThreadRecord> {
    if (periodId) await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("chat_threads")
      .insert({ user_id: actorUserId, period_id: periodId, title })
      .select("*")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to create chat thread.");
    return data as ChatThreadRecord;
  }

  public async listChatThreads(actorUserId: string, periodId?: string): Promise<ChatThreadRecord[]> {
    const supabase = await createSupabaseSsrClient();
    let q = supabase.from("chat_threads").select("*").eq("user_id", actorUserId);
    if (periodId) q = q.eq("period_id", periodId);
    const { data } = await q.order("updated_at", { ascending: false });
    return (data as ChatThreadRecord[] | null) ?? [];
  }

  public async getChatThreadForOwner(actorUserId: string, threadId: string): Promise<ChatThreadRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("chat_threads").select("*").eq("id", threadId).maybeSingle();
    if (!data) throw new NotFoundError("Chat thread not found.");
    const row = data as ChatThreadRecord;
    if (row.user_id !== actorUserId) throw new AuthorizationError();
    return row;
  }

  public async appendChatMessage(
    actorUserId: string,
    msg: Omit<ChatMessageRecord, "id" | "created_at">,
  ): Promise<ChatMessageRecord> {
    await this.getChatThreadForOwner(actorUserId, msg.thread_id);
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase.from("chat_messages").insert(msg).select("*").single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to save chat message.");
    return data as ChatMessageRecord;
  }

  public async listChatMessages(actorUserId: string, threadId: string): Promise<ChatMessageRecord[]> {
    await this.getChatThreadForOwner(actorUserId, threadId);
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("thread_id", threadId)
      .eq("user_id", actorUserId)
      .order("created_at", { ascending: true });
    return (data as ChatMessageRecord[] | null) ?? [];
  }

  public async replacePlannerRecommendations(
    actorUserId: string,
    periodId: string,
    recs: Array<Omit<PlannerRecommendationRecord, "id" | "created_at">>,
  ): Promise<PlannerRecommendationRecord[]> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    const supabase = await createSupabaseSsrClient();
    await supabase.from("planner_recommendations").delete().eq("period_id", periodId).eq("user_id", actorUserId);
    if (recs.length === 0) return [];
    const { data, error } = await supabase.from("planner_recommendations").insert(recs).select("*");
    if (error) throw new ValidationError(error.message);
    return (data as PlannerRecommendationRecord[] | null) ?? [];
  }

  public async listPlannerRecommendations(
    actorUserId: string,
    periodId: string,
  ): Promise<PlannerRecommendationRecord[]> {
    await this.getAnalysisPeriodForOwner(actorUserId, periodId);
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("planner_recommendations")
      .select("*")
      .eq("period_id", periodId)
      .eq("user_id", actorUserId);
    return (data as PlannerRecommendationRecord[] | null) ?? [];
  }

  public async toggleSaveRecommendation(
    actorUserId: string,
    recommendationId: string,
    isSaved: boolean,
  ): Promise<PlannerRecommendationRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("planner_recommendations")
      .update({ is_saved: isSaved })
      .eq("id", recommendationId)
      .eq("user_id", actorUserId)
      .select("*")
      .single();
    if (error || !data) throw new AuthorizationError(error?.message ?? "Recommendation not found.");
    return data as PlannerRecommendationRecord;
  }

  public async createGoal(
    actorUserId: string,
    goal: Omit<UserGoalRecord, "id" | "created_at" | "updated_at">,
  ): Promise<UserGoalRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("user_goals")
      .insert({ ...goal, user_id: actorUserId })
      .select("*")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to create goal.");
    return data as UserGoalRecord;
  }

  public async updateGoal(
    actorUserId: string,
    goalId: string,
    patch: Partial<UserGoalRecord>,
    checkinNote?: string,
  ): Promise<UserGoalRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data: current } = await supabase
      .from("user_goals")
      .select("*")
      .eq("id", goalId)
      .eq("user_id", actorUserId)
      .maybeSingle();
    if (!current) throw new AuthorizationError("Goal not found.");
    const prev = current as UserGoalRecord;
    const nextProgress = patch.status === "completed" ? 100 : (patch.progress_pct ?? prev.progress_pct);

    const { data, error } = await supabase
      .from("user_goals")
      .update({ ...patch, progress_pct: nextProgress })
      .eq("id", goalId)
      .eq("user_id", actorUserId)
      .select("*")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to update goal.");

    if (nextProgress !== prev.progress_pct || checkinNote) {
      await supabase.from("goal_checkins").insert({
        goal_id: goalId,
        user_id: actorUserId,
        progress_pct_before: prev.progress_pct,
        progress_pct_after: nextProgress,
        note: checkinNote ?? "",
      });
    }
    return data as UserGoalRecord;
  }

  public async listOwnerGoals(actorUserId: string): Promise<UserGoalRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("user_goals")
      .select("*")
      .eq("user_id", actorUserId)
      .order("created_at", { ascending: false });
    return (data as UserGoalRecord[] | null) ?? [];
  }

  public async listPublicGoalsForUser(targetUserId: string): Promise<UserGoalRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("user_goals")
      .select("*")
      .eq("user_id", targetUserId)
      .eq("is_public", true);
    return (data as UserGoalRecord[] | null) ?? [];
  }

  public async listGoalCheckins(actorUserId: string): Promise<GoalCheckinRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("goal_checkins").select("*").eq("user_id", actorUserId);
    return (data as GoalCheckinRecord[] | null) ?? [];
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
  ) {
    const supabase = await createSupabaseSsrClient();
    const { data: expData, error: expErr } = await supabase
      .from("published_experiences")
      .insert({ ...params.experience, user_id: actorUserId })
      .select("*")
      .single();
    if (expErr || !expData) throw new ValidationError(expErr?.message ?? "Failed to create draft experience.");
    const experience = expData as PublishedExperienceRecord;

    const { data: bpData, error: bpErr } = await supabase
      .from("game_blueprints")
      .insert({ ...params.blueprint, experience_id: experience.id, user_id: actorUserId })
      .select("*")
      .single();
    if (bpErr || !bpData) throw new ValidationError(bpErr?.message ?? "Failed to save game blueprint.");
    const blueprint = bpData as GameBlueprintRecord;

    if (params.evidenceLinks.length > 0) {
      await supabase.from("blueprint_evidence_links").insert(
        params.evidenceLinks.map((l) => ({
          blueprint_id: blueprint.id,
          user_id: actorUserId,
          blueprint_node_id: l.blueprintNodeId,
          life_event_id: l.lifeEventId,
          extracted_record_id: l.extractedRecordId,
        })),
      );
    }
    return { experience, blueprint };
  }

  public async createDraftIllustratedPostExperience(
    actorUserId: string,
    params: {
      experience: Omit<PublishedExperienceRecord, "id" | "created_at" | "updated_at">;
      post: Omit<IllustratedPostRecord, "id" | "experience_id" | "created_at" | "updated_at">;
    },
  ) {
    const supabase = await createSupabaseSsrClient();
    const { data: expData, error: expErr } = await supabase
      .from("published_experiences")
      .insert({ ...params.experience, user_id: actorUserId })
      .select("*")
      .single();
    if (expErr || !expData) throw new ValidationError(expErr?.message ?? "Failed to create draft post.");
    const experience = expData as PublishedExperienceRecord;

    const { data: postData, error: postErr } = await supabase
      .from("illustrated_posts")
      .insert({ ...params.post, experience_id: experience.id, user_id: actorUserId })
      .select("*")
      .single();
    if (postErr || !postData) throw new ValidationError(postErr?.message ?? "Failed to save illustrated post.");
    return { experience, post: postData as IllustratedPostRecord };
  }

  public async updateIllustratedPostForOwner(
    actorUserId: string,
    experienceId: string,
    patch: Partial<
      Pick<IllustratedPostRecord, "headline" | "caption" | "date_label" | "style_preset" | "attached_badge_ids">
    >,
  ) {
    const supabase = await createSupabaseSsrClient();
    const { data: postData, error: postErr } = await supabase
      .from("illustrated_posts")
      .update(patch)
      .eq("experience_id", experienceId)
      .eq("user_id", actorUserId)
      .select("*")
      .single();
    if (postErr || !postData) throw new AuthorizationError(postErr?.message ?? "Unable to update post.");

    const expPatch: Partial<PublishedExperienceRecord> = {};
    if (patch.headline) expPatch.title = patch.headline;
    if (patch.caption !== undefined) expPatch.short_description = patch.caption.slice(0, 480);
    if (patch.date_label) expPatch.date_range_label = patch.date_label;

    const { data: expData, error: expErr } = await supabase
      .from("published_experiences")
      .update(expPatch)
      .eq("id", experienceId)
      .eq("user_id", actorUserId)
      .select("*")
      .single();
    if (expErr || !expData) throw new AuthorizationError(expErr?.message ?? "Unable to update experience.");

    return {
      experience: expData as PublishedExperienceRecord,
      post: postData as IllustratedPostRecord,
    };
  }

  public async getExperienceById(experienceId: string) {
    const supabase = await createSupabaseSsrClient();
    const { data: exp } = await supabase
      .from("published_experiences")
      .select("*")
      .eq("id", experienceId)
      .maybeSingle();
    if (!exp) return null;
    const experience = exp as PublishedExperienceRecord;
    const [creatorRes, bpRes, postRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", experience.user_id).maybeSingle(),
      supabase.from("game_blueprints").select("*").eq("experience_id", experience.id).maybeSingle(),
      supabase.from("illustrated_posts").select("*").eq("experience_id", experience.id).maybeSingle(),
    ]);
    if (!creatorRes.data) return null;
    return {
      experience,
      creator: creatorRes.data as ProfileRecord,
      blueprint: (bpRes.data as GameBlueprintRecord | null) ?? null,
      post: (postRes.data as IllustratedPostRecord | null) ?? null,
    };
  }

  public async getExperienceBySlug(slug: string) {
    const supabase = await createSupabaseSsrClient();
    const { data: exp } = await supabase
      .from("published_experiences")
      .select("id")
      .eq("public_slug", slug)
      .maybeSingle();
    if (!exp) return null;
    return this.getExperienceById((exp as { id: string }).id);
  }

  public async listExperiencesForOwner(actorUserId: string): Promise<PublishedExperienceRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("published_experiences")
      .select("*")
      .eq("user_id", actorUserId)
      .order("created_at", { ascending: false });
    return (data as PublishedExperienceRecord[] | null) ?? [];
  }

  public async listVisibleExperiencesForUser(targetUserId: string): Promise<PublishedExperienceRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("published_experiences")
      .select("*")
      .eq("user_id", targetUserId)
      .order("published_at", { ascending: false });
    return (data as PublishedExperienceRecord[] | null) ?? [];
  }

  public async listExplorePublicExperiences(
    filterType?: "life_game" | "goal_quest" | "illustrated_post",
    limit = 24,
  ): Promise<Array<{ experience: PublishedExperienceRecord; creator: ProfileRecord }>> {
    const supabase = await createSupabaseSsrClient();
    let q = supabase.from("published_experiences").select("*").eq("visibility", "public").is("revoked_at", null);
    if (filterType) q = q.eq("experience_type", filterType);
    const { data } = await q.order("published_at", { ascending: false }).limit(limit);
    const exps = (data as PublishedExperienceRecord[] | null) ?? [];
    const results: Array<{ experience: PublishedExperienceRecord; creator: ProfileRecord }> = [];
    for (const experience of exps) {
      const creator = await this.getProfileById(experience.user_id);
      if (creator) results.push({ experience, creator });
    }
    return results;
  }

  public async publishExperienceWithConsent(
    actorUserId: string,
    experienceId: string,
    visibility: "public" | "followers_only",
  ): Promise<PublishedExperienceRecord> {
    const supabase = await createSupabaseSsrClient();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("published_experiences")
      .update({
        visibility,
        published_consent_at: now,
        published_at: now,
        revoked_at: null,
      })
      .eq("id", experienceId)
      .eq("user_id", actorUserId)
      .select("*")
      .single();
    if (error || !data) throw new AuthorizationError(error?.message ?? "Unable to publish experience.");
    const exp = data as PublishedExperienceRecord;

    const feedKind: FeedItemRecord["feed_kind"] =
      exp.experience_type === "life_game"
        ? "published_life_game"
        : exp.experience_type === "goal_quest"
          ? "published_goal_quest"
          : "published_illustrated_post";

    await supabase.from("feed_items").insert({
      actor_user_id: actorUserId,
      feed_kind: feedKind,
      experience_id: exp.id,
      summary_json: {
        headline: exp.title,
        subtext: exp.short_description,
        experienceSlug: exp.public_slug,
        experienceType: exp.experience_type,
      },
      visibility,
    });
    return exp;
  }

  public async revokePublishedExperience(
    actorUserId: string,
    experienceId: string,
  ): Promise<PublishedExperienceRecord> {
    const supabase = await createSupabaseSsrClient();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("published_experiences")
      .update({ visibility: "revoked", revoked_at: now })
      .eq("id", experienceId)
      .eq("user_id", actorUserId)
      .select("*")
      .single();
    if (error || !data) throw new AuthorizationError(error?.message ?? "Unable to revoke experience.");
    await supabase.from("feed_items").delete().eq("experience_id", experienceId).eq("actor_user_id", actorUserId);
    return data as PublishedExperienceRecord;
  }

  public async recordGamePlaySession(params: {
    experienceId: string;
    playerUserId: string | null;
    highestLevelReached: number;
    stagesCleared: number;
    completedGame: boolean;
  }): Promise<GamePlaySessionRecord> {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("game_play_sessions")
      .insert({
        experience_id: params.experienceId,
        player_user_id: params.playerUserId,
        highest_level_reached: params.highestLevelReached,
        stages_cleared: params.stagesCleared,
        completed_game: params.completedGame,
        completed_at: params.completedGame ? new Date().toISOString() : null,
      })
      .select("*")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to record game session.");
    return data as GamePlaySessionRecord;
  }

  public async listPlaySessionsForPlayer(userId: string): Promise<GamePlaySessionRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("game_play_sessions").select("*").eq("player_user_id", userId);
    return (data as GamePlaySessionRecord[] | null) ?? [];
  }

  public async listOwnerBlueprintEvidenceLinks(
    actorUserId: string,
    blueprintId: string,
  ): Promise<BlueprintEvidenceLinkRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("blueprint_evidence_links")
      .select("*")
      .eq("blueprint_id", blueprintId)
      .eq("user_id", actorUserId);
    return (data as BlueprintEvidenceLinkRecord[] | null) ?? [];
  }

  public async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("follows")
      .select("follower_id")
      .eq("follower_id", followerId)
      .eq("following_id", followingId)
      .maybeSingle();
    return Boolean(data);
  }

  public async followUser(followerId: string, followingId: string): Promise<FollowRecord> {
    if (followerId === followingId) throw new ConflictError("You cannot follow yourself.");
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("follows")
      .upsert({ follower_id: followerId, following_id: followingId })
      .select("*")
      .single();
    if (error || !data) throw new ValidationError(error?.message ?? "Unable to follow user.");
    return data as FollowRecord;
  }

  public async unfollowUser(followerId: string, followingId: string): Promise<void> {
    const supabase = await createSupabaseSsrClient();
    await supabase.from("follows").delete().eq("follower_id", followerId).eq("following_id", followingId);
  }

  public async listFollowingIds(followerId: string): Promise<string[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("follows").select("following_id").eq("follower_id", followerId);
    return ((data as Array<{ following_id: string }> | null) ?? []).map((r) => r.following_id);
  }

  public async listFeedItems(params: {
    viewerUserId: string | null;
    cursor?: string | null;
    limit?: number;
  }) {
    const supabase = await createSupabaseSsrClient();
    const limit = Math.min(30, Math.max(1, params.limit ?? 12));
    let q = supabase.from("feed_items").select("*").order("created_at", { ascending: false }).limit(limit + 1);
    if (params.cursor) q = q.lt("created_at", params.cursor);
    const { data } = await q;
    const rows = (data as FeedItemRecord[] | null) ?? [];
    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? (page[page.length - 1]?.created_at ?? null) : null;

    const items: Array<{
      feedItem: FeedItemRecord;
      actor: ProfileRecord;
      experience: PublishedExperienceRecord | null;
    }> = [];
    for (const feedItem of page) {
      const actor = await this.getProfileById(feedItem.actor_user_id);
      if (!actor) continue;
      const exp = feedItem.experience_id ? (await this.getExperienceById(feedItem.experience_id))?.experience ?? null : null;
      items.push({ feedItem, actor, experience: exp });
    }
    return { items, nextCursor };
  }

  public async upsertReaction(
    actorUserId: string,
    experienceId: string,
    reactionKind: ExperienceReactionRecord["reaction_kind"],
  ) {
    const supabase = await createSupabaseSsrClient();
    const { error } = await supabase.from("experience_reactions").upsert(
      {
        experience_id: experienceId,
        user_id: actorUserId,
        reaction_kind: reactionKind,
      },
      { onConflict: "experience_id,user_id" },
    );
    if (error) throw new AuthorizationError(error.message);
    const { count } = await supabase
      .from("experience_reactions")
      .select("*", { count: "exact", head: true })
      .eq("experience_id", experienceId);
    return { reactionsCount: count ?? 1, viewerReaction: reactionKind };
  }

  public async listReactions(experienceId: string): Promise<ExperienceReactionRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("experience_reactions").select("*").eq("experience_id", experienceId);
    return (data as ExperienceReactionRecord[] | null) ?? [];
  }

  public async addComment(
    actorUserId: string,
    experienceId: string,
    body: string,
    parentCommentId: string | null = null,
  ) {
    const supabase = await createSupabaseSsrClient();
    const { data, error } = await supabase
      .from("experience_comments")
      .insert({
        experience_id: experienceId,
        author_user_id: actorUserId,
        parent_comment_id: parentCommentId,
        body: body.trim(),
      })
      .select("*")
      .single();
    if (error || !data) throw new AuthorizationError(error?.message ?? "Unable to post comment.");
    const author = await this.getProfileById(actorUserId);
    if (!author) throw new NotFoundError("Author profile not found.");
    return { comment: data as ExperienceCommentRecord, author };
  }

  public async listComments(experienceId: string) {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("experience_comments")
      .select("*")
      .eq("experience_id", experienceId)
      .order("created_at", { ascending: true });
    const rows = (data as ExperienceCommentRecord[] | null) ?? [];
    const results: Array<{ comment: ExperienceCommentRecord; author: ProfileRecord }> = [];
    for (const comment of rows) {
      const author = await this.getProfileById(comment.author_user_id);
      if (author) results.push({ comment, author });
    }
    return results;
  }

  public async countDistinctCommunityTargetsHelped(userId: string): Promise<number> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("experience_comments").select("experience_id").eq("author_user_id", userId);
    return new Set(((data as Array<{ experience_id: string }> | null) ?? []).map((x) => x.experience_id)).size;
  }

  public async listBadgeDefinitions(): Promise<BadgeDefinitionRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("badge_definitions").select("*");
    return (data as BadgeDefinitionRecord[] | null) ?? [];
  }

  public async listUserBadges(targetUserId: string) {
    const supabase = await createSupabaseSsrClient();
    const [ubRes, defs] = await Promise.all([
      supabase.from("user_badges").select("*").eq("user_id", targetUserId),
      this.listBadgeDefinitions(),
    ]);
    const defMap = new Map(defs.map((d) => [d.id, d]));
    return ((ubRes.data as UserBadgeRecord[] | null) ?? [])
      .map((userBadge) => ({ userBadge, definition: defMap.get(userBadge.badge_id)! }))
      .filter((x) => Boolean(x.definition));
  }

  public async awardBadgeIfNew(params: {
    userId: string;
    badgeId: string;
    publicAwardSummary: string;
    ruleEvaluationTrace: Record<string, unknown>;
    supportingEntityIds: string[];
  }): Promise<UserBadgeRecord | null> {
    // Written server-side via service-role after deterministic backend rule evaluation
    // so users cannot forge badges directly through client RLS requests.
    const admin = createSupabaseServiceRoleClient();
    const { data, error } = await admin
      .from("user_badges")
      .insert({
        user_id: params.userId,
        badge_id: params.badgeId,
        is_public: true,
        public_award_summary: params.publicAwardSummary,
      })
      .select("*")
      .maybeSingle();
    if (error || !data) return null;
    const ub = data as UserBadgeRecord;
    await admin.from("user_badge_evidence").insert({
      user_badge_id: ub.id,
      user_id: params.userId,
      rule_evaluation_trace_json: params.ruleEvaluationTrace,
      supporting_entity_ids: params.supportingEntityIds,
    });
    return ub;
  }

  public async listOwnerBadgeEvidence(actorUserId: string): Promise<UserBadgeEvidenceRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase.from("user_badge_evidence").select("*").eq("user_id", actorUserId);
    return (data as UserBadgeEvidenceRecord[] | null) ?? [];
  }

  public async replaceUserLeaderboardSnapshots(
    userId: string,
    snapshots: Array<Omit<LeaderboardSnapshotRecord, "id" | "computed_at">>,
  ): Promise<void> {
    // Written server-side via service-role from verified normalized snapshots
    // so users cannot tamper with leaderboard scores directly via client APIs.
    const admin = createSupabaseServiceRoleClient();
    await admin.from("leaderboard_snapshots").delete().eq("user_id", userId);
    if (snapshots.length > 0) {
      await admin.from("leaderboard_snapshots").insert(snapshots);
    }
  }

  public async queryLeaderboard(params: {
    boardType: LeaderboardSnapshotRecord["board_type"];
    goalCategory?: LeaderboardSnapshotRecord["goal_category"];
    windowKey?: LeaderboardSnapshotRecord["window_key"];
    friendsOnlyForUserId?: string | null;
  }) {
    const supabase = await createSupabaseSsrClient();
    let q = supabase
      .from("leaderboard_snapshots")
      .select("*")
      .eq("board_type", params.boardType)
      .eq("window_key", params.windowKey ?? "year")
      .order("normalized_score", { ascending: false });
    if (params.boardType === "goal_category") {
      q = q.eq("goal_category", params.goalCategory ?? "fitness");
    }
    const { data } = await q.limit(50);
    const rows = (data as LeaderboardSnapshotRecord[] | null) ?? [];
    const friendIds = params.friendsOnlyForUserId
      ? new Set([params.friendsOnlyForUserId, ...(await this.listFollowingIds(params.friendsOnlyForUserId))])
      : null;

    const results: Array<{ snapshot: LeaderboardSnapshotRecord; profile: ProfileRecord; rank: number }> = [];
    for (const snapshot of rows) {
      if (friendIds && !friendIds.has(snapshot.user_id)) continue;
      const profile = await this.getProfileById(snapshot.user_id);
      if (!profile || !profile.leaderboard_opt_in) continue;
      results.push({ snapshot, profile, rank: results.length + 1 });
    }
    return results;
  }

  public async createNotification(
    notification: Omit<NotificationRecord, "id" | "created_at" | "is_read">,
  ): Promise<void> {
    // Service-role allows verified server events (e.g., follows, comments, reactions)
    // to deliver notifications to another recipient user under strict owner-only RLS.
    const admin = createSupabaseServiceRoleClient();
    await admin.from("notifications").insert({ ...notification, is_read: false });
  }

  public async listNotifications(actorUserId: string): Promise<NotificationRecord[]> {
    const supabase = await createSupabaseSsrClient();
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .eq("recipient_user_id", actorUserId)
      .order("created_at", { ascending: false });
    return (data as NotificationRecord[] | null) ?? [];
  }

  public async markNotificationsRead(actorUserId: string, notificationIds?: string[]): Promise<void> {
    const supabase = await createSupabaseSsrClient();
    let q = supabase.from("notifications").update({ is_read: true }).eq("recipient_user_id", actorUserId);
    if (notificationIds && notificationIds.length > 0) {
      q = q.in("id", notificationIds);
    }
    await q;
  }

  public async putPrivateMedia(
    bucket: PrivateBucketId,
    key: string,
    bytes: Buffer,
    mimeType: string,
  ): Promise<void> {
    const supabase = await createSupabaseSsrClient();
    const { error } = await supabase.storage.from(bucket).upload(key, bytes, {
      contentType: mimeType,
      upsert: true,
    });
    if (error) throw new ValidationError(error.message);
  }

  public async getPrivateMedia(
    bucket: PrivateBucketId,
    key: string,
  ): Promise<{ bytes: Buffer; mimeType: string } | null> {
    const admin = createSupabaseServiceRoleClient();
    const { data, error } = await admin.storage.from(bucket).download(key);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return {
      bytes: Buffer.from(arrayBuffer),
      mimeType: data.type || "application/octet-stream",
    };
  }

  public async deletePrivateMedia(bucket: PrivateBucketId, key: string): Promise<void> {
    const admin = createSupabaseServiceRoleClient();
    await admin.storage.from(bucket).remove([key]);
  }
}
