import { sql } from "drizzle-orm";
import { type DbTransaction, withServerExecutor } from "@/infrastructure/database/client";
import { auditLogs } from "@/infrastructure/database/schema";

export interface AuditLogInput {
  correlationId: string;
  actorUserId?: string | null;
  actorRole: "SUPER_ADMIN" | "CLIENT_OPERATOR" | "PUBLIC_BUYER" | "SYSTEM";
  clientId?: string | null;
  raffleId?: string | null;
  entityType: string;
  entityId: string;
  action: string;
  previousState?: Record<string, unknown> | null;
  newState?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEYS = new Set([
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "secret",
  "serviceRoleKey",
  "authorization",
  "cookie",
]);

/**
 * Strips sensitive keys recursively before persisting audit metadata.
 */
function sanitizeMetadata(input: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!input) {
    return {};
  }

  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEYS.has(key)) {
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      output[key] = sanitizeMetadata(value as Record<string, unknown>);
    } else {
      output[key] = value;
    }
  }
  return output;
}

/**
 * Appends an immutable audit entry inside an active authenticated Drizzle transaction.
 */
export async function recordAuditInTx(tx: DbTransaction, input: AuditLogInput): Promise<void> {
  await tx.insert(auditLogs).values({
    correlationId: input.correlationId,
    actorUserId: input.actorUserId ?? null,
    actorRole: input.actorRole,
    clientId: input.clientId ?? null,
    raffleId: input.raffleId ?? null,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    previousState: input.previousState ?? null,
    newState: input.newState ?? null,
    metadata: sanitizeMetadata(input.metadata),
  });
}

/**
 * Appends a security/system audit entry outside an authenticated RLS session
 * (e.g., rejected authorization attempts or public buyer actions).
 */
export async function recordSecurityAudit(input: AuditLogInput): Promise<void> {
  const safeMeta = sanitizeMetadata(input.metadata);

  await withServerExecutor(async (tx) => {
    await tx.execute(sql`
      SELECT private.write_system_audit_log(
        ${input.correlationId},
        ${input.actorUserId ?? null}::uuid,
        ${input.actorRole},
        ${input.clientId ?? null}::uuid,
        ${input.raffleId ?? null}::uuid,
        ${input.entityType},
        ${input.entityId},
        ${input.action},
        ${input.previousState ? JSON.stringify(input.previousState) : null}::jsonb,
        ${input.newState ? JSON.stringify(input.newState) : null}::jsonb,
        ${JSON.stringify(safeMeta)}::jsonb
      )
    `);
  });
}
