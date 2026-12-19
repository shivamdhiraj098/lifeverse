import crypto from "node:crypto";
import { AuthorizationError, NotFoundError, ValidationError } from "@/lib/errors";
import { computeTimeInvestments } from "@/modules/analysis/time-investment";
import { retrieveEvidenceForQuestion } from "@/modules/ask-your-life/retriever";
import { calculatePeriodCoverage } from "@/modules/extraction/date-coverage";
import {
  validateAndExtractUploadedDocument,
  validateAvatarImage,
} from "@/modules/extraction/file-validator";
import { extractAndDeduplicateRecords } from "@/modules/extraction/parsers";
import {
  buildJobIdempotencyKey,
  InlineDemoJobQueue,
} from "@/modules/jobs/job-queue";
import {
  computeUserLeaderboardEntries,
  evaluateDeterministicBadges,
} from "@/modules/gamification/badges-and-leaderboards";
import {
  renderIllustratedPostSvg,
  renderInstagramStory9x16Svg,
  renderOpenGraph1200x630Svg,
  type ImageGenerationProvider,
} from "@/providers/image/image-providers";
import type { AIProvider } from "@/providers/ai/types";
import type { DataProvider } from "@/providers/data/types";
import type {
  ChatCitation,
  GameThemeId,
  IllustrationStylePreset,
  SourceKind,
} from "@/types/domain";

export interface ServiceContext {
  data: DataProvider;
  ai: AIProvider;
  image: ImageGenerationProvider;
  appUrl: string;
}

function slugifyExperienceTitle(prefix: string, title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
  const rand = crypto.randomBytes(3).toString("hex");
  return `${prefix}-${base || "journey"}-${rand}`;
}

/**
 * Ingests a document into a selected period, validates & stores the original file privately,
 * extracts & deduplicates normalized records, and recalculates Selected Window vs Actual Coverage.
 */
