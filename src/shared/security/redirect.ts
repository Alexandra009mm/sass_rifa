const ALLOWED_REDIRECT_PREFIXES = [
  "/admin",
  "/dashboard",
  "/mfa",
  "/login",
  "/set-password",
  "/r/",
] as const;

/**
 * Sanitizes internal redirect targets to prevent Open Redirect vulnerabilities.
 * Rejects protocol-relative URLs, external origins, and backslashes.
 */
export function sanitizeInternalRedirect(
  target: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!target) {
    return fallback;
  }

  const trimmed = target.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }

  // Verify the path belongs to an explicitly allowed internal route prefix.
  const isAllowed = ALLOWED_REDIRECT_PREFIXES.some(
    (prefix) => trimmed === prefix || trimmed.startsWith(prefix),
  );

  return isAllowed ? trimmed : fallback;
}
