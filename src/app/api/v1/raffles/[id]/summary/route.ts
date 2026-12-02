import { NextResponse } from "next/server";
import { getAuthenticatedIdentity, requireClientOperator } from "@/modules/auth/auth.service";
import { getOperatorRaffleSummary } from "@/modules/reporting/reporting.service";
import { createForbiddenError, createUnauthorizedError } from "@/shared/errors/app-error";
import { toErrorResponse } from "@/shared/errors/http-error";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const identity = await getAuthenticatedIdentity();
    if (!identity) {
      throw createUnauthorizedError();
    }
    if (!identity.isActive) {
      throw createForbiddenError();
    }

    const actor =
      identity.platformRole === "SUPER_ADMIN" && identity.aalLevel === "aal2"
        ? {
            userId: identity.userId,
            email: identity.email,
            fullName: identity.fullName,
            role: "SUPER_ADMIN" as const,
          }
        : await requireClientOperator();

    const { id } = await context.params;
    const summary = await getOperatorRaffleSummary(actor, id);

    return NextResponse.json(
      { data: summary },
      {
        status: 200,
        headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId },
      },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