export async function ingestDocumentIntoPeriod(
  ctx: ServiceContext,
  params: {
    actorUserId: string;
    periodId: string;
    filename: string;
    mimeType: string;
    sourceKind: SourceKind;
    buffer: Buffer;
  },
) {
  const period = await ctx.data.getAnalysisPeriodForOwner(params.actorUserId, params.periodId);
  const validated = await validateAndExtractUploadedDocument(
    params.filename,
    params.mimeType,
    params.buffer,
  );

  // Idempotent duplicate file check within the same period
  const existingDoc = await ctx.data.findSourceDocumentByHash(
    params.actorUserId,
    params.periodId,
    validated.contentSha256,
  );
  if (existingDoc) {
    const allRecords = await ctx.data.listExtractedRecords(params.actorUserId, params.periodId);
    const coverage = calculatePeriodCoverage(
      period.selected_start_date,
      period.selected_end_date,
      allRecords,
    );
    return {
      document: existingDoc,
      insertedRecordsCount: 0,
      duplicatesSkippedCount: existingDoc.extracted_records_count,
      wasIdempotentDuplicateFile: true,
      coverage,
    };
  }

  const existingRecords = await ctx.data.listExtractedRecords(params.actorUserId, params.periodId);
  const existingHashes = new Set(existingRecords.map((r) => r.record_hash));

  const parserExtension =
    validated.extension === ".pdf" || validated.extension === ".docx"
      ? ".txt"
      : validated.extension;
  const { uniqueRecords, duplicatesSkipped } = extractAndDeduplicateRecords(
    parserExtension,
    params.sourceKind,
    validated.utf8Text,
    existingHashes,
  );

  const storageKey = `${params.actorUserId}/${params.periodId}/${validated.contentSha256.slice(0, 12)}-${validated.sanitizedFilename}`;
  await ctx.data.putPrivateMedia(
    "raw-uploads",
    storageKey,
    validated.originalBytes,
    validated.normalizedMimeType,
  );

  const datedCandidates = uniqueRecords
    .map((r) => r.occurredOn)
    .filter((d): d is string => Boolean(d))
    .sort();

  const sourceDoc = await ctx.data.createSourceDocument(params.actorUserId, {
    user_id: params.actorUserId,
    period_id: params.periodId,
    storage_path: storageKey,
    original_filename: validated.sanitizedFilename,
    mime_type: validated.normalizedMimeType,
    byte_size: validated.byteSize,
    source_kind: params.sourceKind,
    content_sha256: validated.contentSha256,
    extraction_status: "extracted",
    extracted_records_count: uniqueRecords.length,
    earliest_record_date: datedCandidates[0] ?? null,
    latest_record_date: datedCandidates[datedCandidates.length - 1] ?? null,
  });

  // Compute embeddings in batch. Only vectors matching the pgvector column dimension (768,
  // produced by Gemini text-embedding-004) are persisted; the demo provider's compact
  // deterministic vectors are kept only in local demo storage, never sent to Supabase.
  const embeddings = await ctx.ai.embedTexts(uniqueRecords.map((r) => r.normalizedText));
  const persistEmbedding = (vec: number[] | undefined): number[] | null => {
    if (!vec || vec.length === 0) return null;
    if (ctx.data.mode === "supabase" && vec.length !== 768) return null;
    return vec;
  };

  const toInsert = uniqueRecords.map((rec, idx) => {
    const inSelectedRange =
      rec.occurredOn !== null
        ? rec.occurredOn >= period.selected_start_date && rec.occurredOn <= period.selected_end_date
        : true;
    return {
      user_id: params.actorUserId,
      period_id: params.periodId,
      source_document_id: sourceDoc.id,
      record_hash: rec.recordHash,
      occurred_on: rec.occurredOn,
      ended_on: rec.endedOn,
      date_precision: rec.datePrecision,
      in_selected_range: inSelectedRange,
      category: rec.category,
      duration_minutes: rec.durationMinutes,
      duration_source: rec.durationSource,
      raw_excerpt: rec.rawExcerpt,
      normalized_text: rec.normalizedText,
      mentioned_people: rec.mentionedPeople,
      mentioned_projects: rec.mentionedProjects,
      sentiment_score: rec.sentimentScore,
      embedding: persistEmbedding(embeddings[idx]),
    };
  });

  const insertResult = await ctx.data.insertExtractedRecords(
    params.actorUserId,
    params.periodId,
    toInsert,
  );

  const updatedAllRecords = await ctx.data.listExtractedRecords(params.actorUserId, params.periodId);
  const coverage = calculatePeriodCoverage(
    period.selected_start_date,
    period.selected_end_date,
    updatedAllRecords,
  );

  await ctx.data.updateAnalysisPeriod(params.actorUserId, params.periodId, {
    covered_start_date: coverage.coveredStartDate,
    covered_end_date: coverage.coveredEndDate,
    selected_days_count: coverage.selectedDaysCount,
    covered_days_count: coverage.coveredDaysCount,
    coverage_ratio: coverage.coverageRatio,
    coverage_months_json: coverage.months,
  });

  return {
    document: sourceDoc,
    insertedRecordsCount: insertResult.inserted.length,
    duplicatesSkippedCount: duplicatesSkipped + insertResult.skippedDuplicates,
    wasIdempotentDuplicateFile: false,
    coverage,
  };
}

/**
 * Runs the AI Personal History Analysis Engine with job progress tracking, retry & idempotency,
 * generating timeline events, 15 Dashboard insights, time-investment charts, mentioned entities,
 * and refreshing deterministic badges & opt-in normalized leaderboards.
 */
