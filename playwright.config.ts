import { defineConfig, devices } from "@playwright/test";

export const OPEN = "http://localhost:4102";
export const MISSED = "http://localhost:4202";

const server = (dir: string, port: number) => ({
  command: `npx serve ${dir} -l ${port} --no-clipboard`,
  url: `http://localhost:${port}`,
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.ts",
  workers: 2,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } },
  webServer: [server(".sites/open", 4102), server(".sites/missed", 4202)],
});
