-- ============================================================================
-- LIFEVERSE MIGRATION 004:
-- 1. Expand private `raw-uploads` bucket MIME allowlist for PDF & DOCX
-- 2. Prepare `processing_jobs` for persistent worker lease claiming
--    (`FOR UPDATE SKIP LOCKED`) with retries, backoff, and payload envelope
-- ============================================================================

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/calendar',
  'application/json',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]
WHERE id = 'raw-uploads';

ALTER TABLE public.processing_jobs
  ADD COLUMN IF NOT EXISTS payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS max_attempts INT NOT NULL DEFAULT 3 CHECK (max_attempts >= 1 AND max_attempts <= 10),
  ADD COLUMN IF NOT EXISTS next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked_by TEXT;

CREATE INDEX IF NOT EXISTS idx_processing_jobs_worker_claim
  ON public.processing_jobs(status, next_run_at ASC, created_at ASC)
  WHERE status = 'queued';

CREATE INDEX IF NOT EXISTS idx_processing_jobs_stale_leases
  ON public.processing_jobs(locked_at ASC)
  WHERE locked_at IS NOT NULL AND status IN ('extracting', 'indexing', 'analyzing', 'validating');

-- Atomic worker claim function executed exclusively by trusted backend workers
-- using the service-role key. Reclaims both queued jobs ready to run and
-- stale leases older than p_lease_timeout_seconds.
CREATE OR REPLACE FUNCTION public.claim_next_processing_job(
  p_worker_id TEXT,
  p_job_types TEXT[] DEFAULT NULL,
  p_lease_timeout_seconds INT DEFAULT 300
)
RETURNS SETOF public.processing_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job_id UUID;
BEGIN
  SELECT pj.id INTO v_job_id
  FROM public.processing_jobs pj
  WHERE (
      (pj.status = 'queued' AND pj.next_run_at <= NOW())
      OR (
        pj.status IN ('extracting', 'indexing', 'analyzing', 'validating')
        AND pj.locked_at IS NOT NULL
        AND pj.locked_at < NOW() - make_interval(secs => p_lease_timeout_seconds)
      )
    )
    AND pj.attempt_count < pj.max_attempts
    AND (p_job_types IS NULL OR pj.job_type = ANY(p_job_types))
  ORDER BY pj.next_run_at ASC, pj.created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_job_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE public.processing_jobs
  SET
    status = 'analyzing',
    locked_at = NOW(),
    locked_by = p_worker_id,
    attempt_count = attempt_count + 1,
    step_message = 'Claimed by persistent worker ' || p_worker_id,
    updated_at = NOW()
  WHERE id = v_job_id
  RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_next_processing_job(TEXT, TEXT[], INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_next_processing_job(TEXT, TEXT[], INT) TO service_role;