export async function runPeriodHistoryAnalysis(
  ctx: ServiceContext,
  actorUserId: string,
  periodId: string,
) {
  const period = await ctx.data.getAnalysisPeriodForOwner(actorUserId, periodId);
  const records = await ctx.data.listExtractedRecords(actorUserId, periodId);
  const coverage = calculatePeriodCoverage(
    period.selected_start_date,
    period.selected_end_date,
    records,
  );

  const idempotencyKey = buildJobIdempotencyKey(
    "ingest_and_analyze",
    periodId,
    `${ctx.ai.source}:${records.map((r) => r.record_hash).join(",")}`,
  );
  const queue = new InlineDemoJobQueue(ctx.data);
  const queuedJob = await queue.enqueue({
    userId: actorUserId,
    periodId,
    jobType: "ingest_and_analyze",
    idempotencyKey,
    payload: { periodId, recordCount: records.length, aiSource: ctx.ai.source },
  });
  const job = await queue.markRunning(
    queuedJob,
    35,
    `Analyzing ${coverage.inRangeRecordsCount} in-range record(s) via ${ctx.ai.source}`,
  );

  await ctx.data.updateAnalysisPeriod(actorUserId, periodId, {
    analysis_status: "processing",
  });

  try {
    const aiResult = await ctx.ai.analyzeHistory({
      period,
      coverage,
      records,
    });

    await queue.markRunning(
      job,
      75,
      "Validating epistemic classifications & linking source evidence",
    );

    const timeDrafts = computeTimeInvestments(records);

    const artifacts = await ctx.data.replacePeriodAnalysisArtifacts(actorUserId, periodId, {
      events: aiResult.events.map((ev) => ({
        user_id: actorUserId,
        period_id: periodId,
        event_kind: ev.eventKind,
        project_lifecycle: ev.projectLifecycle,
        title: ev.title,
        summary: ev.summary,
        start_date: ev.startDate,
        end_date: ev.endDate,
        month_key: ev.startDate.slice(0, 7),
        epistemic_class: ev.epistemicClass,
        evidence_strength: ev.evidenceStrength,
        missing_info_note: ev.missingInfoNote,
        significance_score: ev.significanceScore,
        generation_source: ctx.ai.source,
        supportingRecordIds: ev.supportingRecordIds,
      })),
      insights: aiResult.insights.map((ins) => ({
        user_id: actorUserId,
        period_id: periodId,
        domain: ins.domain,
        slot_key: ins.slotKey,
        headline: ins.headline,
        explanation: ins.explanation,
        relevant_start_date: ins.relevantStartDate,
        relevant_end_date: ins.relevantEndDate,
        epistemic_class: ins.epistemicClass,
        evidence_strength: ins.evidenceStrength,
        missing_information: ins.missingInformation,
        structured_data: { coverageAcknowledgment: aiResult.coverageAcknowledgment },
        generation_source: ctx.ai.source,
        supportingRecordIds: ins.supportingRecordIds,
      })),
      timeInvestments: timeDrafts.map((ti) => ({
        user_id: actorUserId,
        period_id: periodId,
        month_key: ti.monthKey,
        category: ti.category,
        recorded_minutes: ti.recordedMinutes,
        estimated_minutes: ti.estimatedMinutes,
        recorded_share_pct: ti.recordedSharePct,
        availability_status: ti.availabilityStatus,
        supporting_record_ids: ti.supportingRecordIds,
      })),
      entities: aiResult.entities.map((ent) => ({
        user_id: actorUserId,
        period_id: periodId,
        entity_type: ent.entityType,
        name: ent.name,
        mention_count: ent.mentionCount,
        lifecycle_state: ent.lifecycleState,
        qualitative_role_summary: ent.qualitativeRoleSummary,
        epistemic_class: ent.epistemicClass,
        supporting_record_ids: ent.supportingRecordIds,
      })),
    });

    const updatedPeriod = await ctx.data.updateAnalysisPeriod(actorUserId, periodId, {
      covered_start_date: coverage.coveredStartDate,
      covered_end_date: coverage.coveredEndDate,
      selected_days_count: coverage.selectedDaysCount,
      covered_days_count: coverage.coveredDaysCount,
      coverage_ratio: coverage.coverageRatio,
      coverage_months_json: coverage.months,
      analysis_status: "completed",
      generation_source: ctx.ai.source,
      last_analyzed_at: new Date().toISOString(),
    });

    await refreshUserGamificationAndRankings(ctx, actorUserId, periodId);

    const completedJob = await queue.markCompleted(job, periodId, "Analysis complete");

    await ctx.data.createNotification({
      recipient_user_id: actorUserId,
      actor_user_id: null,
      kind: "job_completed",
      target_url: `/dashboard?periodId=${periodId}`,
      payload_json: {
        jobType: "ingest_and_analyze",
        periodTitle: updatedPeriod.title,
        generationSource: ctx.ai.source,
      },
    });

    return {
      period: updatedPeriod,
      coverage,
      coverageAcknowledgment: aiResult.coverageAcknowledgment,
      job: completedJob,
      ...artifacts,
    };
  } catch (err) {
    await ctx.data.updateAnalysisPeriod(actorUserId, periodId, {
      analysis_status: "failed",
    });
    await queue.markFailed(
      job,
      "ANALYSIS_FAILED",
      err instanceof Error ? err.message : "Unknown analysis failure",
      false,
    );
    throw err;
  }
}

