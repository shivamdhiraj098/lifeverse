import crypto from "node:crypto";
import type { DataProvider } from "@/providers/data/types";
import type { ProcessingJobRecord } from "@/types/domain";

export type JobType = ProcessingJobRecord["job_type"];

export interface EnqueueJobInput {
  userId: string;
  periodId: string | null;
  jobType: JobType;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
}

export interface JobQueueAdapter {
  readonly mode: "inline_demo" | "persistent_supabase";
  enqueue(input: EnqueueJobInput): Promise<ProcessingJobRecord>;
  markRunning(job: ProcessingJobRecord, progressPct: number, stepMessage: string): Promise<ProcessingJobRecord>;
  markCompleted(job: ProcessingJobRecord, resultEntityId: string | null, stepMessage?: string): Promise<ProcessingJobRecord>;
  markFailed(
    job: ProcessingJobRecord,
    errorCode: string,
    errorDetail: string,
    retryable?: boolean,
  ): Promise<ProcessingJobRecord>;
  claimNext(workerId: string, jobTypes?: JobType[], leaseTimeoutSeconds?: number): Promise<ProcessingJobRecord | null>;
  listJobsForUser(userId: string, periodId?: string): Promise<ProcessingJobRecord[]>;
}

/**
 * Exponential backoff delay for retryable persistent-worker job failures.
 * Base 15s, capped at 15 minutes.
 */
export function computeRetryBackoffMs(attemptCount: number): number {
  const safeAttempt = Math.max(1, Math.min(8, attemptCount));
  return Math.min(15 * 60_000, 15_000 * 2 ** (safeAttempt - 1));
}

/**
 * Local demo / single-node inline adapter backed by `DataProvider.processing_jobs`.
 * Preserves full status/progress/retry metadata without needing a separate worker daemon.
 */
export class InlineDemoJobQueue implements JobQueueAdapter {
  public readonly mode = "inline_demo" as const;

  constructor(private readonly data: DataProvider) {}

  public async enqueue(input: EnqueueJobInput): Promise<ProcessingJobRecord> {
    return this.data.upsertProcessingJob(input.userId, {
      user_id: input.userId,
      period_id: input.periodId,
      job_type: input.jobType,
      status: "queued",
      progress_pct: 5,
      step_message: "Queued for processing",
      idempotency_key: input.idempotencyKey,
      attempt_count: 0,
      result_entity_id: null,
      error_code: null,
      error_detail: null,
      payload_json: input.payload,
      max_attempts: input.maxAttempts ?? 3,
      next_run_at: new Date().toISOString(),
      locked_at: null,
      locked_by: null,
    });
  }

  public async markRunning(
    job: ProcessingJobRecord,
    progressPct: number,
    stepMessage: string,
  ): Promise<ProcessingJobRecord> {
    return this.data.upsertProcessingJob(job.user_id, {
      ...job,
      status: progressPct >= 70 ? "validating" : "analyzing",
      progress_pct: Math.min(99, Math.max(5, progressPct)),
      step_message: stepMessage,
      attempt_count: Math.max(1, job.attempt_count),
      locked_at: new Date().toISOString(),
      locked_by: "inline-request-runner",
    });
  }

  public async markCompleted(
    job: ProcessingJobRecord,
    resultEntityId: string | null,
    stepMessage = "Completed",
  ): Promise<ProcessingJobRecord> {
    return this.data.upsertProcessingJob(job.user_id, {
      ...job,
      status: "completed",
      progress_pct: 100,
      step_message: stepMessage,
      result_entity_id: resultEntityId,
      error_code: null,
      error_detail: null,
      locked_at: null,
      locked_by: null,
    });
  }

  public async markFailed(
    job: ProcessingJobRecord,
    errorCode: string,
    errorDetail: string,
    retryable = false,
  ): Promise<ProcessingJobRecord> {
    const maxAttempts = job.max_attempts ?? 3;
    const shouldRequeue = retryable && job.attempt_count < maxAttempts;
    const nextRunAt = shouldRequeue
      ? new Date(Date.now() + computeRetryBackoffMs(job.attempt_count)).toISOString()
      : new Date().toISOString();

    return this.data.upsertProcessingJob(job.user_id, {
      ...job,
      status: shouldRequeue ? "queued" : "failed",
      step_message: shouldRequeue ? "Scheduled for retry" : "Failed",
      error_code: errorCode,
      error_detail: errorDetail.slice(0, 800),
      next_run_at: nextRunAt,
      locked_at: null,
      locked_by: null,
    });
  }

