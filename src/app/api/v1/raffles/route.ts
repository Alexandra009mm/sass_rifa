import { NextResponse } from "next/server";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { listOperatorRaffles } from "@/modules/raffles/raffle.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function GET(request: Request) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireClientOperator();
    const items = await listOperatorRaffles(actor);

    return NextResponse.json(
      { data: items },
      {
        status: 200,
        headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId },
      },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