export async function askPersonalHistoryChatbot(
  ctx: ServiceContext,
  params: {
    actorUserId: string;
    periodId: string;
    threadId?: string | null;
    question: string;
  },
) {
  const bundle = await ctx.data.getPeriodIntelligenceBundle(params.actorUserId, params.periodId);

  const thread = params.threadId
    ? await ctx.data.getChatThreadForOwner(params.actorUserId, params.threadId)
    : await ctx.data.createChatThread(
        params.actorUserId,
        params.periodId,
        params.question.slice(0, 80),
      );

  const existingMessages = await ctx.data.listChatMessages(params.actorUserId, thread.id);

  const userMessage = await ctx.data.appendChatMessage(params.actorUserId, {
    thread_id: thread.id,
    user_id: params.actorUserId,
    role: "user",
    content: params.question,
    epistemic_breakdown: {
      verifiedFacts: [],
      interpretations: [],
      hypotheses: [],
      missingDataNote: null,
    },
    citations: [],
    missing_data_acknowledged: false,
    generation_source: "user_input",
  });

  const [queryEmbedding] = await ctx.ai.embedTexts([params.question]);
  const retrieval = retrieveEvidenceForQuestion({
    question: params.question,
    records: bundle.records,
    insights: bundle.insights,
    queryEmbedding,
    maxRecords: 10,
    maxInsights: 5,
  });

  const aiReply = await ctx.ai.answerHistoryQuestion({
    question: params.question,
    period: bundle.period,
    retrievedRecords: retrieval.retrievedRecords,
    relevantInsights: retrieval.relevantInsights,
    recentConversation: existingMessages.map((m) => ({ role: m.role, content: m.content })),
  });

  const docMap = new Map(bundle.documents.map((d) => [d.id, d]));
  const recMap = new Map(bundle.records.map((r) => [r.id, r]));
  const insMap = new Map(bundle.insights.map((i) => [i.id, i]));

  const citations: ChatCitation[] = [
    ...aiReply.citedRecordIds
      .map((rid) => recMap.get(rid))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => ({
        recordId: r.id,
        sourceFilename: docMap.get(r.source_document_id)?.original_filename,
        occurredOn: r.occurred_on,
        epistemicClass: "verified_fact" as const,
        excerpt: r.normalized_text.slice(0, 180),
      })),
    ...aiReply.citedInsightIds
      .map((iid) => insMap.get(iid))
      .filter((i): i is NonNullable<typeof i> => Boolean(i))
      .map((i) => ({
        insightId: i.id,
        occurredOn: i.relevant_start_date,
        epistemicClass: i.epistemic_class,
        excerpt: `[Dashboard · ${i.slot_key}] ${i.headline}`,
      })),
  ];

  const assistantMessage = await ctx.data.appendChatMessage(params.actorUserId, {
    thread_id: thread.id,
    user_id: params.actorUserId,
    role: "assistant",
    content: aiReply.answerMarkdown,
    epistemic_breakdown: {
      verifiedFacts: aiReply.verifiedFacts,
      interpretations: aiReply.interpretations,
      hypotheses: aiReply.hypotheses,
      missingDataNote: aiReply.missingDataNote,
    },
    citations,
    missing_data_acknowledged: aiReply.missingDataAcknowledged,
    generation_source: ctx.ai.source,
  });

  return {
    thread,
    userMessage,
    assistantMessage,
    retrievedCount: retrieval.retrievedRecords.length,
  };
}

export async function generatePeriodNextYearPlan(
  ctx: ServiceContext,
  actorUserId: string,
  periodId: string,
) {
  const bundle = await ctx.data.getPeriodIntelligenceBundle(actorUserId, periodId);
  const plan = await ctx.ai.generateNextYearPlan({
    period: bundle.period,
    insights: bundle.insights,
    events: bundle.events,
    entities: bundle.entities,
    timeInvestments: bundle.timeInvestments,
    records: bundle.records,
  });

  const saved = await ctx.data.replacePlannerRecommendations(
    actorUserId,
    periodId,
    plan.recommendations.map((rec) => ({
      user_id: actorUserId,
      period_id: periodId,
      action_bucket: rec.actionBucket,
      title: rec.title,
      explanation: rec.explanation,
      historical_evidence_summary: rec.historicalEvidenceSummary,
      why_it_matters: rec.whyItMatters,
      suggested_action: rec.suggestedAction,
      suggested_timeframe: rec.suggestedTimeframe,
      epistemic_class: rec.epistemicClass,
      supporting_insight_ids: rec.supportingInsightIds,
      supporting_record_ids: rec.supportingRecordIds,
      is_saved: false,
      generation_source: ctx.ai.source,
    })),
  );

  return saved;
}

