import { describe, expect, it } from "vitest";
import { formatBogotaDateTime, formatCop } from "@/shared/validation/colombia";
import { colombianPhoneSchema, normalizeColombianPhoneToE164 } from "@/shared/validation/phone";

describe("Colombia regional formatting and phone validation", () => {
  it("formats COP integers cleanly without fractional digits", () => {
    const formatted = formatCop(25000);
    expect(formatted).toContain("25.000");
    expect(() => formatCop(12.5)).toThrow();
  });

  it("formats UTC dates in America/Bogota timezone", () => {
    const formatted = formatBogotaDateTime("2026-12-15T23:00:00.000Z");
    expect(formatted).toContain("6:00");
  });

  it("normalizes Colombian mobile numbers into E.164", () => {
    expect(normalizeColombianPhoneToE164("3001234567")).toBe("+573001234567");
    expect(normalizeColombianPhoneToE164("300 123 4567")).toBe("+573001234567");
    expect(normalizeColombianPhoneToE164("+57 311-555-8899")).toBe("+573115558899");
    expect(normalizeColombianPhoneToE164("12345")).toBeNull();

    const parsed = colombianPhoneSchema.parse("300 987 6543");
    expect(parsed).toBe("+573009876543");
  });
});
