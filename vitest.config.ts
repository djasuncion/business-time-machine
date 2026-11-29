import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/engine/**/*.ts", "src/model/**/*.ts"],
      thresholds: { "src/engine/**": { lines: 90 }, "src/model/**": { lines: 90 } },
    },
  },
});