export async function uploadProfileAvatarAndAnchorCharacter(
  ctx: ServiceContext,
  params: {
    actorUserId: string;
    filename: string;
    mimeType: string;
    buffer: Buffer;
  },
) {
  const profile = await ctx.data.getProfileById(params.actorUserId);
  if (!profile) throw new NotFoundError("Profile not found.");

  const validated = validateAvatarImage(params.filename, params.mimeType, params.buffer);
  const avatarKey = `${params.actorUserId}/avatar-${validated.contentSha256.slice(0, 12)}${validated.extension}`;
  await ctx.data.putPrivateMedia("character-refs", avatarKey, validated.bytes, validated.mimeType);

  const nextVersion = (profile.character_identity_json?.referenceVersion ?? 0) + 1;
  const derived = await ctx.image.deriveCharacterFromAvatar(validated.bytes, nextVersion);
  const sheetKey = `${params.actorUserId}/character-sheet-v${nextVersion}.svg`;
  await ctx.data.putPrivateMedia("character-refs", sheetKey, derived.sheetBytes, derived.mimeType);

  const updatedProfile = await ctx.data.updateProfile(params.actorUserId, {
    avatar_storage_path: avatarKey,
    character_identity_json: derived.identity,
  });

  return {
    profile: updatedProfile,
    character: derived.identity,
    isSimulatedCharacterDerivation: derived.isSimulated,
  };
}

/**
 * Generates either Option A (Playable 2D Life Game) or Section 8 (Independent Optional Goal Quest).
 * Goal Quest creates its own independent experience & blueprint without altering Life Game,
 * Posts, Dashboard, Chatbot, or Planner.
 */
