# Sortia — Multi-Tenant Customizable Digital Raffle SaaS

Sortia is a production-oriented, multi-tenant digital raffle SaaS platform built with **Next.js 16 (App Router)**, **TypeScript (strict mode)**, **Tailwind CSS v4**, **Drizzle ORM**, and **Supabase** (PostgreSQL, Auth, Storage, and Realtime).

It replaces duplicated single-client raffle sites with one centralized codebase, one PostgreSQL database with strict Row-Level Security (RLS), an exclusive **Design Studio** for the platform administrator, an ultra-simple **Operator Dashboard** for client tenants, and real-time public raffle pages (`/r/[slug]`).

> Spanish version: [README.es.md](./README.es.md)

## Key Capabilities

- **True Multi-Tenancy**: Single codebase & shared PostgreSQL schema isolated via `client_id`, composite foreign keys, server-side membership checks, and PostgreSQL RLS (`NOBYPASSRLS` runtime role `app_executor` with transaction-scoped `SET LOCAL ROLE`).
- **Role-Based Access Control (RBAC)**:
  - `SUPER_ADMIN` (TOTP MFA `aal2` enforced): manages client tenants, operator invitations, raffle configuration, visual customization, lifecycle transitions, and immutable audit logs.
  - `CLIENT_OPERATOR`: views only assigned active client raffles, confirms/rejects payments, releases overdue reservations, attaches private payment proofs, copies public URLs, and generates promotional PNGs.
  - `PUBLIC_BUYER`: browses `/r/[slug]`, views real-time ticket availability via Supabase Realtime, and creates atomic multi-ticket reservations without registration.
- **Concurrency & Idempotency**: Deterministic ascending `sort_order` row locking (`FOR UPDATE`), partial unique ticket allocation index, `Idempotency-Key` + `request_hash` verification, and PostgreSQL-backed rate limiting (`rate_limit_buckets`).
- **Declarative Theme & Design Studio**: Versioned `DRAFT` vs `PUBLISHED` JSONB visual themes validated by Zod (zero arbitrary HTML/CSS/JS), with live mobile (`375px`) and desktop previews.
- **Deterministic Promotional Images**: On-demand `1080×1080` and `1080×1920` PNG artwork via Next.js `ImageResponse` + local QR generation, deduplicated in private Supabase Storage (`promotions`).
- **Regional Configuration**: 100% Spanish UI tailored for Colombia (`COP` integer pricing, `es-CO` formatting, `America/Bogota` presentation, UTC persistence).

## Quick Start

See [docs/deployment/local-development.md](./docs/deployment/local-development.md) for full instructions.

```bash
npm install
npx supabase start
cp .env.example .env.local # Fill local keys from `npx supabase status`
npx supabase db reset --yes
npm run db:seed
npm run dev
```

## Documentation Index

- **Architecture**: [Overview](./docs/architecture/overview.md), [System Context](./docs/architecture/system-context.md), [Module Design](./docs/architecture/module-design.md)
- **Database**: [Data Model](./docs/database/data-model.md), [Data Dictionary](./docs/database/data-dictionary.md), [Migrations](./docs/database/migrations.md)
- **Business Rules**: [Rules (RN-01..RN-25)](./docs/business-rules/rules.md), [State Machines](./docs/business-rules/state-machines.md)
- **Security**: [Security Policy](./SECURITY.md), [Threat Model](./docs/security/threat-model.md), [OWASP Matrix](./docs/security/owasp-matrix.md), [Auth](./docs/security/authentication.md), [AuthZ](./docs/security/authorization.md), [RLS](./docs/security/rls-policies.md)
- **API & Testing**: [REST Reference](./docs/api/endpoints.md), [OpenAPI](./docs/api/openapi.yaml), [Testing Strategy](./docs/testing.md)
- **Deployment & ADRs**: [Local Dev](./docs/deployment/local-development.md), [Production](./docs/deployment/production.md), [Backups](./docs/deployment/backup-recovery.md), [ADRs](./docs/adr/)

## Known Limitations

- Payment verification is manual by the `CLIENT_OPERATOR` (no external payment gateway integration).
- Automatic raffle winner selection is intentionally omitted per regulatory boundaries.
- Automatic TTL expiration relies on transactional lazy cleanup during reads/writes plus manual operator release on free hosting tiers where sub-daily crons are unavailable.
- Commercial raffles in Colombia require legal permits/authorizations (e.g., Coljuegos / local authorities) verified outside the platform before publishing.
