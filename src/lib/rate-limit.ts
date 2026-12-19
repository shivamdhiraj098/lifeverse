import { RateLimitError } from "@/lib/errors";

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

export interface RateLimitPolicy {
  keyPrefix: string;
  windowMs: number;
  maxRequests: number;
}

export const RATE_POLICIES = {
  auth: { keyPrefix: "auth", windowMs: 60_000, maxRequests: 25 },
  upload: { keyPrefix: "upload", windowMs: 60_000, maxRequests: 30 },
  aiHeavy: { keyPrefix: "ai", windowMs: 60_000, maxRequests: 20 },
  chat: { keyPrefix: "chat", windowMs: 60_000, maxRequests: 40 },
  socialWrite: { keyPrefix: "social", windowMs: 60_000, maxRequests: 60 },
} as const satisfies Record<string, RateLimitPolicy>;

export function enforceRateLimit(actorKey: string, policy: RateLimitPolicy, nowMs = Date.now()): void {
  const compositeKey = `${policy.keyPrefix}:${actorKey}`;
  const cutoff = nowMs - policy.windowMs;
  const existing = buckets.get(compositeKey);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= policy.maxRequests) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + policy.windowMs - nowMs) / 1000));
    throw new RateLimitError(retryAfterSeconds);
  }

  recent.push(nowMs);
  buckets.set(compositeKey, { timestamps: recent });
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
