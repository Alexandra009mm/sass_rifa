import { NextResponse } from "next/server";
import { requireClientOperator } from "@/modules/auth/auth.service";
import {
  generatePromotionalAsset,
  listPromotionalAssets,
} from "@/modules/promotions/promotion.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireClientOperator();
    const { id } = await context.params;
    const assets = await listPromotionalAssets(actor, id);

    return NextResponse.json(
      { data: assets },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireClientOperator();
    const { id } = await context.params;
    const rawBody = await readJsonBody(request, 8 * 1024);

    const generated = await generatePromotionalAsset(actor, id, rawBody, correlationId);

    return NextResponse.json(
      { data: generated },
      {
        status: generated.reused ? 200 : 201,
        headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId },
      },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
