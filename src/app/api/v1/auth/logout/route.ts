import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/infrastructure/supabase/server";
import { toErrorResponse } from "@/shared/errors/http-error";
import { assertAuthenticatedMutationOrigin } from "@/shared/security/csrf";
import { getOrCreateCorrelationId } from "@/shared/utils/correlation";

export async function POST(request: Request) {
  const correlationId = getOrCreateCorrelationId(request.headers);

  try {
    assertAuthenticatedMutationOrigin(request);
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();

    return NextResponse.json(
      { ok: true },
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
