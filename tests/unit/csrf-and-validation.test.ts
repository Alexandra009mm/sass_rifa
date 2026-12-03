import { describe, expect, it } from "vitest";
import { assertAuthenticatedMutationOrigin, assertSameOriginRequest } from "@/shared/security/csrf";
import { idempotencyKeySchema, slugSchema } from "@/shared/validation/common";

describe("CSRF origin checks and input schemas", () => {
  it("allows matching Origin and Host on authenticated mutations", () => {
    const req = new Request("https://sortia.example.com/api/v1/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://sortia.example.com",
        host: "sortia.example.com",
      },
    });
    expect(() => assertAuthenticatedMutationOrigin(req)).not.toThrow();
    expect(() => assertSameOriginRequest(req)).not.toThrow();

    const forwardedReq = new Request("https://sortia.example.com/api/v1/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://sortia.example.com",
        "x-forwarded-host": "sortia.example.com, internal-proxy",
      },
    });
    expect(() => assertAuthenticatedMutationOrigin(forwardedReq)).not.toThrow();
  });

  it("blocks cross-origin requests on mutating endpoints", () => {
    const req = new Request("https://sortia.example.com/api/v1/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://attacker.evil",
        host: "sortia.example.com",
      },
    });
    expect(() => assertAuthenticatedMutationOrigin(req)).toThrow();
    expect(() => assertSameOriginRequest(req)).toThrow();
  });

  it("validates public raffle slugs strictly", () => {
    expect(slugSchema.safeParse("gran-rifa-navidad-2026").success).toBe(true);
    expect(slugSchema.safeParse("A_Bad_Slug!").success).toBe(false);
    expect(slugSchema.safeParse("../admin").success).toBe(false);
    expect(slugSchema.safeParse("ab").success).toBe(false);
  });

  it("validates idempotency keys strictly", () => {
    expect(idempotencyKeySchema.safeParse("550e8400-e29b-41d4-a716-446655440000").success).toBe(
      true,
    );
    expect(idempotencyKeySchema.safeParse("short").success).toBe(false);
    expect(idempotencyKeySchema.safeParse("bad key with spaces!!").success).toBe(false);
  });
});
