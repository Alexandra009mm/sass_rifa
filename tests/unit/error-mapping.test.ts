import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  createConflictError,
  createForbiddenError,
  createMfaRequiredError,
  createNotFoundError,
  createUnauthorizedError,
} from "@/shared/errors/app-error";
import { toErrorResponse } from "@/shared/errors/http-error";

describe("Centralized HTTP error mapping", () => {
  it("maps structured domain errors to safe public JSON responses", async () => {
    const cases = [
      { err: createUnauthorizedError(), expectedStatus: 401, expectedCode: "UNAUTHORIZED" },
      { err: createMfaRequiredError(), expectedStatus: 403, expectedCode: "MFA_REQUIRED" },
      { err: createForbiddenError(), expectedStatus: 403, expectedCode: "FORBIDDEN" },
      { err: createNotFoundError(), expectedStatus: 404, expectedCode: "NOT_FOUND" },
      {
        err: createConflictError("Número ocupado", "CONFLICT"),
        expectedStatus: 409,
        expectedCode: "CONFLICT",
      },
    ];

    for (const testCase of cases) {
      const response = toErrorResponse(testCase.err, "corr-123");
      const body = (await response.json()) as {
        error: { code: string; message: string; correlationId: string };
      };
      expect(response.status).toBe(testCase.expectedStatus);
      expect(body.error.code).toBe(testCase.expectedCode);
      expect(body.error.correlationId).toBe("corr-123");
    }
  });

  it("maps Zod validation errors to HTTP 400 with field details", async () => {
    const schema = z.object({ price: z.number().int().positive() });
    const parsed = schema.safeParse({ price: -10 });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const response = toErrorResponse(parsed.error, "corr-zod");
      const body = (await response.json()) as {
        error: { code: string; details?: Record<string, string[]> };
      };
      expect(response.status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details?.price?.length).toBeGreaterThan(0);
    }
  });

  it("masks unexpected internal SQL or runtime errors behind a generic 500 message", async () => {
    const originalError = console.error;
    console.error = () => {};
    try {
      const response = toErrorResponse(
        new Error('duplicate key value violates unique constraint "secret_table_idx"'),
        "corr-500",
      );
      const body = (await response.json()) as {
        error: { code: string; message: string };
      };
      expect(response.status).toBe(500);
      expect(body.error.code).toBe("INTERNAL_ERROR");
      expect(body.error.message).not.toContain("secret_table_idx");
      expect(body.error.message).not.toContain("duplicate key");
    } finally {
      console.error = originalError;
    }
  });
});
