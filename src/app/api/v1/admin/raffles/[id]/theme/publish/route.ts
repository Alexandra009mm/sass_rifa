import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { publishRaffleTheme } from "@/modules/themes/theme.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const published = await publishRaffleTheme(actor, id, correlationId);

    return NextResponse.json(
      { data: published },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
