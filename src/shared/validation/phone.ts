import { z } from "zod";

/**
 * Validates a 10-digit Colombian mobile number and normalizes it to E.164 (+57...).
 */
export function normalizeColombianPhoneToE164(raw: string): string | null {
  return /^3\d{9}$/.test(raw) ? `+57${raw}` : null;
}

export const colombianPhoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeColombianPhoneToE164(value);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Ingresa un celular colombiano de 10 dígitos que empiece por 3.",
      });
      return z.NEVER;
    }
    return normalized;
  });
