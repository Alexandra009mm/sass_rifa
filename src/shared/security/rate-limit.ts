import { sql } from "drizzle-orm";
import { withServerExecutor } from "@/infrastructure/database/client";
import { createRateLimitError } from "@/shared/errors/app-error";

export interface RateLimitPolicy {
  key: string;
  maxHits: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  currentHits: number;
  resetAt: Date;
}

/**
 * Enforces serverless-safe rate limiting backed by PostgreSQL `rate_limit_buckets`.
 */
export async function checkRateLimit(policy: RateLimitPolicy): Promise<RateLimitResult> {
  const rows = await withServerExecutor(async (tx) => {
    const result = await tx.execute<{
      allowed: boolean;
      current_hits: number;
      reset_at: Date | string;
    }>(
      sql`SELECT allowed, current_hits, reset_at FROM private.consume_rate_limit(${policy.key}, ${policy.maxHits}, ${policy.windowSeconds})`,
    );

    return result;
  });

  const row = rows[0];
  if (!row) {
    throw new Error("Rate limit bucket execution returned no rows.");
  }

  return {
    allowed: Boolean(row.allowed),
    currentHits: Number(row.current_hits),
    resetAt: row.reset_at instanceof Date ? row.reset_at : new Date(row.reset_at),
  };
}

/**
 * Checks a rate limit bucket and throws a structured 429 AppError if exceeded.
 */
export async function enforceRateLimit(policy: RateLimitPolicy): Promise<void> {
  const outcome = await checkRateLimit(policy);
  if (!outcome.allowed) {
    throw createRateLimitError();
  }
}
