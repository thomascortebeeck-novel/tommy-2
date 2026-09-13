/** Root ESLint config (ESLint 8 classic). Enforces locked decisions §11/§15. */
module.exports = {
  root: true,
  env: { node: true, es2022: true },
  parser: "@typescript-eslint/parser",
  parserOptions: { ecmaVersion: 2022, sourceType: "module" },
  plugins: ["@typescript-eslint"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  ignorePatterns: [
    "dist/",
    "build/",
    "node_modules/",
    "*.cjs",
    "coverage/",
    "playwright-report/",
    "test-results/",
  ],
  rules: {
    "@typescript-eslint/no-explicit-any": "warn",
    "@typescript-eslint/no-unused-vars": [
      "error",
      { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }
    ]
  },
  overrides: [
    {
      // k6 stress scripts (services/api/k6/) run in the k6 JS runtime, not Node —
      // they get k6's magic globals. Keep them linted (catches real typos) but
      // recognise __ENV / __VU / __ITER so no-undef doesn't false-positive.
      files: ["services/api/k6/**/*.js"],
      globals: { __ENV: "readonly", __VU: "readonly", __ITER: "readonly" },
    },
    {
      // E2E suite + its config run in the browser/test runner (NOVA-21). They are
      // not part of the typechecked `src` graph; give them browser+node globals.
      files: [
        "apps/web/e2e/**/*.ts",
        "apps/web/playwright.config.ts",
        "apps/web/vitest.config.ts",
      ],
      env: { browser: true, node: true },
    },
    {
      // LOCKED DECISION §15.5 — the frontend must never import `pg`.
      files: ["apps/web/**/*.{ts,tsx}"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [
              {
                name: "pg",
                message:
                  "Frontend must never import `pg` (PRD §11/§15.5). Talk to the API instead."
              }
            ],
            patterns: ["pg", "pg/*"]
          }
        ],
        // PALETTE GUARD — amber-* Tailwind classes are off-brand (violet/magenta palette).
        // Once purge tickets land, this rule prevents silent regressions.
        "no-restricted-syntax": [
          "error",
          {
            selector: "Literal[value=/\\bamber-/]",
            message: "Use violet/magenta tokens instead of amber-* Tailwind classes (see brand-tokens.css)."
          }
        ]
      }
    },
    {
      // LOCKED DECISION §11/§15.4 — services must use parameterized queries ($1, $2,
      // ...). Ban interpolating expressions into SQL template literals, which is the
      // classic SQL-injection vector. Audited static-clause exceptions opt out with a
      // justified `// eslint-disable-next-line no-restricted-syntax` comment.
      files: ["services/**/src/**/*.ts"],
      rules: {
        "no-restricted-syntax": [
          "error",
          {
            selector:
              "TemplateLiteral[expressions.length>0]:has(TemplateElement[value.raw=/\\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE|VALUES|JOIN|INTO)\\b/])",
            message:
              "Do not interpolate ${...} into SQL. Use parameterized queries ($1, $2, ...) and pass values via the params array (PRD §11/§15.4)."
          }
        ]
      }
    }
  ]
};
