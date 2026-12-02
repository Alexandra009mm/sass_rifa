import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/shared/config/env";

/**
 * Creates a privileged Supabase Admin client strictly for Auth Admin invites and signed Storage operations.
 * Never expose this client or its key to the browser, and never use it for general business queries.
 */
export function createSupabaseAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error("Supabase Admin client cannot be initialized in the browser.");
  }

  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();

  return createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
