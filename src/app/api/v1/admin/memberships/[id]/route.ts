import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { setMembershipActiveState } from "@/modules/clients/client.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

const membershipPatchSchema = z.object({
  isActive: z.boolean(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const rawBody = await readJsonBody(request);
    const { isActive } = membershipPatchSchema.parse(rawBody);

    const updated = await setMembershipActiveState(actor, id, isActive, correlationId);

    return NextResponse.json(
      { data: updated },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
