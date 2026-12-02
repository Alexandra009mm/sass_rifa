# Data Model

Sortia uses a normalized relational PostgreSQL schema stored in `public`, accompanied by security-definer helpers and transactional RPCs in `private` (never exposed via PostgREST).

## Entity Relationship Diagram

```mermaid
erDiagram
  profiles ||--o{ client_memberships : "assigned_to"
  clients ||--o{ client_memberships : "has_operators"
  clients ||--o{ raffles : "owns"
  clients ||--o{ buyers : "isolates"
  raffles ||--o{ raffle_themes : "versions"
  raffles ||--o{ raffle_assets : "tracks_media"
  raffles ||--o{ tickets : "contains"
  raffles ||--o{ reservations : "receives"
  buyers ||--o{ reservations : "places"
  reservations ||--o{ reservation_items : "allocates"
  tickets ||--o{ reservation_items : "linked_to"
  reservations ||--o{ payments : "settled_by"
  raffles ||--o{ promo_assets : "renders"
  clients ||--o{ audit_logs : "records"
```

## Key Integrity Mechanisms

- **Composite Tenant Foreign Keys**: `raffles` exposes `UNIQUE (id, client_id)` and `buyers` exposes `UNIQUE (id, client_id)`. Child tables (`raffle_themes`, `raffle_assets`, `tickets`, `reservations`, `reservation_items`, `payments`, `promo_assets`) reference these composite keys to make cross-tenant links physically impossible.
- **Monetary Precision**: All amounts (`ticket_price_cop`, `unit_price_cop`, `total_amount_cop`, `amount_cop`) use integer COP columns (`integer`) with `CHECK` constraints (`> 0` and `total_amount_cop = ticket_count * unit_price_cop`).
- **Temporal Integrity**: All timestamps use `timestamptz` stored in UTC and converted to `America/Bogota` solely during presentation.
- **No Destructive Financial Cascades**: Foreign keys use `ON DELETE RESTRICT` across clients, raffles, tickets, buyers, reservations, and payments.
- **Partial Unique Indexes**:
  - `uq_reservation_items_single_active_ticket`: `UNIQUE (ticket_id) WHERE status IN ('ACTIVE', 'PAID')` prevents simultaneous allocations on the same ticket.
  - `uq_payments_single_confirmed_per_reservation`: `UNIQUE (reservation_id) WHERE status = 'CONFIRMED'` prevents double counting confirmed payments.
  - `uq_raffle_themes_single_draft` & `uq_raffle_themes_single_published`: guarantee at most one active draft and one published version per raffle.
