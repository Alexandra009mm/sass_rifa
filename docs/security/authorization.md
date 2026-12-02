# Authorization & Access Control

Authorization uses four independent enforcement layers so that no single bypass compromises tenant isolation or financial integrity.

## Defense-in-Depth Layers

1. **Route Proxy (`src/proxy.ts`)**: Refreshes SSR cookies and redirects unauthenticated navigation away from `/admin`, `/dashboard`, and `/mfa`. Internal `next` parameters are validated through `sanitizeInternalRedirect` against an explicit route allowlist to prevent Open Redirects.
2. **Server Guards (`src/modules/auth/auth.service.ts`)**:
   - `requireSuperAdmin()`: requires active `profiles.is_active = true`, `platform_role = 'SUPER_ADMIN'`, and `aal2` MFA.
   - `requireClientOperator(requiredClientId?)`: requires `profiles.is_active = true`, at least one active `client_memberships` row linked to an `ACTIVE` client, and ownership of `requiredClientId` if supplied.
3. **CSRF Origin Enforcement (`src/shared/security/csrf.ts`)**: Mutating cookie-authenticated endpoints verify `Origin` matches `Host` (`assertAuthenticatedMutationOrigin`).
4. **PostgreSQL Privileges & RLS**: `CLIENT_OPERATOR` has read-only access to `raffles` and `PUBLISHED` `raffle_themes`, can only update operational status columns on `reservations`/`payments`/`tickets` for their own `client_id`, and cannot read `audit_logs` or modify `profiles.platform_role`.

## Role Permission Matrix

| Capability                                                | `SUPER_ADMIN` | `CLIENT_OPERATOR` | `PUBLIC_BUYER` |
| :-------------------------------------------------------- | :-----------: | :---------------: | :------------: |
| Create / activate / deactivate clients                    |      Yes      |        No         |       No       |
| Invite / revoke client operators                          |      Yes      |        No         |       No       |
| Create / edit / publish / pause / archive raffles         |      Yes      |        No         |       No       |
| Customize themes & upload visual assets                   |      Yes      |        No         |       No       |
| Read global audit logs                                    |      Yes      |        No         |       No       |
| View reservations, buyers & financial totals (own client) |      Yes      |        Yes        |       No       |
| Confirm / reject payments & release overdue reservations  |      Yes      | Yes (own client)  |       No       |
| Generate & download promotional PNGs                      |      Yes      | Yes (own client)  |       No       |
| View published raffle & reserve available numbers         |      Yes      |        Yes        |      Yes       |
