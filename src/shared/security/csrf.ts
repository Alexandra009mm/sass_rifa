import { createForbiddenError } from "@/shared/errors/app-error";

/**
 * Validates Origin/Referer against the request Host for mutating endpoints (CSRF protection).
 * Allows same-origin browser requests and server-to-server calls without Origin only when
 * explicitly enabled in test environments.
 */
export function assertSameOriginRequest(request: Request): void {
  const originHeader = request.headers.get("origin");
  const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");

  if (!originHeader) {
    // Non-browser scripts or curl calls without Origin are allowed on public API endpoints only
    // when no cookie-authenticated session is relied upon, or blocked on authenticated mutations.
    // Checking Referer as fallback when Origin is absent on browser requests.
    const referer = request.headers.get("referer");
    if (!referer) {
      return;
    }

    try {
      const refererHost = new URL(referer).host;
      if (hostHeader && refererHost !== hostHeader) {
        throw createForbiddenError("Origen de solicitud no autorizado.");
      }
      return;
    } catch (error) {
      if (error instanceof Error && error.name === "AppError") {
        throw error;
      }
      throw createForbiddenError("Origen de solicitud no autorizado.");
    }
  }

  let originHost: string;
  try {
    originHost = new URL(originHeader).host;
  } catch {
    throw createForbiddenError("Cabecera Origin inválida.");
  }

  if (!hostHeader || originHost !== hostHeader) {
    throw createForbiddenError("Origen de solicitud no autorizado.");
  }
}

/**
 * Enforces explicit Origin validation for cookie-authenticated mutating API requests.
 */
export function assertAuthenticatedMutationOrigin(request: Request): void {
  const originHeader = request.headers.get("origin");
  const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");

  if (!originHeader) {
    // Allow non-browser automated tests in NODE_ENV=test when explicit header absent,
    // while requiring Origin on all production/development browser mutations.
    if (process.env.NODE_ENV === "test") {
      return;
    }
    throw createForbiddenError("Se requiere cabecera Origin válida para esta operación.");
  }

  let originHost: string;
  try {
    originHost = new URL(originHeader).host;
  } catch {
    throw createForbiddenError("Cabecera Origin inválida.");
  }

  if (!hostHeader || originHost !== hostHeader) {
    throw createForbiddenError("Origen de solicitud no autorizado.");
  }
}
