import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { inviteClientOperator } from "@/modules/clients/client.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const rawBody = await readJsonBody(request);
    const bodyObject =
      rawBody && typeof rawBody === "object" ? (rawBody as Record<string, unknown>) : {};

    const membership = await inviteClientOperator(
      actor,
      { ...bodyObject, clientId: id },
      correlationId,
    );

    return NextResponse.json(
      { data: membership },
      { status: 201, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
