# ADR-004: Drizzle ORM

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

Server services need type-safe SQL queries, transaction control, `FOR UPDATE` locking, and compatibility with Supabase Supavisor transaction pooling on Vercel serverless functions.

## Alternatives Considered

1. **Supabase PostgREST client exclusively**: Lacks multi-statement interactive TypeScript transactions with explicit row locking (`FOR UPDATE`) inside services.
2. **Prisma ORM**: Larger cold-start binary footprint and heavier migration tooling conflict when Supabase CLI is the official SQL migration source.

## Decision

Use **Drizzle ORM** (`drizzle-orm` + `postgres` with `{ prepare: false }`) strictly on the server, executing inside transaction helpers (`withAuthenticatedRls`, `withAnonRls`) while keeping **Supabase CLI (`supabase/migrations/`)** as the single source of truth for schema migrations.

## Consequences

- Minimal serverless bundle overhead, native SQL expressiveness for row locks and aggregations, and strict schema parity in `src/infrastructure/database/schema.ts`.
