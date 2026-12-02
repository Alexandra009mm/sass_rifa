# Testing Strategy & Verification

Sortia verifies correctness, concurrency safety, multi-tenant isolation, and UI behavior across four layers:

1. **Unit Tests (`tests/unit/*.test.ts`)**:
   - Domain state machines (`state-machines.test.ts`), COP/Bogota regional formatting & E.164 phone parsing (`colombia.test.ts`), security helpers & canonical hashing (`security.test.ts`), CSRF origin & slug/idempotency schemas (`csrf-and-validation.test.ts`), centralized HTTP error masking (`error-mapping.test.ts`), RBAC & MFA guards (`auth-guards.test.ts`), ticket batch generation & theme Zod validation (`tickets-and-themes.test.ts`), and binary magic-byte image inspection (`media-validation.test.ts`).
2. **PostgreSQL `pgTAP` Tests (`supabase/tests/database/01_rls_isolation.test.sql`)**:
   - Executed directly inside PostgreSQL via `npx supabase test db`.
   - Verifies `app_executor` (`NOBYPASSRLS`), RLS enabled on all 14 tables, `audit_logs` immutability, partial unique constraints, `anon` column/table isolation, operator cross-tenant blocking, privilege escalation rejection, and immediate cutoff when a client is deactivated.
3. **Real Database Integration & Security Tests (`tests/integration/`, `tests/security/`)**:
   - Executed against a running local Supabase PostgreSQL instance (`npm run test:integration`, `npm run test:security`) without mocking PostgreSQL.
   - Verifies 8-way parallel reservation races, overlapping multi-ticket lock ordering, idempotency replay vs conflict (`409`), parallel payment double-confirmation prevention, historical price immutability (`RN-16`), `RN-21` expired-reassigned conflict blocking, cross-tenant operator blocking, and Supabase PostgREST RLS enforcement.
4. **End-to-End & Responsive Viewport Tests (`tests/e2e/raffle-flows.spec.ts`)**:
   - Playwright suite verifying `/`, `/login`, `/admin`, `/dashboard`, `/r/[slug]` 404 handling, interactive public buyer reservation submission on `/r/gran-rifa-navidad`, operator login and `/admin` privilege blocking, and zero horizontal overflow across `320`, `375`, `390`, `768`, `1024`, `1440`, and `1920` px widths.
