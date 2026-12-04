import { createClient } from "@supabase/supabase-js";
import { getServerEnv, getSupabaseServerUrl } from "@/shared/config/env";

/**
 * Creates a privileged Supabase Admin client strictly for Auth Admin invites and signed Storage operations.
 * Never expose this client or its key to the browser, and never use it for general business queries.
 */
export function createSupabaseAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error("Supabase Admin client cannot be initialized in the browser.");
  }

  const { SUPABASE_SERVICE_ROLE_KEY } = getServerEnv();

  return createClient(getSupabaseServerUrl(), SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
