import { NextResponse } from "next/server";
import { createPublicReservation } from "@/modules/reservations/reservation.service";
import { createValidationError } from "@/shared/errors/app-error";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertSameOriginRequest } from "@/shared/security/csrf";
import { extractClientIp, getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertSameOriginRequest(request);
    const { slug } = await context.params;
    const idempotencyKey = request.headers.get("idempotency-key")?.trim();
    if (!idempotencyKey) {
      throw createValidationError("Falta la cabecera Idempotency-Key para procesar la reserva.");
    }

    const rawBody = await readJsonBody(request, 16 * 1024);
    const clientIp = extractClientIp(request.headers);

    const receipt = await createPublicReservation({
      slug,
      rawBody,
      idempotencyKey,
      clientIp,
      correlationId,
    });

    return NextResponse.json(
      { data: receipt },
      {
        status: receipt.isReplay ? 200 : 201,
        headers: {
          "Cache-Control": "no-store",
          "X-Correlation-Id": correlationId,
        },
      },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