export async function generatePlayableGameExperience(
  ctx: ServiceContext,
  params: {
    actorUserId: string;
    periodId: string;
    gameMode: "life_game" | "goal_quest";
    customTitle?: string;
    themeId: GameThemeId;
    desiredLevelCount: number;
    stagesPerLevel: number;
    goalOverride?: string;
  },
) {
  const profile = await ctx.data.getProfileById(params.actorUserId);
  if (!profile) throw new NotFoundError("Profile not found.");

  const bundle = await ctx.data.getPeriodIntelligenceBundle(params.actorUserId, params.periodId);
  const effectiveGoal = params.goalOverride?.trim() || bundle.period.optional_goal_input?.trim() || "";

  if (params.gameMode === "goal_quest" && !effectiveGoal) {
    throw new ValidationError("Enter an optional goal prompt to generate a Goal Quest game.");
  }

  const generated = await ctx.ai.generateGameBlueprint({
    gameMode: params.gameMode,
    period: bundle.period,
    customTitle: params.customTitle,
    themeId: params.themeId,
    desiredLevelCount: params.desiredLevelCount,
    stagesPerLevel: params.stagesPerLevel,
    goalStatement: params.gameMode === "goal_quest" ? effectiveGoal : undefined,
    character: profile.character_identity_json,
    events: bundle.events,
    insights: bundle.insights,
    entities: bundle.entities,
    records: bundle.records,
  });

  const slug = slugifyExperienceTitle(
    params.gameMode === "goal_quest" ? "quest" : "experience",
    generated.blueprint.title,
  );
  const shareUrl = `${ctx.appUrl}/play/${slug}`;
  const mediaPrefix = `${params.actorUserId}/${slug}`;
  const coverKey = `${mediaPrefix}/cover.svg`;
  const storyKey = `${mediaPrefix}/story.svg`;
  const ogKey = `${mediaPrefix}/og.svg`;

  const coverBytes = renderIllustratedPostSvg(
    {
      headline: generated.blueprint.title,
      caption: generated.blueprint.subtitle,
      dateLabel: generated.blueprint.dateRangeLabel,
      stylePreset: "pixel_16bit",
      character: profile.character_identity_json,
      badgeTitles: [`${generated.blueprint.levels.length} Levels`, params.themeId.replace(/_/g, " ")],
    },
    !ctx.image.isLiveAI,
  );

  const storyBytes = renderInstagramStory9x16Svg({
    experienceType: params.gameMode,
    title: generated.blueprint.title,
    subtitle: generated.blueprint.subtitle,
    creatorUsername: profile.username,
    invitationText:
      params.gameMode === "goal_quest"
        ? "Play my Goal Quest"
        : `Play my ${bundle.period.selected_start_date.slice(0, 4)} journey`,
    shareUrl,
    themeId: params.themeId,
    character: profile.character_identity_json,
    isDemoGenerated: ctx.ai.source === "local_deterministic_demo",
  });

  const ogBytes = renderOpenGraph1200x630Svg({
    experienceType: params.gameMode,
    title: generated.blueprint.title,
    subtitle: generated.blueprint.subtitle,
    creatorUsername: profile.username,
    dateRangeLabel: generated.blueprint.dateRangeLabel,
    character: profile.character_identity_json,
  });

  await Promise.all([
    ctx.data.putPrivateMedia("experience-media", coverKey, coverBytes, "image/svg+xml"),
    ctx.data.putPrivateMedia("experience-media", storyKey, storyBytes, "image/svg+xml"),
    ctx.data.putPrivateMedia("experience-media", ogKey, ogBytes, "image/svg+xml"),
  ]);

  const draft = await ctx.data.createDraftGameExperience(params.actorUserId, {
    experience: {
      public_slug: slug,
      user_id: params.actorUserId,
      period_id: params.periodId,
      experience_type: params.gameMode,
      title: generated.blueprint.title,
      short_description: generated.blueprint.subtitle,
      date_range_label: generated.blueprint.dateRangeLabel,
      visibility: "private_draft",
      published_consent_at: null,
      revoked_at: null,
      cover_media_key: coverKey,
      story_9x16_media_key: storyKey,
      og_1200x630_media_key: ogKey,
      generation_source: ctx.ai.source,
      likes_count: 0,
      comments_count: 0,
      plays_count: 0,
      published_at: null,
    },
    blueprint: {
      user_id: params.actorUserId,
      game_mode: params.gameMode,
      goal_statement: params.gameMode === "goal_quest" ? effectiveGoal : null,
      theme_id: params.themeId,
      schema_version: 1,
      blueprint_json: generated.blueprint,
    },
    evidenceLinks: generated.evidenceLinks,
  });

  return draft;
}

