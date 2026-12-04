import { afterEach, describe, expect, it } from "vitest";
import { getSupabaseServerUrl, toPublicSupabaseUrl } from "@/shared/config/env";

const originalInternalUrl = process.env.SUPABASE_INTERNAL_URL;
const originalPublicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalPublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

afterEach(() => {
  if (originalInternalUrl === undefined) {
    delete process.env.SUPABASE_INTERNAL_URL;
  } else {
    process.env.SUPABASE_INTERNAL_URL = originalInternalUrl;
  }

  if (originalPublicUrl === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalPublicUrl;
  }

  if (originalPublishableKey === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
  }
});

describe("Supabase server URL", () => {
  it("uses the internal URL on the server and exposes signed URLs on the public origin", () => {
    process.env.SUPABASE_INTERNAL_URL = "http://host.docker.internal:54321";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-key";

    expect(getSupabaseServerUrl()).toBe("http://host.docker.internal:54321");
    expect(
      toPublicSupabaseUrl(
        "http://host.docker.internal:54321/storage/v1/object/sign/private/image.png?token=abc",
      ),
    ).toBe("http://127.0.0.1:54321/storage/v1/object/sign/private/image.png?token=abc");
  });

  it("rejects an invalid internal URL", () => {
    process.env.SUPABASE_INTERNAL_URL = "not-a-url";

    expect(() => getSupabaseServerUrl()).toThrow("SUPABASE_INTERNAL_URL must be a URL");
  });
});
