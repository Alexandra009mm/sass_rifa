# Backup, Recovery & Retention Strategy

## Database Backups

- **Capabilities depend on the selected Supabase plan**:
  - **Supabase Free Plan**: Automated daily snapshots and Point-in-Time Recovery (PITR) are **not** guaranteed as self-service PITR features on Free tier. Export logical backups periodically via `pg_dump` / `npx supabase db dump` before risky operations.
  - **Supabase Pro / Add-ons**: Supports scheduled daily backups and optional PITR if enabled and verified.
- No automated backup restoration or PITR claim is made without configuring and testing it against the target project tier.

## Application & Schema Rollback Strategy

1. **Application Rollback**: Re-promote the previous immutable Vercel deployment (`vercel rollback`) within seconds.
2. **Database Compatibility**: Follow the **Expand & Contract** pattern for schema changes (`docs/database/migrations.md`) so the previous application release remains compatible during rollbacks.
3. **Storage & Financial Safety**: `ON DELETE RESTRICT` across `clients`, `raffles`, `reservations`, `reservation_items`, and `payments` prevents accidental deletion of financial records.

## Personal Data Retention & Anonymization

- Buyer contact details (`buyers`) are scoped strictly per `client_id` and collected solely under explicit privacy consent (`privacy_accepted_at`).
- After raffle completion and legal retention periods expire, personal fields (`full_name`, `phone_e164`, `email`) may be anonymized in place while setting `buyers.anonymized_at = timezone('utc', now())`, preserving financial totals and audit history intact.
