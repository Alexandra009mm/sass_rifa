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

## 4. Apply Migrations & Seed Development Data

Reset the local database with official SQL migrations (`supabase/migrations/*`):

```bash
npx supabase db reset --yes
```

Provision synthetic local accounts (`SUPER_ADMIN` and two tenant `CLIENT_OPERATOR` users):

```bash
npm run db:seed
```

## 5. Run the Application

```bash
npm run dev
```

Or run the production-like Next.js container connected to the local Supabase stack:

```bash
docker compose up --build
```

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
