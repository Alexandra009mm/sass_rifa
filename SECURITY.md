# Security Policy (`SECURITY.md`)

## Security Architecture Summary

Sortia implements defense-in-depth across Next.js 16 App Router, Supabase Auth SSR, Drizzle ORM, and PostgreSQL Row-Level Security (RLS).

- **Authentication**: Handled exclusively by Supabase Auth with SSR cookie sessions (`HttpOnly`, `Secure`, `SameSite`). No custom password tables or browser `localStorage` tokens are used.
- **MFA Enforcement**: `SUPER_ADMIN` accounts require TOTP Multi-Factor Authentication (`aal2`) before accessing `/admin/*` or `/api/v1/admin/*`.
- **Authorization & Multi-Tenant Isolation**: Enforced on the server (`auth.service.ts`) and inside PostgreSQL using RLS + composite tenant foreign keys + least-privilege `app_executor` role (`NOBYPASSRLS`) with transaction-scoped `SET LOCAL ROLE`.
- **Zero Trust on Client Inputs**: Zod validates all payloads; prices and totals are computed strictly on the server; `raffle_themes` permits only declarative JSON tokens (zero executable HTML/CSS/JS).
- **Storage Hardening**: All 4 Supabase Storage buckets are private by default; uploads inspect binary magic bytes (blocking SVG/HTML/executables) and assign server-generated UUID paths partitioned by `clients/{client_id}/raffles/{raffle_id}/...`.
- **Audit Trail**: Sensitive administrative and financial actions write immutable records to `public.audit_logs`.

## Reporting Vulnerabilities

Never disclose security vulnerabilities publicly in issues or commit secrets to the repository. Report findings privately to the repository maintainer with steps to reproduce and affected endpoints.

## Known Residual Risks & Limitations

- Free-tier hosting constraints (Vercel Hobby / Supabase Free) limit background cron frequency; reservation expiration relies on lazy transactional cleanup during reads/writes plus manual operator release unless an external scheduler is configured.
- Rate limiting uses PostgreSQL `rate_limit_buckets` to remain serverless-safe at zero extra cost; extreme volumetric DDoS attacks must be mitigated at the CDN/edge provider (Vercel/Cloudflare).
- Legal compliance for commercial raffles in Colombia (Coljuegos / municipal lottery permits) remains the responsibility of the platform operator and client before publishing any raffle.
