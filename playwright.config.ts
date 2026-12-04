import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const windowsEdgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const localChromiumExecutable =
  process.env.PLAYWRIGHT_EXECUTABLE_PATH ??
  (process.platform === "win32" && !process.env.CI && existsSync(windowsEdgePath)
    ? windowsEdgePath
    : undefined);

const launchOptions = localChromiumExecutable
  ? { executablePath: localChromiumExecutable }
  : undefined;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "on-first-retry",
    launchOptions,
  },
  webServer: {
    command: "npm run dev",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: "mobile-320",
      use: { ...devices["Pixel 5"], viewport: { width: 320, height: 640 } },
    },
    {
      name: "desktop-1440",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
