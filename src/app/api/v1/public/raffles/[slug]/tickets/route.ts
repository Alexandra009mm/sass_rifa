import { NextResponse } from "next/server";
import { z } from "zod";
import { getPublicRaffleTickets } from "@/modules/tickets/ticket.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { enforceRateLimit } from "@/shared/security/rate-limit";
import { extractClientIp, getOrCreateCorrelationId } from "@/shared/utils/correlation";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(100),
  search: z.string().trim().max(12).optional(),
  status: z.enum(["AVAILABLE", "RESERVED", "PAID"]).optional(),
});

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const { slug } = await context.params;
    const clientIp = extractClientIp(request.headers);
    await enforceRateLimit({
      key: `pub_tickets_get:${clientIp}`,
      maxHits: 120,
      windowSeconds: 60,
    });

    const url = new URL(request.url);
    const parsedQuery = querySchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
    });

    const result = await getPublicRaffleTickets(slug, parsedQuery);

    return NextResponse.json(
      { data: result },
      {
        status: 200,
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
