# Authentication Architecture

## Strategy

Sortia delegates credential storage, password verification, JWT issuance, refresh rotation, and TOTP MFA exclusively to **Supabase Auth** (`@supabase/ssr`), using HttpOnly SSR cookies.

- **Public signup disabled**: `enable_signup = false` in `supabase/config.toml`; operators are invited solely by `SUPER_ADMIN` via `auth.admin.inviteUserByEmail`.
- **MFA requirement**: `SUPER_ADMIN` accounts must enroll and verify a TOTP authenticator (`aal2`) on `/mfa` before accessing `/admin/*` or `/api/v1/admin/*`.
- **Token lifecycle**:
  - Access tokens are short-lived (`jwt_expiry = 3600` seconds locally; configurable in Supabase Cloud).
  - Refresh tokens rotate automatically with reuse detection (`enable_refresh_token_rotation = true`).
  - `src/proxy.ts` calls `supabase.auth.getClaims()` to refresh cookies cleanly across page navigations.
  - Sensitive server guards (`getAuthenticatedIdentity`, `requireSuperAdmin`, `requireClientOperator`) call `supabase.auth.getUser()` to confirm user validity with GoTrue and then verify live `profiles.is_active`, `clients.status`, and `client_memberships.is_active` inside PostgreSQL.
- **Logout & Revocation**: `POST /api/v1/auth/logout` validates request `Origin` and invokes `supabase.auth.signOut()` clearing SSR session cookies. Deactivating a user or client immediately blocks access regardless of remaining token TTL.

## Client Tenants and Operator Accounts

A client is a tenant/business record, not a login account. Its contact email is stored for contact purposes; access is granted separately by inviting an operator to that client. The invitation creates a Supabase Auth user when the email is new, and the database trigger creates the corresponding `profiles` row. Supabase sends the invitation email; the invited person follows its link to `/set-password` and chooses their own password. Sortia does not generate or send a password. If that email already has an Auth account, no new invitation email is sent: the flow attaches or reactivates the client membership and the person keeps their existing password.

## Password Recovery

The login page links to `/forgot-password`, which calls Supabase Auth
`resetPasswordForEmail()` and redirects to `/set-password`. The confirmation code
creates a temporary recovery session; the user sets a new password with
`auth.updateUser()`. The response is intentionally generic so the page does not
reveal whether an email belongs to an account. Configure Supabase's Reset Password
email template to use `{{ .ConfirmationURL }}`, allow the exact production
`/set-password` redirect URL, and configure SMTP before enabling this flow in
production.

## Authentication & MFA Flow

```mermaid
sequenceDiagram
  actor User
  participant Proxy as src/proxy.ts
  participant Login as /login & Supabase Auth
  participant MFA as /mfa (TOTP)
  participant Admin as /admin (Server Layout)

  User->>Proxy: GET /admin
  Proxy->>Proxy: getClaims() -> no valid session
  Proxy-->>User: 307 Redirect /login?next=/admin
  User->>Login: signInWithPassword()
  Login-->>User: Set HttpOnly SSR cookies (aal1)
  User->>Admin: GET /admin
  Admin->>Admin: getUser() + DB check (platform_role = SUPER_ADMIN)
  Admin->>Admin: aalLevel != aal2 -> redirect /mfa
  User->>MFA: mfa.enroll / mfa.challengeAndVerify(code)
  MFA-->>User: Upgrade session to aal2
  User->>Admin: GET /admin -> Authorized
```
