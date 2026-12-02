# ADR-002: Shared Database Multi-Tenancy

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Each client must only access its own raffles, buyers, reservations, payments, and promotional assets without deploying separate codebases, HTML files, or databases per client.

## Alternatives Considered

1. **Database-per-tenant**: Excessive operational cost and connection management overhead on Supabase Free/Vercel serverless.
2. **Schema-per-tenant**: Complicates Drizzle typing, Supabase Realtime publications, and migration fan-out.

## Decision

Use a **shared PostgreSQL database and shared schema** with mandatory `client_id` columns, composite foreign keys `(id, client_id)`, and PostgreSQL Row-Level Security (RLS) enforced on every query and Storage bucket.

## Consequences

- Zero per-tenant infrastructure provisioning; onboarding a new client is a database transaction.
- Requires strict discipline around `app_executor` (`NOBYPASSRLS`) and `SET LOCAL ROLE` inside transactions, enforced by `pgTAP` and cross-tenant integration tests.
