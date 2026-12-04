"use client";

import { createSupabaseBrowserClient } from "@/infrastructure/supabase/browser";
import { getPublicEnv } from "@/shared/config/env";

export async function requestPasswordRecovery(email: string): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
  const redirectTo = new URL("/set-password", NEXT_PUBLIC_APP_URL).toString();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo,
  });

  if (error) {
    throw error;
  }
}
