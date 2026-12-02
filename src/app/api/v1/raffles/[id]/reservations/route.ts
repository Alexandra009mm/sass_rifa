import { NextResponse } from "next/server";
import { z } from "zod";
import { requireClientOperator } from "@/modules/auth/auth.service";
import { listRaffleReservations } from "@/modules/reservations/reservation.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING", "CONFIRMED", "EXPIRED", "CANCELLED"]).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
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
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      dateFrom: url.searchParams.get("dateFrom") ?? undefined,
      dateTo: url.searchParams.get("dateTo") ?? undefined,
    });

    const result = await listRaffleReservations(actor, id, parsed);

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
