import { NextResponse } from "next/server";

/**
 * Lightweight container/deployment liveness probe.
 * Does not expose internal configuration, database credentials, or version details.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
