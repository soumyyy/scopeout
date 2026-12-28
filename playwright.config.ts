import { defineConfig, devices } from "@playwright/test";

const PORT = 3311;

/** Uses the Chrome already on this machine. The site runs with a stand-in AI and its own empty database. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" }, testMatch: /pages\.spec/ },
  ],
  webServer: [
    { command: "node tests/e2e/stub-ai.mjs", port: PORT + 1 },
    {
      command: `rm -rf .data/e2e && pnpm build && pnpm start -p ${PORT}`,
      port: PORT,
      timeout: 180_000,
      env: {
        SCOPEOUT_DATA_DIR: ".data/e2e",
        DATABASE_URL: "",
        GEMINI_API_KEY: "test",
        TINYFISH_API_KEY: "test",
        TINYFISH_SEARCH_URL: `http://localhost:${PORT + 1}`,
        GOOGLE_GEMINI_BASE_URL: `http://localhost:${PORT + 1}`,
        RUNS_PER_HOUR_PER_VISITOR: "8",
      },
    },
  ],
});
