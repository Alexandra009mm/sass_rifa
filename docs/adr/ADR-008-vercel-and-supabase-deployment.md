# ADR-008: Vercel and Supabase Deployment

- **Status**: Accepted
- **Date**: 2026-12-01

## Context

The SaaS platform requires reliable cloud hosting compatible with free/entry tiers while maintaining strict local reproducibility via Docker and Supabase CLI.

## Alternatives Considered

1. **Self-hosted VPS running Docker Compose for Postgres/Auth/Storage**: Increases operational maintenance and backup burden.
2. **Kubernetes / ECS**: Over-engineered for a modular monolith targeting zero extra spend.

## Decision

Deploy Next.js on **Vercel** (Node.js runtime connecting to Supabase Supavisor transaction pooler on port `6543` with `prepare: false`) and run PostgreSQL, Auth, Storage, and Realtime on **Supabase**, while retaining a multi-stage `Dockerfile` and minimal `docker-compose.yml` for reproducible local/CI app builds without duplicating Supabase CLI services.

## Consequences

- Separate Development (local Supabase Docker), Staging/Preview (non-production Supabase project), and Production environments.
- Free-tier limits (e.g., absence of frequent Vercel Hobby crons) are respected by combining transactional lazy reservation expiration with manual operator release.
