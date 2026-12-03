/**
 * Read-only verification script for Supabase + PostgreSQL runtime connectivity.
 * Safe to run against production or staging using `tsx --env-file=.env.production.local scripts/verify-db-connection.ts`.
 * Never logs credentials, secrets, or user PII.
 */
import { createClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import {
  closeDb,
  resolveDatabaseSslOption,
  withAnonRls,
  withServerExecutor,
} from "../src/infrastructure/database/client";
import { createSupabaseAdminClient } from "../src/infrastructure/supabase/admin";
import { getServerEnv } from "../src/shared/config/env";

const EXPECTED_TABLES = [
  "audit_logs",
  "buyers",
  "client_memberships",
  "clients",
  "payments",
  "profiles",
  "promo_assets",
  "raffle_assets",
  "raffle_themes",
  "raffles",
  "rate_limit_buckets",
  "reservation_items",
  "reservations",
  "tickets",
] as const;

const EXPECTED_BUCKETS = [
  "design-references",
  "payment-proofs",
  "promotions",
  "raffle-assets",
] as const;

function logLine(message: string): void {
  process.stdout.write(`${message}\n`);
}

async function main() {
  const env = getServerEnv();
  const dbUrl = new URL(env.DATABASE_URL);
  const sslMode =
    dbUrl.searchParams.get("sslmode") ??
    dbUrl.searchParams.get("ssl") ??
    resolveDatabaseSslOption(env.DATABASE_URL) ??
    "disabled";

  logLine(
    `[env] Supabase URL=${env.NEXT_PUBLIC_SUPABASE_URL} | DB host=${dbUrl.hostname}:${dbUrl.port || "5432"} | ssl=${sslMode}`,
  );

  if (dbUrl.hostname.includes("pooler.supabase.com") && dbUrl.port !== "6543") {
    throw new Error(
      `Supavisor connection must use Transaction Pooler port 6543 (received port ${dbUrl.port || "5432"}).`,
    );
  }

  try {
    // 1. Verify Drizzle connection via app_executor and least-privilege role flags.
    const roleCheck = await withServerExecutor(async (tx) => {
      const result = await tx.execute(sql`
        SELECT
          current_user AS current_role,
          r.rolbypassrls AS bypass_rls
        FROM pg_roles r
        WHERE r.rolname = current_user
      `);
      return result[0] as { current_role: string; bypass_rls: boolean } | undefined;
    });

    if (!roleCheck || roleCheck.current_role !== "app_executor" || roleCheck.bypass_rls !== false) {
      throw new Error(
        `Unexpected runtime DB role state: ${JSON.stringify(roleCheck ?? null)}. Expected app_executor with bypass_rls=false.`,
      );
    }
    logLine("[db] app_executor connection & NOBYPASSRLS verified.");

    // 2. Verify all core tables have RLS enabled and required private RPCs exist.
    const schemaReport = await withServerExecutor(async (tx) => {
      const tableRows = await tx.execute(sql`
        SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
      `);

      const procRows = await tx.execute(sql`
        SELECT p.proname AS routine_name
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'private'
      `);

      return {
        tables: tableRows as unknown as Array<{ table_name: string; rls_enabled: boolean }>,
        procs: procRows as unknown as Array<{ routine_name: string }>,
      };
    });

    const tableMap = new Map(schemaReport.tables.map((t) => [t.table_name, t.rls_enabled]));
    for (const table of EXPECTED_TABLES) {
      if (tableMap.get(table) !== true) {
        throw new Error(`Missing table or RLS disabled for public.${table}`);
      }
    }

    const procSet = new Set(schemaReport.procs.map((p) => p.routine_name));
    for (const fn of [
      "create_public_reservation",
      "expire_overdue_reservations",
      "consume_rate_limit",
      "write_system_audit_log",
    ]) {
      if (!procSet.has(fn)) {
        throw new Error(`Missing required function private.${fn}`);
      }
    }
    logLine("[db] All 14 RLS-enabled tables and private RPCs verified.");

    // 3. Verify SET LOCAL ROLE anon inside Supavisor transaction pooling.
    const anonCheck = await withAnonRls(async (tx) => {
      const rows = await tx.execute(sql`SELECT current_user AS active_role`);
      const publicRaffles = await tx.execute(
        sql`SELECT count(*)::int AS visible_count FROM public.raffles`,
      );
      return {
        activeRole: (rows[0] as { active_role?: string } | undefined)?.active_role,
        visibleCount:
          (publicRaffles[0] as { visible_count?: number } | undefined)?.visible_count ?? 0,
      };
    });

    if (anonCheck.activeRole !== "anon") {
      throw new Error(
        `Expected SET LOCAL ROLE anon inside transaction, got ${anonCheck.activeRole}`,
      );
    }
    logLine(
      `[rls] Transaction-scoped anon role verified (visible public raffles: ${anonCheck.visibleCount}).`,
    );

    // 4. Verify Supabase Admin client (Auth Admin + Storage buckets).
    const admin = createSupabaseAdminClient();
    const { data: buckets, error: bucketError } = await admin.storage.listBuckets();
    if (bucketError) {
      throw new Error(`Supabase Storage listBuckets failed: ${bucketError.message}`);
    }

    const bucketMap = new Map((buckets ?? []).map((b) => [b.id, b.public]));
    for (const bucket of EXPECTED_BUCKETS) {
      if (!bucketMap.has(bucket) || bucketMap.get(bucket) !== false) {
        throw new Error(`Bucket ${bucket} missing or not private.`);
      }
    }

    const { data: userPage, error: authError } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1,
    });
    if (authError) {
      throw new Error(`Supabase Auth Admin API failed: ${authError.message}`);
    }
    logLine(
      `[supabase-admin] Storage buckets (4 private) and Auth Admin API verified (users sampled: ${userPage.users.length}).`,
    );

    // 5. Verify Supabase Publishable client against PostgREST + anon RLS.
    const pubClient = createClient(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { error: pubError } = await pubClient.from("raffles").select("id").limit(1);
    if (pubError) {
      throw new Error(`Supabase Publishable client query failed: ${pubError.message}`);
    }
    logLine("[supabase-public] Publishable key REST + RLS query verified.");
    logLine("[ok] Production database and Supabase connectivity verified successfully.");
  } finally {
    await closeDb();
  }
}

main().catch((err) => {
  console.error("[error] Verification failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