  public async claimNext(workerId: string, jobTypes?: JobType[]): Promise<ProcessingJobRecord | null> {
    // Inline demo mode runs jobs immediately inside route handlers; this stub satisfies
    // the shared queue contract cleanly without leaving deadlocks.
    void workerId;
    void jobTypes;
    return null;
  }

  public async listJobsForUser(userId: string, periodId?: string): Promise<ProcessingJobRecord[]> {
    return this.data.listProcessingJobs(userId, periodId);
  }
}

export function buildJobIdempotencyKey(jobType: JobType, scopeId: string, fingerprint: string): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${jobType}:${scopeId}:${fingerprint}`)
    .digest("hex")
    .slice(0, 24);
  return `${jobType}:${scopeId}:${hash}`;
}

export interface PersistentRpcClient {
  claimNextProcessingJob(
    workerId: string,
    jobTypes: JobType[] | null,
    leaseTimeoutSeconds: number,
  ): Promise<ProcessingJobRecord | null>;
  updateJobById(jobId: string, patch: Partial<ProcessingJobRecord>): Promise<ProcessingJobRecord>;
}

/**
 * Production persistent worker queue adapter backed by Postgres `FOR UPDATE SKIP LOCKED`
 * RPC (`public.claim_next_processing_job` in migration 004).
 */
export class PersistentSupabaseJobQueue implements JobQueueAdapter {
  public readonly mode = "persistent_supabase" as const;

  constructor(
    private readonly data: DataProvider,
    private readonly rpc: PersistentRpcClient,
  ) {}

  public async enqueue(input: EnqueueJobInput): Promise<ProcessingJobRecord> {
    return this.data.upsertProcessingJob(input.userId, {
      user_id: input.userId,
      period_id: input.periodId,
      job_type: input.jobType,
      status: "queued",
      progress_pct: 0,
      step_message: "Queued for background worker",
      idempotency_key: input.idempotencyKey,
      attempt_count: 0,
      result_entity_id: null,
      error_code: null,
      error_detail: null,
      payload_json: input.payload,
      max_attempts: input.maxAttempts ?? 3,
      next_run_at: new Date().toISOString(),
      locked_at: null,
      locked_by: null,
    });
  }

  public async markRunning(
    job: ProcessingJobRecord,
    progressPct: number,
    stepMessage: string,
  ): Promise<ProcessingJobRecord> {
    return this.rpc.updateJobById(job.id, {
      status: progressPct >= 70 ? "validating" : "analyzing",
      progress_pct: Math.min(99, Math.max(5, progressPct)),
      step_message: stepMessage,
    });
  }

  public async markCompleted(
    job: ProcessingJobRecord,
    resultEntityId: string | null,
    stepMessage = "Completed",
  ): Promise<ProcessingJobRecord> {
    return this.rpc.updateJobById(job.id, {
      status: "completed",
      progress_pct: 100,
      step_message: stepMessage,
      result_entity_id: resultEntityId,
      error_code: null,
      error_detail: null,
      locked_at: null,
      locked_by: null,
    });
  }

  public async markFailed(
    job: ProcessingJobRecord,
    errorCode: string,
    errorDetail: string,
    retryable = true,
  ): Promise<ProcessingJobRecord> {
    const maxAttempts = job.max_attempts ?? 3;
    const shouldRequeue = retryable && job.attempt_count < maxAttempts;
    return this.rpc.updateJobById(job.id, {
      status: shouldRequeue ? "queued" : "failed",
      step_message: shouldRequeue
        ? `Retrying after transient failure (attempt ${job.attempt_count}/${maxAttempts})`
        : "Failed permanently after max attempts",
      error_code: errorCode,
      error_detail: errorDetail.slice(0, 800),
      next_run_at: shouldRequeue
        ? new Date(Date.now() + computeRetryBackoffMs(job.attempt_count)).toISOString()
        : new Date().toISOString(),
      locked_at: null,
      locked_by: null,
    });
  }

  public async claimNext(
    workerId: string,
    jobTypes?: JobType[],
    leaseTimeoutSeconds = 300,
  ): Promise<ProcessingJobRecord | null> {
    return this.rpc.claimNextProcessingJob(workerId, jobTypes ?? null, leaseTimeoutSeconds);
  }

  public async listJobsForUser(userId: string, periodId?: string): Promise<ProcessingJobRecord[]> {
    return this.data.listProcessingJobs(userId, periodId);
  }
}
