import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Load local developer environment for integration and security suites without altering CI env vars.
if (existsSync(".env.local") && !process.env.DATABASE_URL) {
  process.loadEnvFile(".env.local");
}

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
