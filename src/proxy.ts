import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseProxySession } from "@/infrastructure/supabase/proxy";
import { sanitizeInternalRedirect } from "@/shared/security/redirect";

const PROTECTED_PREFIXES = ["/admin", "/dashboard", "/mfa"] as const;

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { response, claims } = await createSupabaseProxySession(request);

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (isProtected && !claims?.sub) {
    const loginUrl = new URL("/login", request.url);
    const safeNext = sanitizeInternalRedirect(`${pathname}${search}`, "/dashboard");
    loginUrl.searchParams.set("next", safeNext);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
