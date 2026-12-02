-- Local development seed entrypoint.
-- Authentication accounts are provisioned via Supabase Auth Admin API in `scripts/seed-local.ts`
-- (`npm run db:seed`) to guarantee compatibility with GoTrue internal schemas and identities.
-- Never execute seed data in production environments.

SELECT timezone('utc', now()) AS seed_initialized_at;
