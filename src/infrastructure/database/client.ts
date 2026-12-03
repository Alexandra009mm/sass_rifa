import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/infrastructure/database/schema";
import { getServerEnv } from "@/shared/config/env";
import { uuidSchema } from "@/shared/validation/common";

type DatabaseClientBundle = ReturnType<typeof createDb>;
export type DbTransaction = Parameters<Parameters<DatabaseClientBundle["db"]["transaction"]>[0]>[0];

const LOCAL_DATABASE_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "host.docker.internal"]);

/**
 * Resolves TLS configuration for PostgreSQL connections.
 * Respects explicit `ssl` / `sslmode` URL query parameters and enforces `require` for remote hosts.
 */
export function resolveDatabaseSslOption(databaseUrl: string): "require" | undefined {
  try {
    const parsed = new URL(databaseUrl);
    if (parsed.searchParams.has("ssl") || parsed.searchParams.has("sslmode")) {
      return undefined;
    }

    const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!hostname || LOCAL_DATABASE_HOSTS.has(hostname)) {
      return undefined;
    }

    return "require";
  } catch {
    return undefined;
  }
}

function createDb() {
  const { DATABASE_URL } = getServerEnv();
  const ssl = resolveDatabaseSslOption(DATABASE_URL);
  // Disable prepared statements to stay compatible with Supavisor transaction pooling (port 6543)
  // and bound per-instance connections on serverless deployments.
  const queryClient = postgres(DATABASE_URL, {
    prepare: false,
    max: ssl ? 5 : 10,
    idle_timeout: 20,
    connect_timeout: 10,
    ...(ssl ? { ssl } : {}),
  });

  return {
    db: drizzle(queryClient, { schema }),
    queryClient,
  };
}

const globalForDb = globalThis as unknown as {
  __sortiaDb?: DatabaseClientBundle;
};

/**
 * Returns a singleton Drizzle client for server-side execution only.
 * Never call raw queries on this instance for user data; always enter via an RLS helper below.
 */
function getDb(): DatabaseClientBundle["db"] {
  if (typeof window !== "undefined") {
    throw new Error("Database access is forbidden in browser environments.");
  }

  if (!globalForDb.__sortiaDb) {
    globalForDb.__sortiaDb = createDb();
  }

  return globalForDb.__sortiaDb.db;
}

/**
 * Gracefully closes the pooled PostgreSQL client (used by CLI verification scripts).
 */
export async function closeDb(): Promise<void> {
  if (globalForDb.__sortiaDb) {
    await globalForDb.__sortiaDb.queryClient.end({ timeout: 5 });
    globalForDb.__sortiaDb = undefined;
  }
}

/**
 * Executes queries inside a transaction impersonating a verified Supabase user (`authenticated`).
 * All claims and `SET LOCAL ROLE` are transaction-scoped so pooled connections never leak identity.
 */
export async function withAuthenticatedRls<T>(
  userId: string,
  callback: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  const safeUserId = uuidSchema.parse(userId);
  const claimsJson = JSON.stringify({
    sub: safeUserId,
    role: "authenticated",
  });

  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('request.jwt.claim.sub', ${safeUserId}, true)`);
    await tx.execute(sql`SELECT set_config('request.jwt.claim.role', 'authenticated', true)`);
    await tx.execute(sql`SELECT set_config('request.jwt.claims', ${claimsJson}, true)`);
    await tx.execute(sql`SET LOCAL ROLE authenticated`);

    return callback(tx);
  });
}

/**
 * Executes public read-only queries inside a transaction restricted to PostgreSQL `anon` role.
 */
export async function withAnonRls<T>(callback: (tx: DbTransaction) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('request.jwt.claim.sub', '', true)`);
    await tx.execute(sql`SELECT set_config('request.jwt.claim.role', 'anon', true)`);
    await tx.execute(sql`SELECT set_config('request.jwt.claims', '{}', true)`);
    await tx.execute(sql`SET LOCAL ROLE anon`);

    return callback(tx);
  });
}

/**
 * Executes tightly scoped server-side `private.*` security-definer functions as `app_executor`
 * (e.g., persistent rate limiting, system audit events, atomic public reservations).
 */
export async function withServerExecutor<T>(
  callback: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  return getDb().transaction(async (tx) => callback(tx));
}
