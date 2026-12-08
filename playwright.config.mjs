import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 90000,
  expect: { timeout: 12000 },
  use: {
    baseURL: process.env.TEST_APP_ORIGIN,
    navigationTimeout: 30000,
    viewport: { width: 1200, height: 900 },
    launchOptions: { executablePath: process.env.TEST_BROWSER_EXECUTABLE },
  },
});
