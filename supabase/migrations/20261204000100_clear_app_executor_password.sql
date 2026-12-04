-- Remove the development credential from existing deployments.
-- Local development credentials are configured only by supabase/seed.sql.
ALTER ROLE app_executor WITH PASSWORD NULL;
