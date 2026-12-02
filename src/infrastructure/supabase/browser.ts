"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getPublicEnv } from "@/shared/config/env";

/**
 * Creates a Supabase browser client using cookie-backed SSR storage (no manual localStorage tokens).
 */
export function createSupabaseBrowserClient() {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicEnv();
  return createBrowserClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}