export async function generateIllustratedPostExperience(
  ctx: ServiceContext,
  params: {
    actorUserId: string;
    periodId: string;
    headline: string;
    caption: string;
    dateLabel: string;
    stylePreset: IllustrationStylePreset;
    attachedBadgeIds: string[];
  },
) {
  const profile = await ctx.data.getProfileById(params.actorUserId);
  if (!profile) throw new NotFoundError("Profile not found.");
  await ctx.data.getAnalysisPeriodForOwner(params.actorUserId, params.periodId);

  const earnedBadges = await ctx.data.listUserBadges(params.actorUserId, params.actorUserId);
  const selectedBadgeTitles = earnedBadges
    .filter((b) => params.attachedBadgeIds.includes(b.userBadge.id))
    .map((b) => b.definition.title);

  const illustration = await ctx.image.generateIllustratedPost({
    headline: params.headline,
    caption: params.caption,
    dateLabel: params.dateLabel,
    stylePreset: params.stylePreset,
    character: profile.character_identity_json,
    badgeTitles: selectedBadgeTitles,
  });

  const slug = slugifyExperienceTitle("post", params.headline);
  const shareUrl = `${ctx.appUrl}/post/${slug}`;
  const ext = illustration.mimeType === "image/png" ? "png" : "svg";
  const mediaPrefix = `${params.actorUserId}/${slug}`;
  const illKey = `${mediaPrefix}/illustration.${ext}`;
  const storyKey = `${mediaPrefix}/story.svg`;
  const ogKey = `${mediaPrefix}/og.svg`;

  const storyBytes = renderInstagramStory9x16Svg({
    experienceType: "illustrated_post",
    title: params.headline,
    subtitle: params.caption,
    creatorUsername: profile.username,
    invitationText: "View my full milestone story",
    shareUrl,
    character: profile.character_identity_json,
    isDemoGenerated: illustration.isSimulated,
  });

  const ogBytes = renderOpenGraph1200x630Svg({
    experienceType: "illustrated_post",
    title: params.headline,
    subtitle: params.caption,
    creatorUsername: profile.username,
    dateRangeLabel: params.dateLabel,
    character: profile.character_identity_json,
  });

  await Promise.all([
    ctx.data.putPrivateMedia("experience-media", illKey, illustration.bytes, illustration.mimeType),
    ctx.data.putPrivateMedia("experience-media", storyKey, storyBytes, "image/svg+xml"),
    ctx.data.putPrivateMedia("experience-media", ogKey, ogBytes, "image/svg+xml"),
  ]);

  return ctx.data.createDraftIllustratedPostExperience(params.actorUserId, {
    experience: {
      public_slug: slug,
      user_id: params.actorUserId,
      period_id: params.periodId,
      experience_type: "illustrated_post",
      title: params.headline,
      short_description: params.caption.slice(0, 480),
      date_range_label: params.dateLabel,
      visibility: "private_draft",
      published_consent_at: null,
      revoked_at: null,
      cover_media_key: illKey,
      story_9x16_media_key: storyKey,
      og_1200x630_media_key: ogKey,
      generation_source: illustration.isSimulated ? "local_deterministic_demo" : "gemini_live",
      likes_count: 0,
      comments_count: 0,
      plays_count: 0,
      published_at: null,
    },
    post: {
      user_id: params.actorUserId,
      headline: params.headline,
      caption: params.caption,
      date_label: params.dateLabel,
      illustration_media_key: illKey,
      style_preset: params.stylePreset,
      character_seed_version: profile.character_identity_json.referenceVersion,
      attached_badge_ids: params.attachedBadgeIds,
    },
  });
}

/**
 * Updates an owner's illustrated post metadata AND regenerates the stored illustration,
 * 9:16 Instagram Story card, and 1200x630 Open Graph preview so previews always match edits.
 */
export async function updateIllustratedPostContent(
  ctx: ServiceContext,
  params: {
    actorUserId: string;
    experienceId: string;
    headline?: string;
    caption?: string;
    dateLabel?: string;
    stylePreset?: IllustrationStylePreset;
    attachedBadgeIds?: string[];
  },
) {
  const existing = await ctx.data.getExperienceById(params.experienceId);
  if (!existing || !existing.post) {
    throw new NotFoundError("Illustrated post not found.");
  }
  if (existing.experience.user_id !== params.actorUserId || existing.post.user_id !== params.actorUserId) {
    throw new AuthorizationError("You do not have permission to edit this illustrated post.");
  }

  const nextHeadline = params.headline ?? existing.post.headline;
  const nextCaption = params.caption ?? existing.post.caption;
  const nextDateLabel = params.dateLabel ?? existing.post.date_label;
  const nextStyle = params.stylePreset ?? existing.post.style_preset;
  const nextBadgeIds = params.attachedBadgeIds ?? existing.post.attached_badge_ids;

  // Filter attached badge IDs strictly to badges actually owned by this creator
  const earnedBadges = await ctx.data.listUserBadges(params.actorUserId, params.actorUserId);
  const ownedBadgeIdSet = new Set(earnedBadges.map((b) => b.userBadge.id));
  const verifiedBadgeIds = nextBadgeIds.filter((id) => ownedBadgeIdSet.has(id));

  const updated = await ctx.data.updateIllustratedPostForOwner(params.actorUserId, params.experienceId, {
    headline: nextHeadline,
    caption: nextCaption,
    date_label: nextDateLabel,
    style_preset: nextStyle,
    attached_badge_ids: verifiedBadgeIds,
  });

  const selectedBadgeTitles = earnedBadges
    .filter((b) => verifiedBadgeIds.includes(b.userBadge.id))
    .map((b) => b.definition.title);

  const regenerated = await ctx.image.generateIllustratedPost({
    headline: nextHeadline,
    caption: nextCaption,
    dateLabel: nextDateLabel,
    stylePreset: nextStyle,
    character: existing.creator.character_identity_json,
    badgeTitles: selectedBadgeTitles,
  });

  const shareUrl = `${ctx.appUrl}/post/${updated.experience.public_slug}`;
  const storyBytes = renderInstagramStory9x16Svg({
    experienceType: "illustrated_post",
    title: nextHeadline,
    subtitle: nextCaption,
    creatorUsername: existing.creator.username,
    invitationText: "View my full milestone story",
    shareUrl,
    character: existing.creator.character_identity_json,
    isDemoGenerated: regenerated.isSimulated,
  });
  const ogBytes = renderOpenGraph1200x630Svg({
    experienceType: "illustrated_post",
    title: nextHeadline,
    subtitle: nextCaption,
    creatorUsername: existing.creator.username,
    dateRangeLabel: nextDateLabel,
    character: existing.creator.character_identity_json,
  });

  await Promise.all([
    ctx.data.putPrivateMedia(
      "experience-media",
      updated.post.illustration_media_key,
      regenerated.bytes,
      regenerated.mimeType,
    ),
    ...(updated.experience.story_9x16_media_key
      ? [
          ctx.data.putPrivateMedia(
            "experience-media",
            updated.experience.story_9x16_media_key,
            storyBytes,
            "image/svg+xml",
          ),
        ]
      : []),
    ...(updated.experience.og_1200x630_media_key
      ? [
          ctx.data.putPrivateMedia(
            "experience-media",
            updated.experience.og_1200x630_media_key,
            ogBytes,
            "image/svg+xml",
          ),
        ]
      : []),
  ]);

  return updated;
}

