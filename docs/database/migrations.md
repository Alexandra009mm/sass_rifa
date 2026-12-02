# Database Migrations & Schema Synchronization

## Single Source of Truth

**Supabase CLI (`supabase/migrations/`)** is the sole authoritative mechanism for applying DDL, functions, triggers, Storage buckets, and RLS policies. Drizzle ORM (`src/infrastructure/database/schema.ts`) mirrors the exact PostgreSQL schema for compile-time TypeScript safety and server queries; Drizzle never executes separate migrations in production.

## Migration Files

1. `supabase/migrations/20261201000100_init_roles_and_core_schema.sql`:
   - Creates `private` schema and least-privilege `app_executor` role (`NOSUPERUSER`, `NOBYPASSRLS`, `NOINHERIT`).
   - Defines all enums, normalized tables, composite foreign keys, partial unique indexes, `updated_at` triggers, `audit_logs` immutability trigger, and `on_auth_user_created` sync trigger.
2. `supabase/migrations/20261201000200_rls_policies_and_storage.sql`:
   - Defines `private.is_super_admin()`, `private.is_active_client_operator(uuid)`, `private.is_public_raffle(uuid)`, and `private.consume_rate_limit(...)`.
   - Enables RLS across all 14 public tables, enforces column-level `GRANT`/`REVOKE`, adds `public.tickets` to `supabase_realtime`, and provisions the 4 private Storage buckets with tenant-partitioned policies.
3. `supabase/migrations/20261201000300_business_rpcs.sql`:
   - Implements `private.expire_overdue_reservations` and `private.create_public_reservation` with deterministic lock ordering and advisory idempotency locks.

## Zero-Auto-Migration Policy

Application containers (`Dockerfile` / Vercel serverless functions) never run migrations automatically at startup. Schema updates follow controlled release steps:

1. Validate migrations locally via `npx supabase db reset` and `npx supabase test db`.
2. Execute CI migration & pgTAP checks before merging.
3. Apply forward-compatible SQL migrations in staging/production via controlled Supabase CLI / dashboard deployment workflows prior to rolling out breaking app code.
