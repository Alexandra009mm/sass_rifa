import { NextResponse } from "next/server";
import { z } from "zod";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { listRafflePayments } from "@/modules/payments/payment.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["PENDING", "CONFIRMED", "REJECTED"]).optional(),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireClientOperator();
    const { id } = await context.params;
    const url = new URL(request.url);

    const parsed = querySchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
    });

    const result = await listRafflePayments(actor, id, parsed);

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
