import { describe, expect, it } from "vitest";
import { resolveDatabaseSslOption } from "@/infrastructure/database/client";
import { sanitizeInternalRedirect } from "@/shared/security/redirect";
import { stablePayloadHash } from "@/shared/security/hash";

describe("Security utilities", () => {
  it("prevents open redirects and preserves safe internal paths", () => {
    expect(sanitizeInternalRedirect("/admin/raffles")).toBe("/admin/raffles");
    expect(sanitizeInternalRedirect("/dashboard/raffles/123")).toBe("/dashboard/raffles/123");
    expect(sanitizeInternalRedirect("/set-password")).toBe("/set-password");
    expect(sanitizeInternalRedirect("//evil.com")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("https://evil.com/phishing")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/\\evil.com")).toBe("/dashboard");
    expect(sanitizeInternalRedirect("/unknown-route")).toBe("/dashboard");
  });

  it("enforces TLS ssl=require automatically for remote database hosts only", () => {
    expect(
      resolveDatabaseSslOption(
        "postgresql://app_executor.ref:secret@aws-1-us-west-2.pooler.supabase.com:6543/postgres",
      ),
    ).toBe("require");
    expect(
      resolveDatabaseSslOption("postgresql://app_executor:pass@127.0.0.1:54322/postgres"),
    ).toBeUndefined();
    expect(
      resolveDatabaseSslOption("postgresql://app_executor:pass@localhost:54322/postgres"),
    ).toBeUndefined();
    expect(
      resolveDatabaseSslOption(
        "postgresql://app_executor.ref:secret@aws-1-us-west-2.pooler.supabase.com:6543/postgres?sslmode=require",
      ),
    ).toBeUndefined();
  });

  it("computes identical hashes regardless of object key ordering", () => {
    const a = stablePayloadHash({ raffleId: "123", tickets: ["01", "02"], phone: "+573001112233" });
    const b = stablePayloadHash({ phone: "+573001112233", tickets: ["01", "02"], raffleId: "123" });
    const c = stablePayloadHash({ phone: "+573001112233", tickets: ["02", "01"], raffleId: "123" });

    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
