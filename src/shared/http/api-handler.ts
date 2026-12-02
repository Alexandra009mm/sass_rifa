import { createValidationError } from "@/shared/errors/app-error";

const DEFAULT_MAX_JSON_BYTES = 32 * 1024;

/**
 * Safely parses JSON request bodies while enforcing a strict maximum payload size.
 */
export async function readJsonBody(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const numeric = Number(contentLength);
    if (Number.isFinite(numeric) && numeric > maxBytes) {
      throw createValidationError("El tamaño de la solicitud supera el límite permitido.");
    }
  }

  const rawText = await request.text();
  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw createValidationError("El tamaño de la solicitud supera el límite permitido.");
  }

  if (!rawText.trim()) {
    return {};
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw createValidationError("El cuerpo de la solicitud debe ser JSON válido.");
  }
}
