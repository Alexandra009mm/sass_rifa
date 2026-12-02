# Business Rules (`RN-01` – `RN-25`)

Every business rule is enforced on the server and/or inside PostgreSQL constraints, triggers, and RLS policies—never solely in the UI.

| Rule      | Description                                              | Implementation                                                                                              | Verification                                                       |
| :-------- | :------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------- |
| **RN-01** | Only `SUPER_ADMIN` creates/configures raffles.           | `requireSuperAdmin()` (`AAL2`) + RLS `raffles_admin_all` + `client_operator` read-only grant.               | `01_rls_isolation.test.sql`, `multi-tenant-rls.test.ts`            |
| **RN-02** | Each raffle belongs to one client.                       | `raffles.client_id NOT NULL` FK `clients(id)`.                                                              | Migration 0001                                                     |
| **RN-03** | Operators cannot access another client's data.           | RLS `private.is_active_client_operator(client_id)` + service ownership checks.                              | `01_rls_isolation.test.sql`, `multi-tenant-rls.test.ts`            |
| **RN-04** | Each raffle has a unique public slug.                    | `raffles.slug UNIQUE` + `slugSchema`.                                                                       | Migration 0001                                                     |
| **RN-05** | No duplicate ticket numbers per raffle.                  | `UNIQUE (raffle_id, ticket_number)` + `UNIQUE (raffle_id, sort_order)`.                                     | Migration 0001                                                     |
| **RN-06** | A ticket has at most one active/paid allocation.         | Partial unique index `uq_reservation_items_single_active_ticket` + `FOR UPDATE` locking.                    | `01_rls_isolation.test.sql`, `concurrency-and-idempotency.test.ts` |
| **RN-07** | Server determines reservation price & total.             | `private.create_public_reservation` reads `raffles.ticket_price_cop`, never client totals.                  | `concurrency-and-idempotency.test.ts`                              |
| **RN-08** | Only `PUBLISHED` open raffles accept reservations.       | `r.status = 'PUBLISHED' AND c.status = 'ACTIVE' AND r.draw_at > now()`.                                     | Migration 0003                                                     |
| **RN-09** | Confirmed payments cannot be counted twice.              | `uq_payments_single_confirmed_per_reservation` + `assertPaymentTransition` + `FOR UPDATE`.                  | `concurrency-and-idempotency.test.ts`                              |
| **RN-10** | Releasing a reservation preserves history.               | Status transitions to `EXPIRED`/`CANCELLED` and items to `RELEASED` (never deleted).                        | `concurrency-and-idempotency.test.ts`                              |
| **RN-11** | State transitions follow allowed transitions only.       | `src/shared/domain/state-machines.ts`.                                                                      | `state-machines.test.ts`                                           |
| **RN-12** | Buyer personal data is strictly private.                 | `buyers` has zero `anon` privileges; scoped per `client_id`.                                                | `01_rls_isolation.test.sql`, `multi-tenant-rls.test.ts`            |
| **RN-13** | Financial operations are audited.                        | `recordAuditInTx` inside `confirmPayment`, `rejectPayment`, `releaseReservation`, and reservation creation. | Migration 0003 & `payment.service.ts`                              |
| **RN-14** | Promotions use official published raffle data.           | `generatePromotionalAsset` reads published raffle & published theme from DB.                                | `promotion.service.ts`                                             |
| **RN-15** | Retries/reloads do not duplicate reservations.           | `Idempotency-Key` + `request_hash` + advisory xact lock + `UNIQUE (raffle_id, idempotency_key)`.            | `concurrency-and-idempotency.test.ts`                              |
| **RN-16** | Price updates do not alter historical reservations.      | `unit_price_cop` and `total_amount_cop` snapshotted on `reservations` & `reservation_items`.                | `concurrency-and-idempotency.test.ts`                              |
| **RN-17** | Paid numbers cannot be released normally.                | `assertTicketTransition("PAID", ...)` and `releaseReservation` reject `CONFIRMED`.                          | `state-machines.test.ts`, `concurrency-and-idempotency.test.ts`    |
| **RN-18** | Closed, paused, or archived raffles reject reservations. | Enforced inside `private.create_public_reservation` under `FOR SHARE` lock.                                 | Migration 0003                                                     |
| **RN-19** | Operators cannot alter visual or commercial config.      | RLS blocks operator `UPDATE` on `raffles`/`raffle_themes`; APIs require `SUPER_ADMIN`.                      | `01_rls_isolation.test.sql`, `multi-tenant-rls.test.ts`            |
| **RN-20** | Multi-ticket operations are atomic.                      | Single PostgreSQL transaction locks all requested tickets in ascending `sort_order`.                        | `concurrency-and-idempotency.test.ts`                              |
| **RN-21** | Expired reservations cannot confirm if reassigned.       | `confirmPayment` locks items' tickets; rejects with `409` if any is not `AVAILABLE`.                        | `concurrency-and-idempotency.test.ts`                              |
| **RN-22** | Expiration and status changes use server time.           | `timezone('utc', now())` in PostgreSQL and server `Date` checks.                                            | Migration 0003                                                     |
| **RN-23** | Sensitive administrative changes are audited.            | `audit_logs` records client, raffle, membership, and theme actions.                                         | `client.service.ts`, `raffle.service.ts`, `theme.service.ts`       |
| **RN-24** | Deactivating a client blocks operator operations.        | `private.is_active_client_operator` + `getAuthenticatedIdentity` verify `clients.status = 'ACTIVE'`.        | `01_rls_isolation.test.sql`, `multi-tenant-rls.test.ts`            |
| **RN-25** | Audit logs cannot be modified by clients.                | `trg_audit_logs_immutable` + `REVOKE UPDATE/DELETE` + no operator `SELECT`.                                 | `01_rls_isolation.test.sql`                                        |

## Public Reservation & Concurrent Locking Flow

```mermaid
sequenceDiagram
  participant B1 as Buyer A
  participant B2 as Buyer B
  participant API as POST /api/v1/public/raffles/[slug]/reservations
  participant DB as PostgreSQL (private.create_public_reservation)

  B1->>API: Reserve ["12", "11"] + Idempotency-Key K1
  B2->>API: Reserve ["11", "13"] + Idempotency-Key K2
  API->>DB: Rate limit check + Tx start
  DB->>DB: Lock raffle (FOR SHARE) + advisory lock on K1/K2
  DB->>DB: Lazy expire overdue reservations
  DB->>DB: Lock tickets sorted by sort_order ASC (11, then 12/13)
  Note over DB: B1 acquires lock on ticket 11 first; B2 waits cleanly (no deadlock)
  DB-->>B1: 201 Created (tickets 11, 12 RESERVED)
  DB-->>B2: 409 Conflict (ticket 11 unavailable) -> ROLLBACK
```
