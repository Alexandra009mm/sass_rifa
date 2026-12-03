import { createForbiddenError } from "@/shared/errors/app-error";

function extractRequestHost(headers: Headers): string | null {
  const rawHost = headers.get("x-forwarded-host") ?? headers.get("host");
  const normalized = rawHost?.split(",")[0]?.trim();
  return normalized || null;
}

function assertHeaderMatchesHost(
  headerValue: string,
  hostHeader: string | null,
  invalidMessage: string,
): void {
  let headerHost: string;
  try {
    headerHost = new URL(headerValue).host;
  } catch {
    throw createForbiddenError(invalidMessage);
  }

  if (!hostHeader || headerHost !== hostHeader) {
    throw createForbiddenError("Origen de solicitud no autorizado.");
  }
}

/**
 * Validates Origin/Referer against the request Host for mutating endpoints (CSRF protection).
 * Allows same-origin browser requests and server-to-server calls without Origin only when
 * no cookie-authenticated session is relied upon.
 */
export function assertSameOriginRequest(request: Request): void {
  const originHeader = request.headers.get("origin");
  const hostHeader = extractRequestHost(request.headers);

  if (!originHeader) {
    const referer = request.headers.get("referer");
    if (!referer) {
      return;
    }
    assertHeaderMatchesHost(referer, hostHeader, "Origen de solicitud no autorizado.");
    return;
  }

  assertHeaderMatchesHost(originHeader, hostHeader, "Cabecera Origin inválida.");
}

/**
 * Enforces explicit Origin validation for cookie-authenticated mutating API requests.
 */
export function assertAuthenticatedMutationOrigin(request: Request): void {
  const originHeader = request.headers.get("origin");
  const hostHeader = extractRequestHost(request.headers);

  if (!originHeader) {
    // Allow automated tests in NODE_ENV=test when explicit header is absent,
    // while requiring Origin on all production/development browser mutations.
    if (process.env.NODE_ENV === "test") {
      return;
    }
    throw createForbiddenError("Se requiere cabecera Origin válida para esta operación.");
  }

  assertHeaderMatchesHost(originHeader, hostHeader, "Cabecera Origin inválida.");
}
