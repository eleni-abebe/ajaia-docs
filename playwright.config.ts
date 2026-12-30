import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const port = 3107;

/** Runs against the production build (`npm run build` first), with a throwaway database. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  fullyParallel: true,
  use: {
    baseURL: `http://localhost:${port}`,
    channel: "chrome", // Uses the installed Google Chrome, so there is no browser download.
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run start -- --port ${port}`,
    port,
    env: { TURSO_DATABASE_URL: `file:${path.join(tmpdir(), `ajaia-docs-e2e-${Date.now()}.db`)}` },
  },
});
