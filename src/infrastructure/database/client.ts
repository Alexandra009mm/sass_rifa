import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/infrastructure/database/schema";
import { getServerEnv } from "@/shared/config/env";
import { uuidSchema } from "@/shared/validation/common";

type DatabaseInstance = ReturnType<typeof createDb>;
export type DbTransaction = Parameters<Parameters<DatabaseInstance["transaction"]>[0]>[0];

function createDb() {
  const { DATABASE_URL } = getServerEnv();
  // Disable prepared statements to stay compatible with Supavisor transaction pooling (port 6543).
  const queryClient = postgres(DATABASE_URL, {
    prepare: false,
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  return drizzle(queryClient, { schema });
}

const globalForDb = globalThis as unknown as {
  __sortiaDb?: DatabaseInstance;
};

/**
 * Returns a singleton Drizzle client for server-side execution only.
 * Never call raw queries on this instance for user data; always enter via an RLS helper below.
 */
function getDb(): DatabaseInstance {
  if (typeof window !== "undefined") {
    throw new Error("Database access is forbidden in browser environments.");
  }

  if (!globalForDb.__sortiaDb) {
    globalForDb.__sortiaDb = createDb();
  }

  return globalForDb.__sortiaDb;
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
