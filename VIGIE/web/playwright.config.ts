import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de parcours. Le site (port 3000) et l'API (port 8000) doivent tourner :
 * Playwright les démarre s'ils ne répondent pas déjà (`reuseExistingServer`).
 */
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    locale: "fr-FR",
    trace: "retain-on-failure",
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  projects: [
    { name: "bureau", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: [
    {
      command: "npm run start",
      url: BASE_URL,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "..\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --app-dir ..\\api --port 8000",
      url: `${API_URL}/health`,
      reuseExistingServer: true,
      timeout: 120_000,
      env: { PYTHONUTF8: "1" },
    },
  ],
});
