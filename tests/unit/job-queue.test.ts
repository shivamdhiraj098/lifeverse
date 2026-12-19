import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "@/lib/errors";
import {
  buildJobIdempotencyKey,
  computeRetryBackoffMs,
  InlineDemoJobQueue,
  PersistentSupabaseJobQueue,
  type PersistentRpcClient,
} from "@/modules/jobs/job-queue";
import { toPublicExperienceDTO } from "@/modules/privacy/sanitizers";
import { DemoDataProvider } from "@/providers/data/demo-data-provider";
import { SEEDED_BADGE_DEFINITIONS } from "@/providers/data/seed-data";
import type { ProcessingJobRecord } from "@/types/domain";
import { runWorkerPollOnce } from "@/workers/job-worker-runner";

describe("Persistent Worker Job Queue & Illustrated Post Badge Filtering", () => {
  let tmpDir: string;
  let data: DemoDataProvider;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifeverse-jobs-"));
    data = new DemoDataProvider(tmpDir);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("handles exponential retry backoff and idempotent job lifecycle in InlineDemoJobQueue", async () => {
    expect(computeRetryBackoffMs(1)).toBe(15_000);
    expect(computeRetryBackoffMs(2)).toBe(30_000);
    expect(computeRetryBackoffMs(10)).toBe(15 * 60_000);

    const user = await data.registerAccount({
      email: "queue@example.com",
      password: "Password123!",
      username: "queue_user",
      displayName: "Queue User",
    });
    const period = await data.createAnalysisPeriod(user.actor.userId, {
      title: "Queue Period",
      selected_start_date: "2026-01-01",
      selected_end_date: "2026-01-31",
      optional_goal_input: null,
    });

    const queue = new InlineDemoJobQueue(data);
    const key = buildJobIdempotencyKey("ingest_and_analyze", period.id, "fp-1");
    const j1 = await queue.enqueue({
      userId: user.actor.userId,
      periodId: period.id,
      jobType: "ingest_and_analyze",
      idempotencyKey: key,
      payload: { periodId: period.id },
      maxAttempts: 2,
    });
    const j2 = await queue.enqueue({
      userId: user.actor.userId,
      periodId: period.id,
      jobType: "ingest_and_analyze",
      idempotencyKey: key,
      payload: { periodId: period.id },
      maxAttempts: 2,
    });
    expect(j1.id).toBe(j2.id);

    const running = await queue.markRunning(j1, 45, "Running analysis");
    expect(running.status).toBe("analyzing");
    const requeued = await queue.markFailed(running, "TRANSIENT", "Temporary 503", true);
    expect(requeued.status).toBe("queued");

    const attempt2 = { ...requeued, attempt_count: 2 };
    const permanentFail = await queue.markFailed(attempt2, "TRANSIENT", "Still down", true);
    expect(permanentFail.status).toBe("failed");
  });

  it("claims, completes, requeues transient errors, and terminates ValidationErrors via PersistentSupabaseJobQueue", async () => {
    const user = await data.registerAccount({
      email: "worker@example.com",
      password: "Password123!",
      username: "worker_user",
      displayName: "Worker User",
    });
    const store = new Map<string, ProcessingJobRecord>();
    const rpc: PersistentRpcClient = {
      claimNextProcessingJob: async (workerId, jobTypes, leaseTimeoutSeconds = 300) => {
        const nowMs = Date.now();
        for (const job of store.values()) {
          const matchesType = !jobTypes || jobTypes.includes(job.job_type);
          const hasAttemptsLeft = job.attempt_count < (job.max_attempts ?? 3);
          const isReadyQueued =
            job.status === "queued" &&
            (!job.next_run_at || Date.parse(job.next_run_at) <= nowMs);
          const isStaleLease =
            (job.status === "extracting" ||
              job.status === "indexing" ||
              job.status === "analyzing" ||
              job.status === "validating") &&
            Boolean(job.locked_at) &&
            Date.parse(job.locked_at!) < nowMs - leaseTimeoutSeconds * 1000;

          if (matchesType && hasAttemptsLeft && (isReadyQueued || isStaleLease)) {
            const updated: ProcessingJobRecord = {
              ...job,
              status: "analyzing",
              locked_by: workerId,
              locked_at: new Date(nowMs).toISOString(),
              attempt_count: job.attempt_count + 1,
            };
            store.set(job.id, updated);
            return updated;
          }
        }
        return null;
      },
      updateJobById: async (jobId, patch) => {
        const cur = store.get(jobId)!;
        const next = { ...cur, ...patch };
        store.set(jobId, next);
        return next;
      },
    };

    const queue = new PersistentSupabaseJobQueue(data, rpc);
    const seedJob = (id: string, jobType: ProcessingJobRecord["job_type"]): ProcessingJobRecord => ({
      id,
      user_id: user.actor.userId,
      period_id: null,
      job_type: jobType,
      status: "queued",
      progress_pct: 0,
      step_message: "Queued",
      idempotency_key: `key-${id}`,
      attempt_count: 0,
      result_entity_id: null,
      error_code: null,
      error_detail: null,
      max_attempts: 3,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    // 1. Idle when queue empty
    const idle = await runWorkerPollOnce({ workerId: "w1", queue, handlers: {} });
    expect(idle.claimed).toBe(false);
    expect(idle.status).toBe("idle");

    // 2. Successful completion
    store.set("job-ok", seedJob("job-ok", "generate_planner"));
    const okRes = await runWorkerPollOnce({
      workerId: "w1",
      queue,
      handlers: { generate_planner: async () => ({ resultEntityId: "plan-1" }) },
    });
    expect(okRes.status).toBe("completed");
    expect(store.get("job-ok")?.status).toBe("completed");
    expect(store.get("job-ok")?.result_entity_id).toBe("plan-1");

    // 3. Transient error re-queued for retry
    store.set("job-retry", seedJob("job-retry", "generate_life_game"));
    const retryRes = await runWorkerPollOnce({
      workerId: "w1",
      queue,
      handlers: {
        generate_life_game: async () => {
          throw new Error("Network flake");
        },
      },
    });
    expect(retryRes.status).toBe("failed_or_requeued");
    expect(store.get("job-retry")?.status).toBe("queued");

    // 4. Non-retryable ValidationError permanently fails
    store.set("job-bad", seedJob("job-bad", "generate_goal_quest"));
    await runWorkerPollOnce({
      workerId: "w1",
      queue,
      handlers: {
        generate_goal_quest: async () => {
          throw new ValidationError("Bad blueprint");
        },
      },
    });
    expect(store.get("job-bad")?.status).toBe("failed");

    // 5. Idempotent enqueue deduplication in PersistentSupabaseJobQueue
    const idempKey = buildJobIdempotencyKey("generate_planner", "scope-1", "fp-abc");
    const p1 = await queue.enqueue({
      userId: user.actor.userId,
      periodId: null,
      jobType: "generate_planner",
      idempotencyKey: idempKey,
      payload: { scope: "1" },
    });
    const p2 = await queue.enqueue({
      userId: user.actor.userId,
      periodId: null,
      jobType: "generate_planner",
      idempotencyKey: idempKey,
      payload: { scope: "1" },
    });
    expect(p1.id).toBe(p2.id);

    // 6. Stale-lease recovery after worker interruption (active lease blocks worker-2; expired lease gets reclaimed)
    store.clear();
    const freshLockJob: ProcessingJobRecord = {
      ...seedJob("job-interrupted", "generate_illustrated_post"),
      status: "analyzing",
      attempt_count: 1,
      locked_by: "worker-crashed",
      locked_at: new Date(Date.now() - 20_000).toISOString(), // 20s old (< 300s lease)
    };
    store.set(freshLockJob.id, freshLockJob);
    const blocked = await runWorkerPollOnce({
      workerId: "worker-2",
      queue,
      leaseTimeoutSeconds: 300,
      handlers: { generate_illustrated_post: async () => ({ resultEntityId: "post-recovered" }) },
    });
    expect(blocked.claimed).toBe(false);
    expect(blocked.status).toBe("idle");

    // Simulate lease expiry (10 minutes stale)
    store.set(freshLockJob.id, {
      ...freshLockJob,
      locked_at: new Date(Date.now() - 10 * 60_000).toISOString(),
    });
    const recovered = await runWorkerPollOnce({
      workerId: "worker-2",
      queue,
      leaseTimeoutSeconds: 300,
      handlers: { generate_illustrated_post: async () => ({ resultEntityId: "post-recovered" }) },
    });
    expect(recovered.claimed).toBe(true);
    expect(recovered.status).toBe("completed");
    expect(store.get("job-interrupted")?.attempt_count).toBe(2);
    expect(store.get("job-interrupted")?.status).toBe("completed");
    expect(store.get("job-interrupted")?.result_entity_id).toBe("post-recovered");
    expect(store.get("job-interrupted")?.locked_by).toBeNull();
  });

  it("displays ONLY badges explicitly attached to an Illustrated Post in public DTOs", () => {
    const defA = SEEDED_BADGE_DEFINITIONS[0]!;
    const defB = SEEDED_BADGE_DEFINITIONS[1]!;
    const creator = {
      id: "u-creator",
      username: "creator",
      display_name: "Creator",
      bio: "",
      avatar_storage_path: null,
      character_identity_json: {
        hairColor: "#000000",
        skinTone: "#f3c69f",
        outfitPrimary: "#2563eb",
        outfitAccent: "#facc15",
        hasGlasses: false,
        accessory: "none" as const,
        referenceVersion: 1,
      },
      profile_visibility: "public" as const,
      leaderboard_opt_in: false,
      show_progress_stats: true,
      show_badges: true,
      followers_count: 0,
      following_count: 0,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    const dto = toPublicExperienceDTO({
      experience: {
        id: "exp-1",
        public_slug: "post-1",
        user_id: "u-creator",
        period_id: null,
        experience_type: "illustrated_post",
        title: "Post",
        short_description: "Desc",
        date_range_label: "2026",
        visibility: "public",
        published_consent_at: "2026-01-01T00:00:00.000Z",
        revoked_at: null,
        cover_media_key: "k1",
        story_9x16_media_key: "k2",
        og_1200x630_media_key: "k3",
        generation_source: "local_deterministic_demo",
        likes_count: 0,
        comments_count: 0,
        plays_count: 0,
        created_at: "2026-01-01T00:00:00.000Z",
        published_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      creator,
      post: {
        id: "p-1",
        experience_id: "exp-1",
        user_id: "u-creator",
        headline: "Headline",
        caption: "Caption",
        date_label: "2026",
        illustration_media_key: "k1",
        style_preset: "pixel_16bit",
        character_seed_version: 1,
        attached_badge_ids: ["ub-a"],
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      attachedBadges: [
        {
          userBadge: {
            id: "ub-a",
            user_id: "u-creator",
            badge_id: defA.id,
            is_public: true,
            public_award_summary: "A",
            awarded_at: "2026-01-01T00:00:00.000Z",
          },
          definition: defA,
        },
        {
          userBadge: {
            id: "ub-b",
            user_id: "u-creator",
            badge_id: defB.id,
            is_public: true,
            public_award_summary: "B",
            awarded_at: "2026-01-01T00:00:00.000Z",
          },
          definition: defB,
        },
      ],
      viewerUserId: null,
      isViewerFollower: false,
    });

    expect(dto.illustratedPost?.badges).toHaveLength(1);
    expect(dto.illustratedPost?.badges[0]?.slug).toBe(defA.slug);
    expect(dto.story9x16MediaUrl).toBe("/api/media/exp-1/story-png");
  });
});
