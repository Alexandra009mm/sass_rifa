# Local Development Guide

## Prerequisites

- **Node.js** 22+ and **npm**
- **Docker Desktop** (running daemon)
- **Supabase CLI** (installed as project devDependency; invoked via `npx supabase`)

## 1. Install Dependencies

```bash
npm install
```

## 2. Start Local Supabase Services

Start local PostgreSQL 17, GoTrue (Auth), PostgREST, Storage, Realtime, and Studio:

```bash
npx supabase start
```

Inspect connection details and keys:

```bash
npx supabase status
```

## 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and populate `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SERVICE_ROLE_KEY` from `npx supabase status`:

```bash
cp .env.example .env.local
```

The example also includes `DATABASE_URL_DOCKER` and `SUPABASE_DOCKER_INTERNAL_URL`
for Compose. Keep the same database credentials as `DATABASE_URL`, changing its
host to `host.docker.internal`, and leave the browser-facing
`NEXT_PUBLIC_SUPABASE_URL` at `127.0.0.1`.

## 4. Apply Migrations & Seed Development Data

Reset the local database with official SQL migrations (`supabase/migrations/*`):

```bash
npx supabase db reset --yes
```

This local reset also runs `supabase/seed.sql` to configure the development-only
`app_executor` password; it does not run in production deployments.

Provision synthetic local accounts (`SUPER_ADMIN` and two tenant `CLIENT_OPERATOR` users):

```bash
npm run db:seed
```

Invitation emails sent by local Supabase are captured by Inbucket at `http://127.0.0.1:54324`; they are not delivered to an external mailbox. Open the invitation there and follow its link to `/set-password`. The redirect URL allowlist includes both local hostnames and application paths.
Password recovery requests from `/forgot-password` are captured in the same Inbucket inbox; open the reset email and use its link to set the new password on `/set-password`.

## 5. Run the Application

```bash
npm run dev
```

Or run the production-like Next.js container connected to the local Supabase stack:

```bash
docker compose --env-file .env.local up --build
```

Compose passes only the web runtime variables it needs. `DATABASE_URL_DOCKER` and
`SUPABASE_DOCKER_INTERNAL_URL` route server-side requests through Docker Desktop's
`host.docker.internal`; the public `NEXT_PUBLIC_SUPABASE_URL` remains on
`127.0.0.1` so the browser can reach Supabase. The web container binds only to
`127.0.0.1:3000` on the host. Stop it with `docker compose down`.

## 6. Run Tests & Quality Checks

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run test:db          # pgTAP RLS & constraint tests against local Supabase
npm run test:integration # Real PostgreSQL concurrency & idempotency tests
npm run test:security    # Cross-tenant isolation & Supabase API tests
npm run build
```
