import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthorizationError,
  ConfigurationRequiredError,
  RateLimitError,
  toApiErrorResponse,
  ValidationError,
} from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { DemoAIProvider } from "@/providers/ai/demo-provider";
import { GeminiAIProvider } from "@/providers/ai/gemini-provider";
import type { AIProvider } from "@/providers/ai/types";
import { DemoDataProvider } from "@/providers/data/demo-data-provider";
import { DemoImageProvider } from "@/providers/image/image-providers";
import {
  generateIllustratedPostExperience,
  runPeriodHistoryAnalysis,
  updateIllustratedPostContent,
  type ServiceContext,
} from "@/services/lifeverse-service";
import { PublishExperienceInputSchema } from "@/types/schemas";

describe("Failure Modes, Rate Limiting, Provider Errors & Post Edit Regeneration", () => {
  let tmpDir: string;
  let data: DemoDataProvider;
  let ctx: ServiceContext;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifeverse-fail-"));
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
    vi.unstubAllEnvs();
  });

  it("returns 503 CONFIGURATION_REQUIRED without leaking secrets when credentials are absent", async () => {
    const err = new ConfigurationRequiredError("Gemini key missing", ["GEMINI_API_KEY"]);
    const resp = toApiErrorResponse(err);
    expect(resp.status).toBe(503);
    const body = (await resp.json()) as { error: { code: string; details: { missingVariables: string[] } } };
    expect(body.error.code).toBe("CONFIGURATION_REQUIRED");
    expect(body.error.details.missingVariables).toEqual(["GEMINI_API_KEY"]);

    vi.stubEnv("GEMINI_API_KEY", "");
    expect(() => new GeminiAIProvider()).toThrow(ConfigurationRequiredError);
  });

  it("enforces rate limits with 429 and Retry-After header", async () => {
    const policy = { keyPrefix: "test-ai", windowMs: 10_000, maxRequests: 2 };
    enforceRateLimit("user-1", policy, 1_000);
    enforceRateLimit("user-1", policy, 2_000);

    let caught: unknown;
    try {
      enforceRateLimit("user-1", policy, 3_000);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(RateLimitError);
    const resp = toApiErrorResponse(caught);
    expect(resp.status).toBe(429);
    expect(Number(resp.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("rejects publishing requests lacking explicit user consent", () => {
    expect(PublishExperienceInputSchema.safeParse({ visibility: "public" }).success).toBe(false);
    expect(
      PublishExperienceInputSchema.safeParse({
        visibility: "public",
        explicitConsentConfirmed: false,
      }).success,
    ).toBe(false);
    expect(
      PublishExperienceInputSchema.safeParse({
        visibility: "public",
        explicitConsentConfirmed: true,
      }).success,
    ).toBe(true);
  });

  it("transitions period and processing job to failed state on AI timeout or malformed JSON", async () => {
    const user = await data.registerAccount({
      email: "timeout@example.com",
      password: "Password123!",
      username: "timeout_user",
      displayName: "Timeout User",
    });
    const period = await data.createAnalysisPeriod(user.actor.userId, {
      title: "Timeout Period",
      selected_start_date: "2026-01-01",
      selected_end_date: "2026-01-31",
      optional_goal_input: null,
    });

    const failingAI: AIProvider = {
      source: "gemini_live",
      isConfiguredForLiveAI: true,
      embedTexts: async () => [],
      analyzeHistory: async () => {
        throw new ValidationError("Gemini returned malformed JSON for history analysis.");
      },
      answerHistoryQuestion: async () => {
        throw new Error("Simulated network timeout");
      },
      generateNextYearPlan: async () => {
        throw new Error("Simulated network timeout");
      },
      generateGameBlueprint: async () => {
        throw new Error("Simulated network timeout");
      },
    };

    await expect(
      runPeriodHistoryAnalysis({ ...ctx, ai: failingAI }, user.actor.userId, period.id),
    ).rejects.toThrow(/malformed JSON/i);

    const updatedPeriod = await data.getAnalysisPeriodForOwner(user.actor.userId, period.id);
    expect(updatedPeriod.analysis_status).toBe("failed");

    const jobs = await data.listProcessingJobs(user.actor.userId, period.id);
    expect(jobs[0]?.status).toBe("failed");
    expect(jobs[0]?.error_code).toBe("ANALYSIS_FAILED");
  });

  it("regenerates stored illustration, story, and OG media on post edit and blocks non-owners", async () => {
    const owner = await data.registerAccount({
      email: "editor@example.com",
      password: "Password123!",
      username: "editor_user",
      displayName: "Editor User",
    });
    const intruder = await data.registerAccount({
      email: "intruder@example.com",
      password: "Password123!",
      username: "intruder_user",
      displayName: "Intruder User",
    });
    const period = await data.createAnalysisPeriod(owner.actor.userId, {
      title: "Post Period",
      selected_start_date: "2026-01-01",
      selected_end_date: "2026-03-31",
      optional_goal_input: null,
    });

    const draft = await generateIllustratedPostExperience(ctx, {
      actorUserId: owner.actor.userId,
      periodId: period.id,
      headline: "Initial Draft Headline",
      caption: "Initial caption text",
      dateLabel: "Feb 2026",
      stylePreset: "pixel_16bit",
      attachedBadgeIds: [],
    });

    await expect(
      updateIllustratedPostContent(ctx, {
        actorUserId: intruder.actor.userId,
        experienceId: draft.experience.id,
        headline: "Hijacked Title",
      }),
    ).rejects.toThrow(AuthorizationError);

    const updated = await updateIllustratedPostContent(ctx, {
      actorUserId: owner.actor.userId,
      experienceId: draft.experience.id,
      headline: "Updated Milestone Headline",
      caption: "Refined milestone story",
      stylePreset: "arcade_poster",
    });

    expect(updated.post.headline).toBe("Updated Milestone Headline");
    expect(updated.post.style_preset).toBe("arcade_poster");

    const illMedia = await data.getPrivateMedia("experience-media", updated.post.illustration_media_key);
    expect(illMedia?.bytes.toString("utf8")).toContain("Updated Milestone Headline");

    const storyMedia = await data.getPrivateMedia("experience-media", updated.experience.story_9x16_media_key!);
    expect(storyMedia?.bytes.toString("utf8")).toContain("Updated Milestone Headline");

    const ogMedia = await data.getPrivateMedia("experience-media", updated.experience.og_1200x630_media_key!);
    expect(ogMedia?.bytes.toString("utf8")).toContain("Updated Milestone Headline");
  });
});
