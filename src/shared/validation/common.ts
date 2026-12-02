import { z } from "zod";

export const uuidSchema = z.string().uuid("El identificador no es válido.");

export const slugSchema = z
  .string()
  .trim()
  .min(3, "El identificador público debe tener al menos 3 caracteres.")
  .max(80, "El identificador público no puede superar 80 caracteres.")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Solo se permiten letras minúsculas, números y guiones medios.",
  );

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(16, "La clave de idempotencia no es válida.")
  .max(128, "La clave de idempotencia es demasiado larga.")
  .regex(/^[a-zA-Z0-9_-]+$/, "La clave de idempotencia contiene caracteres inválidos.");
