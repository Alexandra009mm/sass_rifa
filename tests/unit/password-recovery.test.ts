import { beforeEach, describe, expect, it, vi } from "vitest";

const { resetPasswordForEmail } = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
}));

vi.mock("@/infrastructure/supabase/browser", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { resetPasswordForEmail },
  }),
}));

vi.mock("@/shared/config/env", () => ({
  getPublicEnv: () => ({
    NEXT_PUBLIC_APP_URL: "https://sortia.example",
  }),
}));

import { requestPasswordRecovery } from "@/modules/auth/password-recovery";

describe("requestPasswordRecovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes the email and redirects the recovery link to set-password", async () => {
    resetPasswordForEmail.mockResolvedValue({ error: null });

    await requestPasswordRecovery("  Operador@Example.com ");

    expect(resetPasswordForEmail).toHaveBeenCalledWith("operador@example.com", {
      redirectTo: "https://sortia.example/set-password",
    });
  });

  it("surfaces Supabase errors to the caller", async () => {
    const error = new Error("Auth service unavailable");
    resetPasswordForEmail.mockResolvedValue({ error });

    await expect(requestPasswordRecovery("operador@example.com")).rejects.toBe(error);
  });
});
