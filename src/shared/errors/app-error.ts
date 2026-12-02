export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "MFA_REQUIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "IDEMPOTENCY_CONFLICT"
  | "RATE_LIMITED"
  | "INVALID_STATE_TRANSITION"
  | "INTERNAL_ERROR";

export interface AppErrorOptions {
  code: ErrorCode;
  statusCode: number;
  publicMessage: string;
  internalMessage?: string;
  details?: Record<string, string[]>;
  cause?: unknown;
}

/**
 * Structured domain/application error separating safe Spanish UI messages from internal diagnostics.
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly publicMessage: string;
  public readonly details?: Record<string, string[]>;

  constructor(options: AppErrorOptions) {
    super(options.internalMessage ?? options.publicMessage, { cause: options.cause });
    this.name = "AppError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.publicMessage = options.publicMessage;
    if (options.details) {
      this.details = options.details;
    }
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function createValidationError(
  publicMessage = "Revisa los datos ingresados e intenta de nuevo.",
  details?: Record<string, string[]>,
): AppError {
  return new AppError({
    code: "VALIDATION_ERROR",
    statusCode: 400,
    publicMessage,
    details,
  });
}

export function createUnauthorizedError(
  publicMessage = "Debes iniciar sesión para continuar.",
): AppError {
  return new AppError({
    code: "UNAUTHORIZED",
    statusCode: 401,
    publicMessage,
  });
}

export function createMfaRequiredError(
  publicMessage = "Se requiere verificación en dos pasos (MFA) para acceder a esta sección.",
): AppError {
  return new AppError({
    code: "MFA_REQUIRED",
    statusCode: 403,
    publicMessage,
  });
}

export function createForbiddenError(
  publicMessage = "No tienes permisos para realizar esta operación.",
): AppError {
  return new AppError({
    code: "FORBIDDEN",
    statusCode: 403,
    publicMessage,
  });
}

export function createNotFoundError(
  publicMessage = "El recurso solicitado no fue encontrado.",
): AppError {
  return new AppError({
    code: "NOT_FOUND",
    statusCode: 404,
    publicMessage,
  });
}

export function createConflictError(
  publicMessage: string,
  code: "CONFLICT" | "IDEMPOTENCY_CONFLICT" | "INVALID_STATE_TRANSITION" = "CONFLICT",
): AppError {
  return new AppError({
    code,
    statusCode: 409,
    publicMessage,
  });
}

export function createRateLimitError(
  publicMessage = "Has realizado demasiadas solicitudes. Espera un momento antes de volver a intentar.",
): AppError {
  return new AppError({
    code: "RATE_LIMITED",
    statusCode: 429,
    publicMessage,
  });
}
