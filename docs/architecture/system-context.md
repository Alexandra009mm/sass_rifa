# System Context

Sortia operates as an administered multi-tenant digital raffle SaaS platform deployed as a single Next.js application backed by Supabase (PostgreSQL, Auth, Storage, Realtime).

## Actors

- **SUPER_ADMIN**: Platform owner responsible for onboarding tenants (`clients`), inviting operators, configuring raffles and commercial rules, customizing public raffle themes and promotional layouts in the Design Studio, publishing/pausing/closing raffles, and inspecting audit logs. Requires TOTP MFA (`aal2`).
- **CLIENT_OPERATOR**: Tenant-scoped business operator invited by the platform owner. Reads only their assigned active client's raffles, confirms or rejects manual payments, releases overdue reservations, copies public links, and generates/downloads promotional images.
- **PUBLIC_BUYER**: Unauthenticated visitor accessing `/r/[slug]`. Views published raffle metadata and real-time ticket availability, selects numbers, and submits reservations with idempotency protection.

## System Context Diagram

```mermaid
flowchart LR
  SA["SUPER_ADMIN (MFA AAL2)"] -->|HTTPS / SSR Cookies| APP["Sortia Next.js Modular Monolith"]
  CO["CLIENT_OPERATOR"] -->|HTTPS / SSR Cookies| APP
  PB["PUBLIC_BUYER (/r/slug)"] -->|HTTPS / Idempotency-Key| APP
  PB -.->|WebSocket Realtime (tickets non-PII)| RT["Supabase Realtime"]

  subgraph Supabase["Supabase Platform"]
    AUTH["Supabase Auth (GoTrue + MFA)"]
    PG[("PostgreSQL 17 + RLS + pgTAP")]
    STG["Supabase Storage (4 Private Buckets)"]
    RT
  end

  APP -->|SSR / Admin Invites| AUTH
  APP -->|Drizzle ORM (app_executor + SET LOCAL ROLE)| PG
  APP -->|Signed URLs & Binary Validation| STG
  PG -->|CDC Publication (public.tickets)| RT
```
