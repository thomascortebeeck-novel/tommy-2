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
        "*.config.*",
      ],
      // NOVA-142: ratcheted from measured baseline (71% lines, 71% funcs, 80% branches).
      thresholds: {
        lines: 67,
        functions: 67,
        branches: 75,
        statements: 67,
      },
    },
  },
});
