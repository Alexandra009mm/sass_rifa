import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { transitionRaffleStatus } from "@/modules/raffles/raffle.service";
import type { RaffleStatus } from "@/shared/domain/state-machines";
import { toErrorResponse } from "@/shared/errors/http-error";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function handleAdminRaffleStatusRoute(
  request: Request,
  context: { params: Promise<{ id: string }> },
  targetStatus: RaffleStatus,
) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const updated = await transitionRaffleStatus(actor, id, targetStatus, correlationId);

    return NextResponse.json(
      { data: updated },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
