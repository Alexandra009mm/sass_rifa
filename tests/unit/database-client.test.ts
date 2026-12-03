import { describe, expect, it } from "vitest";
import { resolveDatabaseSslOption } from "@/infrastructure/database/client";

describe("resolveDatabaseSslOption", () => {
  it("disables forced SSL for local development hosts", () => {
    expect(
      resolveDatabaseSslOption("postgresql://app_executor:pass@127.0.0.1:54322/postgres"),
    ).toBeUndefined();
    expect(
      resolveDatabaseSslOption("postgresql://app_executor:pass@localhost:54322/postgres"),
    ).toBeUndefined();
    expect(
      resolveDatabaseSslOption(
        "postgresql://app_executor:pass@host.docker.internal:54322/postgres",
      ),
    ).toBeUndefined();
  });

  it("enforces SSL require for remote hosts when ssl/sslmode query params are omitted", () => {
    expect(
      resolveDatabaseSslOption(
        "postgresql://app_executor.ref:secret@aws-1-us-west-2.pooler.supabase.com:6543/postgres",
      ),
    ).toBe("require");
  });

  it("respects explicit sslmode or ssl query parameters", () => {
    expect(
      resolveDatabaseSslOption(
        "postgresql://app_executor.ref:secret@aws-1-us-west-2.pooler.supabase.com:6543/postgres?sslmode=verify-full",
      ),
    ).toBeUndefined();
    expect(
      resolveDatabaseSslOption(
        "postgresql://app_executor.ref:secret@aws-1-us-west-2.pooler.supabase.com:6543/postgres?ssl=require",
      ),
    ).toBeUndefined();
    expect(
      resolveDatabaseSslOption(
        "postgresql://app_executor.ref:secret@aws-1-us-west-2.pooler.supabase.com:6543/postgres?sslmode=disable",
      ),
    ).toBeUndefined();
  });
});