export async function refreshUserGamificationAndRankings(
  ctx: ServiceContext,
  userId: string,
  preferredPeriodId?: string,
) {
  const profile = await ctx.data.getProfileById(userId);
  if (!profile) return { newlyAwardedCount: 0 };

  const periods = await ctx.data.listAnalysisPeriods(userId);
  const activePeriod =
    (preferredPeriodId ? periods.find((p) => p.id === preferredPeriodId) : null) ?? periods[0] ?? null;

  const [definitions, currentBadges, goals, checkins, playSessions, experiences, communityHelped] =
    await Promise.all([
      ctx.data.listBadgeDefinitions(),
      ctx.data.listUserBadges(userId, userId),
      ctx.data.listOwnerGoals(userId),
      ctx.data.listGoalCheckins(userId),
      ctx.data.listPlaySessionsForPlayer(userId),
      ctx.data.listExperiencesForOwner(userId),
      ctx.data.countDistinctCommunityTargetsHelped(userId),
    ]);

  let records: Awaited<ReturnType<DataProvider["listExtractedRecords"]>> = [];
  let events: Awaited<ReturnType<DataProvider["getPeriodIntelligenceBundle"]>>["events"] = [];
  if (activePeriod) {
    const bundle = await ctx.data.getPeriodIntelligenceBundle(userId, activePeriod.id);
    records = bundle.records;
    events = bundle.events;
  }

  const existingSlugs = new Set(currentBadges.map((b) => b.definition.slug));
  const candidates = evaluateDeterministicBadges({
    userId,
    definitions,
    existingBadgeSlugs: existingSlugs,
    records,
    events,
    goals,
    playSessions,
    publishedExperiences: experiences,
    distinctCommunityTargetsHelped: communityHelped,
  });

  let newlyAwardedCount = 0;
  for (const candidate of candidates) {
    const awarded = await ctx.data.awardBadgeIfNew({
      userId,
      badgeId: candidate.badgeDefinition.id,
      publicAwardSummary: candidate.publicAwardSummary,
      ruleEvaluationTrace: candidate.ruleEvaluationTrace,
      supportingEntityIds: candidate.supportingEntityIds,
    });
    if (awarded) newlyAwardedCount += 1;
  }

  const leaderboardEntries = computeUserLeaderboardEntries({
    profile,
    records,
    events,
    goals,
    checkins,
    windowKey: "year",
  });

  await ctx.data.replaceUserLeaderboardSnapshots(
    userId,
    leaderboardEntries.map((entry) => ({
      user_id: entry.userId,
      board_type: entry.boardType,
      goal_category: entry.goalCategory,
      window_key: entry.windowKey,
      normalized_score: entry.normalizedScore,
      formula_explanation_json: entry.formulaExplanation,
    })),
  );

  return { newlyAwardedCount };
}
