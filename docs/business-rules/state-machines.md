# State Machines

All entity states are modeled independently and validated through centralized transition tables in `src/shared/domain/state-machines.ts`.

## 1. Raffle Lifecycle (`raffles.status`)

```mermaid
stateDiagram-v2
  [*] --> DRAFT: Create raffle
  DRAFT --> PUBLISHED: Publish (legal + theme checklist)
  PUBLISHED --> PAUSED: Pause
  PAUSED --> PUBLISHED: Resume
  PUBLISHED --> FINISHED: Close raffle
  PAUSED --> FINISHED: Close raffle
  PAUSED --> ARCHIVED: Archive
  FINISHED --> ARCHIVED: Archive
```

## 2. Ticket Availability (`tickets.status`)

```mermaid
stateDiagram-v2
  [*] --> AVAILABLE: Generated for raffle
  AVAILABLE --> RESERVED: Public reservation
  RESERVED --> AVAILABLE: TTL expiration / Manual release / Payment rejected
  RESERVED --> PAID: Payment confirmed (RN-17 terminal)
```

## 3. Reservation Lifecycle (`reservations.status`)

```mermaid
stateDiagram-v2
  [*] --> PENDING: Buyer submits reservation
  PENDING --> CONFIRMED: Payment confirmed
  PENDING --> EXPIRED: Server TTL exceeded
  PENDING --> CANCELLED: Operator release or payment rejected
  EXPIRED --> CONFIRMED: RN-21 exception (only if all tickets remain AVAILABLE)
```

## 4. Payment Confirmation Flow (`payments.status`)

```mermaid
stateDiagram-v2
  [*] --> PENDING: Created with reservation
  PENDING --> CONFIRMED: Operator confirms (locks reservation + tickets)
  PENDING --> REJECTED: Operator rejects (frees RESERVED tickets)
```

```mermaid
sequenceDiagram
  actor Op as CLIENT_OPERATOR
  participant API as POST /api/v1/payments/[id]/confirm
  participant Svc as payment.service.ts
  participant DB as PostgreSQL (RLS authenticated)

  Op->>API: Confirm payment P1
  API->>Svc: assertAuthenticatedMutationOrigin + requireClientOperator
  Svc->>DB: BEGIN + SET LOCAL ROLE authenticated
  DB->>DB: SELECT payment FOR UPDATE + assertPaymentTransition
  DB->>DB: SELECT reservation FOR UPDATE + assertReservationTransition
  DB->>DB: Lock reservation tickets ORDER BY sort_order ASC FOR UPDATE
  alt PENDING or EXPIRED with all tickets AVAILABLE (RN-21)
    DB->>DB: Update payment=CONFIRMED, reservation=CONFIRMED, items=PAID, tickets=PAID
    DB->>DB: Insert audit_logs (PAYMENT_CONFIRMED)
    DB-->>Svc: COMMIT -> 200 OK
  else Already confirmed (RN-09) or tickets reassigned (RN-21)
    DB-->>Svc: ROLLBACK -> 409 Conflict
  end
```
