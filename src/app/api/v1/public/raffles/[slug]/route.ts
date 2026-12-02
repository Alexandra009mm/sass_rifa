import { NextResponse } from "next/server";
import { getPublicRaffleBySlug } from "@/modules/raffles/raffle.service";
import { toErrorResponse } from "@/shared/errors/http-error";
import { enforceRateLimit } from "@/shared/security/rate-limit";
import { extractClientIp, getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    const { slug } = await context.params;
    const clientIp = extractClientIp(request.headers);
    await enforceRateLimit({
      key: `pub_raffle_get:${clientIp}`,
      maxHits: 120,
      windowSeconds: 60,
    });

    const raffle = await getPublicRaffleBySlug(slug);

    return NextResponse.json(
      { data: raffle },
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
