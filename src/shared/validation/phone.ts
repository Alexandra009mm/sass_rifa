import { z } from "zod";

/**
 * Validates and normalizes Colombian mobile/landline phone numbers into E.164 (+57...).
 */
export function normalizeColombianPhoneToE164(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");

  // Already includes +57 prefix with 10 local mobile digits (3xxxxxxxxx)
  if (/^\+573\d{9}$/.test(digits)) {
    return digits;
  }

  // 57 + 10 mobile digits without plus sign
  if (/^573\d{9}$/.test(digits)) {
    return `+${digits}`;
  }

  // Standard 10-digit Colombian mobile number starting with 3
  if (/^3\d{9}$/.test(digits)) {
    return `+57${digits}`;
  }

  // Fallback for valid international E.164 numbers (10-15 digits)
  if (/^\+[1-9]\d{9,14}$/.test(digits)) {
    return digits;
  }

  return null;
}

export const colombianPhoneSchema = z
  .string()
  .trim()
  .min(10, "Ingresa un número de celular válido.")
  .max(20, "El número de teléfono es demasiado largo.")
  .transform((value, ctx) => {
    const normalized = normalizeColombianPhoneToE164(value);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message:
          "Ingresa un número celular colombiano válido (ej. 3001234567) o formato internacional.",
      });
      return z.NEVER;
    }
    return normalized;
  });
