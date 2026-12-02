import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { getRaffleDetailForActor, updateRaffle } from "@/modules/raffles/raffle.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const detail = await getRaffleDetailForActor(actor, id);

    return NextResponse.json(
      { data: detail },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const rawBody = await readJsonBody(request);
    const updated = await updateRaffle(actor, id, rawBody, correlationId);

    return NextResponse.json(
      { data: updated },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
