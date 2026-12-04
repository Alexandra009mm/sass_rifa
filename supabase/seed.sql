-- Local development seed entrypoint.
-- Authentication accounts are provisioned via Supabase Auth Admin API in `scripts/seed-local.ts`
-- (`npm run db:seed`) to guarantee compatibility with GoTrue internal schemas and identities.
-- Never execute seed data in production environments.

ALTER ROLE app_executor WITH PASSWORD 'app_executor_local_dev_password';

SELECT timezone('utc', now()) AS seed_initialized_at;
