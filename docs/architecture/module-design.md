# Module Design & Responsibilities

Each module under `src/modules/` owns a clear domain boundary and avoids circular dependencies.

| Module         | Path                                              | Responsibilities                                                                                                                                                                      |
| :------------- | :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `auth`         | `src/modules/auth/auth.service.ts`                | Verified identity lookup (`auth.getUser()` + `mfa.getAuthenticatorAssuranceLevel()`), active profile/client/membership checks, `requireSuperAdmin` (`AAL2`), `requireClientOperator`. |
| `clients`      | `src/modules/clients/client.service.ts`           | Tenant creation, listing, activation/deactivation, operator invitations via Auth Admin API, membership status toggles.                                                                |
| `raffles`      | `src/modules/raffles/raffle.service.ts`           | Raffle lifecycle management, legal/commercial rule validation before publishing, draft ticket regeneration, public slug projection with signed asset URLs.                            |
| `themes`       | `src/modules/themes/`                             | Zod visual schema (`theme.schema.ts`), draft vs immutable published versioning (`theme.service.ts`), magic-byte media upload validation (`storage-upload.service.ts`).                |
| `tickets`      | `src/modules/tickets/ticket.service.ts`           | Deterministic ticket batch construction, lazy overdue reservation expiration, paginated public availability projection.                                                               |
| `reservations` | `src/modules/reservations/reservation.service.ts` | Public reservation orchestration via atomic PostgreSQL RPC, persistent rate limiting, operator listing with filters, non-destructive release.                                         |
| `payments`     | `src/modules/payments/payment.service.ts`         | Payment listing, atomic confirmation (including RN-21 check on expired reservations), rejection with ticket release, private proof attachment and signed viewing.                     |
| `promotions`   | `src/modules/promotions/`                         | Deterministic `1080x1080` and `1080x1920` PNG rendering (`ImageResponse` + QR PNG), deduplicated persistence in `promo_assets` and Storage.                                           |
| `reporting`    | `src/modules/reporting/reporting.service.ts`      | Real-time KPI aggregations for `SUPER_ADMIN` and financial/inventory summaries for `CLIENT_OPERATOR`, plus audit log queries.                                                         |
| `audit`        | `src/modules/audit/audit.service.ts`              | Metadata key sanitization and append-only audit recording inside RLS transactions or via `private.write_system_audit_log`.                                                            |

## Raffle Creation & Publishing Flow

```mermaid
sequenceDiagram
  actor Admin as SUPER_ADMIN (AAL2)
  participant UI as /admin/raffles/new
  participant API as POST /api/v1/admin/raffles
  participant Svc as raffle.service.ts
  participant DB as PostgreSQL (RLS authenticated)

  Admin->>UI: Submit raffle details & ticket preset
  UI->>API: POST JSON payload
  API->>Svc: requireSuperAdmin() + Zod parse
  Svc->>DB: BEGIN + SET LOCAL ROLE authenticated
  DB->>DB: Verify client is ACTIVE
  DB->>DB: Insert raffles (DRAFT) + raffle_themes (v1 DRAFT)
  DB->>DB: Bulk insert tickets (00..N)
  DB->>DB: Insert audit_logs (RAFFLE_CREATED)
  DB-->>Svc: COMMIT
  Svc-->>UI: 201 Created -> redirect /admin/raffles/[id]
```
