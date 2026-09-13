import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      exclude: [
        "node_modules/**",
        "**/*.test.ts",
        "**/dist/**",
        "src/__tests__/**",
        "src/db/**",
        "*.config.*",
      ],
      // NOVA-142: ratcheted from measured baseline (53% lines, 65% funcs, 68% branches).
      thresholds: {
        lines: 50,
        functions: 60,
        branches: 63,
        statements: 50,
      },
    },
  },
});
