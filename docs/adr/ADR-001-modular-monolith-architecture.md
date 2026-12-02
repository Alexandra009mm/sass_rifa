# ADR-001: Modular Monolith Architecture

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Sortia serves multiple independent organizers (`clients`), public buyers, and an administrative backoffice while targeting zero infrastructure bloat and low operational cost (Vercel + Supabase).

## Alternatives Considered

1. **Microservices** (separate services for auth, reservations, promos, and themes): Rejected due to distributed transaction overhead, operational complexity, latency, and unnecessary cost.
2. **Unstructured Next.js route/component spaghetti**: Rejected because business logic and SQL would bleed into UI components.

## Decision

Adopt a **Feature-Oriented Modular Monolith** inside a single Next.js 16 App Router repository, separating `src/app/` (Presentation & HTTP), `src/modules/` (Domain services), `src/infrastructure/` (Drizzle & Supabase adapters), and `src/shared/` (Validation, errors, security).

## Consequences

- Transactional ACID integrity across reservations, tickets, payments, and audit logs remains local to PostgreSQL without distributed sagas.
- Clear module boundaries enable future extraction if specific workloads ever justify it.
