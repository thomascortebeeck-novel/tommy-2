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
      // NOVA-142: ratcheted from measured baseline (96% lines, 97% funcs, 88% branches).
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 82,
        statements: 90,
      },
    },
  },
});
