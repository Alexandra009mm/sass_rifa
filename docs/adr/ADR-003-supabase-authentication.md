# ADR-003: Supabase Authentication

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

The platform requires secure authentication, cookie-backed SSR sessions, operator invitations (with public signup disabled), and MFA for the platform owner (`SUPER_ADMIN`) without building custom password/JWT cryptography.

## Alternatives Considered

1. **Custom JWT + password table**: Rejected due to security risk and explicit project constraints.
2. **Third-party paid Auth SaaS**: Rejected to keep all capabilities within the Supabase + Vercel stack at zero extra cost.

## Decision

Use **Supabase Auth** integrated via `@supabase/ssr` with HttpOnly cookies, `auth.admin.inviteUserByEmail` for operator onboarding, `getUser()`/`getClaims()` verification, TOTP MFA enforcement (`aal2`) for `SUPER_ADMIN`, and PostgreSQL `profiles`/`clients`/`client_memberships` active-state verification.

## Consequences

- Passwords, token rotation, and MFA cryptography remain managed by Supabase GoTrue.
- Authorization checks never rely solely on mutable `user_metadata` or stale JWTs; suspended clients lose access immediately.
