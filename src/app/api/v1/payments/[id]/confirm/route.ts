import { NextResponse } from "next/server";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { confirmPayment } from "@/modules/payments/payment.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireClientOperator();
    const { id } = await context.params;
    const rawBody = await readJsonBody(request, 8 * 1024);

    const result = await confirmPayment(actor, id, rawBody, correlationId);

    return NextResponse.json(
      { data: result },
      {
        status: 200,
        headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId },
      },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
