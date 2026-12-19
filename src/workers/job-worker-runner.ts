import type { JobQueueAdapter, JobType } from "@/modules/jobs/job-queue";
import type { ProcessingJobRecord } from "@/types/domain";

export type WorkerJobHandler = (job: ProcessingJobRecord) => Promise<{ resultEntityId: string | null }>;

export interface WorkerPollOutcome {
  claimed: boolean;
  jobId: string | null;
  status: "idle" | "completed" | "failed_or_requeued";
  error?: string;
}

/**
 * Single-tick persistent background worker executor.
 * Designed to be run by a standalone worker process (Fly/Railway/cron/container)
 * holding `PersistentSupabaseJobQueue` with `SUPABASE_SERVICE_ROLE_KEY`.
 */
export async function runWorkerPollOnce(params: {
  workerId: string;
  queue: JobQueueAdapter;
  handlers: Partial<Record<JobType, WorkerJobHandler>>;
  leaseTimeoutSeconds?: number;
}): Promise<WorkerPollOutcome> {
  const registeredTypes = Object.keys(params.handlers) as JobType[];
  const job = await params.queue.claimNext(
    params.workerId,
    registeredTypes.length > 0 ? registeredTypes : undefined,
    params.leaseTimeoutSeconds ?? 300,
  );

  if (!job) {
    return { claimed: false, jobId: null, status: "idle" };
  }

  const handler = params.handlers[job.job_type];
  if (!handler) {
    await params.queue.markFailed(
      job,
      "UNSUPPORTED_JOB_TYPE",
      `No worker handler registered for job type "${job.job_type}".`,
      false,
    );
    return {
      claimed: true,
      jobId: job.id,
      status: "failed_or_requeued",
      error: `Missing handler for ${job.job_type}`,
    };
  }

  try {
    const result = await handler(job);
    await params.queue.markCompleted(job, result.resultEntityId, "Completed by background worker");
    return { claimed: true, jobId: job.id, status: "completed" };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown worker error";
    const isValidation = err instanceof Error && err.name === "ValidationError";
    await params.queue.markFailed(job, isValidation ? "VALIDATION_ERROR" : "WORKER_ERROR", message, !isValidation);
    return {
      claimed: true,
      jobId: job.id,
      status: "failed_or_requeued",
      error: message,
    };
  }
}
