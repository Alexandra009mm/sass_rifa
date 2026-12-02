import { defineConfig } from "drizzle-kit";

// Note: Supabase CLI (`supabase/migrations`) is the single source of truth for schema migrations.
// Drizzle config is kept aligned for schema inspection and type generation only.
export default defineConfig({
  schema: "./src/infrastructure/database/schema.ts",
  out: "./supabase/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  },
  strict: true,
  verbose: true,
});
