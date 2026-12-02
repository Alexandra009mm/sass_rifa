import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, isAppError } from "@/shared/errors/app-error";

export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    correlationId: string;
    details?: Record<string, string[]>;
  };
}

/**
 * Converts Zod validation issues into field-keyed Spanish error arrays without leaking internals.
 */
export function formatZodErrors(error: ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
    const list = details[key] ?? [];
    list.push(issue.message);
    details[key] = list;
  }
  return details;
}

/**
 * Central HTTP error mapper that ensures internal SQL/stack details are never leaked to callers.
 */
export function toErrorResponse(
  error: unknown,
  correlationId: string,
): NextResponse<ErrorResponseBody> {
  if (isAppError(error)) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.publicMessage,
          correlationId,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.statusCode },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Los datos enviados no cumplen con el formato requerido.",
          correlationId,
          details: formatZodErrors(error),
        },
      },
      { status: 400 },
    );
  }

  // Log unexpected server failures with correlationId, excluding request secrets.
  console.error("[API_UNHANDLED_ERROR]", {
    correlationId,
    message: error instanceof Error ? error.message : "Unknown error",
  });

  const fallback = new AppError({
    code: "INTERNAL_ERROR",
    statusCode: 500,
    publicMessage: "Ocurrió un error inesperado al procesar tu solicitud.",
  });

  return NextResponse.json(
    {
      error: {
        code: fallback.code,
        message: fallback.publicMessage,
        correlationId,
      },
    },
    { status: fallback.statusCode },
  );
}
