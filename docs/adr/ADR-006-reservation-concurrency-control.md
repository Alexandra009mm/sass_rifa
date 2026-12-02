# ADR-006: Reservation Concurrency Control

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Concurrent buyers attempting to reserve overlapping ticket numbers must never produce double allocations, deadlocks, or duplicate reservations upon network retries.

## Alternatives Considered

1. **Frontend availability check + optimistic insert**: Vulnerable to race conditions and duplicate selections.
2. **Distributed Redis locks**: Requires external paid infrastructure and adds operational complexity.

## Decision

Enforce concurrency inside PostgreSQL via `private.create_public_reservation(...)` combining:

- `FOR SHARE` lock on the raffle row.
- `pg_advisory_xact_lock` on `(raffle_id, idempotency_key)` + `UNIQUE (raffle_id, idempotency_key)` + `request_hash` verification.
- Deterministic ticket row locking (`ORDER BY sort_order ASC FOR UPDATE`).
- Physical safety net via partial unique index `uq_reservation_items_single_active_ticket` (`WHERE status IN ('ACTIVE', 'PAID')`).

## Consequences

- Deadlocks between overlapping multi-ticket requests are eliminated by consistent ascending lock acquisition order.
- Network retries with identical payloads safely replay the existing reservation without duplicating items or charges.
