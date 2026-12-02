import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { getRaffleThemeWorkspace, saveRaffleThemeDraft } from "@/modules/themes/theme.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const workspace = await getRaffleThemeWorkspace(actor, id);

    return NextResponse.json(
      { data: workspace },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const { id } = await context.params;
    const rawBody = (await readJsonBody(request, 64 * 1024)) as {
      config?: unknown;
      promoConfig?: unknown;
    };

    const saved = await saveRaffleThemeDraft(
      actor,
      id,
      { config: rawBody.config, promoConfig: rawBody.promoConfig },
      correlationId,
    );

    return NextResponse.json(
      { data: saved },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
