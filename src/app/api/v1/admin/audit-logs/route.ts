import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { listAuditLogsForAdmin } from "@/modules/reporting/reporting.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
  action: z.string().trim().max(80).optional(),
  clientId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const actor = await requireSuperAdmin();
    const url = new URL(request.url);
    const options = querySchema.parse({
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
      action: url.searchParams.get("action") ?? undefined,
      clientId: url.searchParams.get("clientId") ?? undefined,
    });

    const result = await listAuditLogsForAdmin(actor, options);
    return NextResponse.json(
      { data: result },
      { status: 200, headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlationId } },
    );
  } catch (error) {
    return toErrorResponse(error, correlationId);
  }
}
