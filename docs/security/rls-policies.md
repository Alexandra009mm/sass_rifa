# Row-Level Security (RLS) & Drizzle Context Binding

## Why Transaction-Scoped Context Is Required

Direct server-side PostgreSQL connections from Drizzle ORM do not automatically carry Supabase Auth JWT claims. Connecting with an owner role (`postgres`) would bypass RLS completely.

Sortia resolves this through three rules enforced in `src/infrastructure/database/client.ts` and `supabase/migrations/20261201000100_init_roles_and_core_schema.sql`:

1. **Least-Privilege Runtime Role (`app_executor`)**: Created with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS` and granted membership in `anon` and `authenticated`.
2. **Transaction-Local Role Switching**:
   - `withAuthenticatedRls(userId, fn)` opens `db.transaction()`, runs `set_config('request.jwt.claim.sub', userId, true)`, `set_config('request.jwt.claims', ..., true)`, and `SET LOCAL ROLE authenticated`.
   - `withAnonRls(fn)` clears JWT claims and executes `SET LOCAL ROLE anon`.
   - Because `SET LOCAL` and `set_config(..., true)` expire automatically on `COMMIT` or `ROLLBACK`, Supavisor transaction pooling (`prepare: false`) can never leak identity across pooled requests.
3. **Restricted `SECURITY DEFINER` Functions**:
   - Helper functions (`private.is_super_admin`, `private.is_active_client_operator`, `private.is_public_raffle`) lock `SET search_path = ''` and sit inside the unexposed `private` schema.
   - Public transactional entrypoints (`private.create_public_reservation`, `private.expire_overdue_reservations`, `private.consume_rate_limit`, `private.write_system_audit_log`) revoke `EXECUTE` from `PUBLIC`, `anon`, and `authenticated`, granting execution solely to `app_executor`.

## Verification

RLS enforcement and column restrictions are verified both at the SQL level (`supabase/tests/database/01_rls_isolation.test.sql` via `pgTAP`) and at the TypeScript/Supabase API level (`tests/security/multi-tenant-rls.test.ts`).
