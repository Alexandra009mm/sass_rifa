# Production Deployment Guide

## Architecture & Environment Separation

Production uses **Vercel** (Next.js App Router, Node.js runtime) and **Supabase** (PostgreSQL, Auth, Storage, Realtime). Never connect Preview/Staging Vercel deployments to production Supabase credentials.

- **Development**: Local Docker + Supabase CLI (`127.0.0.1:54321` / `54322`).
- **Preview / Staging**: Dedicated staging Supabase project + Vercel Preview environment variables.
- **Production**: Production Supabase project + Vercel Production environment variables.

## Required Production Setup Checklist

1. **Set a Unique `app_executor` Role Password**:
   Migrations create the runtime role without a password and clear any previous default credential. After applying migrations, set a unique secret via Supabase SQL Editor before starting application instances:
   ```sql
   ALTER ROLE app_executor WITH PASSWORD '<strong-random-secret>';
   ```
   Store that same secret in Vercel as part of `DATABASE_URL`; never copy the local-development password from `supabase/seed.sql` into a hosted environment.
2. **Configure Transaction Pooler (`DATABASE_URL`)**:
   Point `DATABASE_URL` in Vercel to Supabase's Supavisor **Transaction Pooler** (`port 6543`) using the project-qualified username `app_executor.<project-ref>`, the rotated password, and `?sslmode=require` (see `.env.production.example`). `src/infrastructure/database/client.ts` configures `prepare: false` and enforces TLS (`ssl: "require"`) for remote hosts.
   You can verify live connectivity without mutating production data using:
   ```bash
   npm run db:verify:prod
   ```
3. **Disable Public Signups & Enforce MFA**:
   In Supabase Dashboard -> Authentication -> Providers/Settings:
   - Disable public email signups (`enable_signup = false`).
   - Enable TOTP MFA (`enroll` and `verify`).
   - Bootstrap the initial `SUPER_ADMIN` manually and promote `public.profiles.platform_role = 'SUPER_ADMIN'` via SQL Editor.
     In Authentication -> URL Configuration, set the production Site URL and add the exact `${NEXT_PUBLIC_APP_URL}/set-password` URL to the redirect allowlist. In Authentication -> Email Templates -> Invite user and Reset Password, keep the links pointed at `{{ .ConfirmationURL }}` so Supabase honors each flow's `redirectTo`; configure a production SMTP provider to deliver both messages.
4. **Never Auto-Migrate at Runtime**:
   Apply migrations intentionally before deploying incompatible app versions using `supabase db push` or controlled release pipelines.

## CI/CD Pipeline

```mermaid
flowchart LR
  PR["Push / Pull Request (main)"] --> Q["Format + ESLint + Typecheck + Unit + Audit + Next Build"]
  PR --> DB["Supabase Start -> DB Reset -> pgTAP -> Integration & Security Tests"]
  Q --> Gate{"All Checks Green?"}
  DB --> Gate
  Gate -->|Yes| Deploy["Controlled Staging / Production Release"]
  Gate -->|No| Stop["Block Merge / Deployment"]
```
