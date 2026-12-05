import { z } from "zod";

const COLOMBIAN_MOBILE_NUMBER = /^3\d{9}$/;
const COLOMBIAN_MOBILE_NUMBER_ERROR =
  "Ingresa un celular colombiano de 10 dígitos que empiece por 3.";

/**
 * Validates a 10-digit Colombian mobile number and normalizes it to E.164 (+57...).
 */
export function normalizeColombianPhoneToE164(raw: string): string | null {
  return COLOMBIAN_MOBILE_NUMBER.test(raw) ? `+57${raw}` : null;
}

export const colombianPhoneInputSchema = z
  .string()
  .trim()
  .regex(COLOMBIAN_MOBILE_NUMBER, COLOMBIAN_MOBILE_NUMBER_ERROR);

export const colombianPhoneSchema = colombianPhoneInputSchema.transform((value) => `+57${value}`);
