import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default("Sortia"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

const serverEnvSchema = publicEnvSchema.extend({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  SUPABASE_INTERNAL_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  DATABASE_URL: z.string().min(1),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedPublicEnv: PublicEnv | null = null;
let cachedServerEnv: ServerEnv | null = null;

/**
 * Validates and returns public environment variables safe for browser and SSR contexts.
 */
export function getPublicEnv(): PublicEnv {
  if (cachedPublicEnv) {
    return cachedPublicEnv;
  }

  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid public environment configuration: ${details}`);
  }

  cachedPublicEnv = parsed.data;
  return cachedPublicEnv;
}

/**
 * Validates and returns server-only environment variables.
 * Throws immediately if called from a browser bundle or with missing secrets.
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("Server environment configuration cannot be accessed in the browser.");
  }

  if (cachedServerEnv) {
    return cachedServerEnv;
  }

  const parsed = serverEnvSchema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_INTERNAL_URL: process.env.SUPABASE_INTERNAL_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    DATABASE_URL: process.env.DATABASE_URL,
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment configuration: ${details}`);
  }

  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}

/**
 * Returns the server-reachable Supabase URL without changing the browser-facing URL.
 */
export function getSupabaseServerUrl(): string {
  if (typeof window !== "undefined") {
    throw new Error("Server Supabase URL cannot be accessed in the browser.");
  }

  const internalUrl = process.env.SUPABASE_INTERNAL_URL;
  if (!internalUrl) {
    return getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
  }

  const parsed = z.string().url().safeParse(internalUrl);
  if (!parsed.success) {
    throw new Error(
      "Invalid server environment configuration: SUPABASE_INTERNAL_URL must be a URL.",
    );
  }

  return parsed.data;
}

/**
 * Rewrites server-only Supabase origins before returning signed URLs to browsers.
 */
export function toPublicSupabaseUrl(url: string): string {
  const internalUrl = new URL(getSupabaseServerUrl());
  const publicUrl = new URL(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL);
  const signedUrl = new URL(url);

  if (signedUrl.origin !== internalUrl.origin) {
    return url;
  }

  signedUrl.protocol = publicUrl.protocol;
  signedUrl.host = publicUrl.host;
  return signedUrl.toString();
}
