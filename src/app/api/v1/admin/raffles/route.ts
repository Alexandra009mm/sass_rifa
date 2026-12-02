import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { createRaffle, listAdminRaffles } from "@/modules/raffles/raffle.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { readJsonBody } from "@/shared/http/api-handler";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "PAUSED", "FINISHED", "ARCHIVED"]).optional(),
  clientId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireSuperAdmin();
    const url = new URL(request.url);
    const filters = querySchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      clientId: url.searchParams.get("clientId") ?? undefined,
    });

    const result = await listAdminRaffles(actor, filters);

    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}

export async function POST(request: Request) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const actor = await requireSuperAdmin();
    const rawBody = await readJsonBody(request);
    const created = await createRaffle(actor, rawBody, correlationId);

    return NextResponse.json(
      { data: created },
      { status: 201, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
