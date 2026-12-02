import { randomUUID } from "node:crypto";

/**
 * Extracts a safe correlation ID from incoming headers or generates a fresh UUID v4.
 */
export function getOrCreateCorrelationId(headers?: Headers): string {
  const candidate = headers?.get("x-correlation-id")?.trim();
  if (candidate && /^[a-zA-Z0-9-]{8,64}$/.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

/**
 * Extracts the client IP address from reverse-proxy headers for rate-limiting buckets.
 */
export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp;
  }

  return "unknown";
}
