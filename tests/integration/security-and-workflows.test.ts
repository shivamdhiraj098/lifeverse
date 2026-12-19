import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertDataBackendConfigured } from "@/config/env";
import {
  AuthorizationError,
  ConfigurationRequiredError,
  RevokedExperienceError,
} from "@/lib/errors";
import { toPublicExperienceDTO } from "@/modules/privacy/sanitizers";
import { DemoAIProvider } from "@/providers/ai/demo-provider";
import { DemoDataProvider } from "@/providers/data/demo-data-provider";
import { SAMPLE_DEMO_JOURNAL_MD } from "@/providers/data/seed-data";
import { DemoImageProvider } from "@/providers/image/image-providers";
import {
  askPersonalHistoryChatbot,
  generateIllustratedPostExperience,
  generatePeriodNextYearPlan,
  generatePlayableGameExperience,
  ingestDocumentIntoPeriod,
  runPeriodHistoryAnalysis,
  type ServiceContext,
} from "@/services/lifeverse-service";

describe("End-to-End Domain Integration, Cross-User Security Boundaries & Production Fail-Closed", () => {
  let tmpDir: string;
  let data: DemoDataProvider;
  let ctx: ServiceContext;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifeverse-int-"));
    data = new DemoDataProvider(tmpDir);
    ctx = {
      data,
      ai: new DemoAIProvider(),
      image: new DemoImageProvider(),
      appUrl: "http://localhost:3000",
    };
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("refuses to silently fall back to demo mode in production when Supabase credentials are missing", () => {
    expect(() =>
      assertDataBackendConfigured({
        NODE_ENV: "production",
        LIFEVERSE_DEMO_MODE: undefined,
        LIFEVERSE_ALLOW_DEMO_IN_PRODUCTION: "false",
        NEXT_PUBLIC_SUPABASE_URL: "",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      }),
    ).toThrow(ConfigurationRequiredError);
  });

  it("executes full private-to-public workflow while enforcing cross-record IDOR checks, independent Goal Quest, and link revocation", async () => {
    const alice = await data.registerAccount({
      email: "alice@example.com",
      password: "StrongPassword123!",
      username: "alice_builder",
      displayName: "Alice Builder",
    });
    const bob = await data.registerAccount({
      email: "bob@example.com",
      password: "StrongPassword123!",
      username: "bob_visitor",
      displayName: "Bob Visitor",
    });

    // Leaderboard participation must default to false (Correction #5)
    expect(alice.profile.leaderboard_opt_in).toBe(false);

    const period = await data.createAnalysisPeriod(alice.actor.userId, {
      title: "Alice 2026 Full Year Window",
      selected_start_date: "2026-01-01",
      selected_end_date: "2026-12-31",
      optional_goal_input: "Launch my own indie SaaS company",
    });

    // Bob attempting IDOR access on Alice's period MUST fail
    await expect(data.getAnalysisPeriodForOwner(bob.actor.userId, period.id)).rejects.toThrow(
      AuthorizationError,
    );

    const ingested = await ingestDocumentIntoPeriod(ctx, {
      actorUserId: alice.actor.userId,
      periodId: period.id,
      filename: "q1-journal.md",
      mimeType: "text/markdown",
      sourceKind: "journal",
      buffer: Buffer.from(SAMPLE_DEMO_JOURNAL_MD, "utf8"),
    });
    expect(ingested.insertedRecordsCount).toBe(5);
    expect(ingested.coverage.coveredMonthsCount).toBe(3);

    const analysis = await runPeriodHistoryAnalysis(ctx, alice.actor.userId, period.id);
    expect(analysis.period.analysis_status).toBe("completed");
    expect(analysis.insights.length).toBeGreaterThanOrEqual(15);

    // Ask Your Life chatbot + cross-user thread isolation
    const chatRes = await askPersonalHistoryChatbot(ctx, {
      actorUserId: alice.actor.userId,
      periodId: period.id,
      question: "Why was March so stressful?",
    });
    expect(chatRes.assistantMessage.citations.length).toBeGreaterThan(0);
    await expect(data.listChatMessages(bob.actor.userId, chatRes.thread.id)).rejects.toThrow(
      AuthorizationError,
    );

    // Next Year Planner & unpublished goal privacy
    const recs = await generatePeriodNextYearPlan(ctx, alice.actor.userId, period.id);
    expect(recs.map((r) => r.action_bucket).sort()).toEqual(["CONTINUE", "IMPROVE", "START", "STOP"]);

    const privateGoal = await data.createGoal(alice.actor.userId, {
      user_id: alice.actor.userId,
      source_recommendation_id: recs[0]!.id,
      title: "Private Career Goal",
      description: "Must never leak publicly",
      goal_category: "entrepreneurship",
      status: "active",
      progress_pct: 40,
      target_date: "2026-12-01",
      completed_at: null,
      is_public: false,
    });
    expect(await data.listPublicGoalsForUser(alice.actor.userId)).toHaveLength(0);
    expect(privateGoal.is_public).toBe(false);

    // Generate Life Game AND Independent Optional Goal Quest + Illustrated Post
    const lifeGameDraft = await generatePlayableGameExperience(ctx, {
      actorUserId: alice.actor.userId,
      periodId: period.id,
      gameMode: "life_game",
      themeId: "retro_city",
      desiredLevelCount: 4,
      stagesPerLevel: 1,
    });

    const goalQuestDraft = await generatePlayableGameExperience(ctx, {
      actorUserId: alice.actor.userId,
      periodId: period.id,
      gameMode: "goal_quest",
      themeId: "emerald_valley",
      desiredLevelCount: 3,
      stagesPerLevel: 1,
    });

    const postDraft = await generateIllustratedPostExperience(ctx, {
      actorUserId: alice.actor.userId,
      periodId: period.id,
      headline: "Shipped PixelHabit Beta",
      caption: "Focused execution in Q1 2026.",
      dateLabel: "March 2026",
      stylePreset: "pixel_16bit",
      attachedBadgeIds: [],
    });

    expect(lifeGameDraft.experience.id).not.toBe(goalQuestDraft.experience.id);
    expect(postDraft.experience.visibility).toBe("private_draft");

    // Bob cannot read private blueprint evidence links or private draft
    await expect(
      data.listOwnerBlueprintEvidenceLinks(bob.actor.userId, lifeGameDraft.blueprint.id),
    ).rejects.toThrow(AuthorizationError);

    // Alice publishes Life Game with explicit consent
    const published = await data.publishExperienceWithConsent(
      alice.actor.userId,
      lifeGameDraft.experience.id,
      "public",
    );
    expect(published.visibility).toBe("public");
    expect(published.published_consent_at).not.toBeNull();

    // Bob can now view sanitized public DTO (without raw period_id or storage keys)
    const publicDto = toPublicExperienceDTO({
      experience: published,
      creator: alice.profile,
      blueprint: lifeGameDraft.blueprint,
      viewerUserId: bob.actor.userId,
      isViewerFollower: false,
    });
    expect(publicDto.publicSlug).toBe(published.public_slug);
    expect("period_id" in publicDto).toBe(false);

    // Bob cannot revoke Alice's link
    await expect(
      data.revokePublishedExperience(bob.actor.userId, published.id),
    ).rejects.toThrow(AuthorizationError);

    // Alice revokes link -> Bob immediately gets 410 RevokedExperienceError
    const revoked = await data.revokePublishedExperience(alice.actor.userId, published.id);
    expect(() =>
      toPublicExperienceDTO({
        experience: revoked,
        creator: alice.profile,
        blueprint: lifeGameDraft.blueprint,
        viewerUserId: bob.actor.userId,
        isViewerFollower: false,
      }),
    ).toThrow(RevokedExperienceError);

    // Complete account & personal data deletion
    await data.deleteAccountAndAllData(alice.actor.userId);
    expect(await data.getProfileById(alice.actor.userId)).toBeNull();
    expect(await data.getExperienceById(published.id)).toBeNull();
  });
});
