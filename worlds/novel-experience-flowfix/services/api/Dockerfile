# syntax=docker/dockerfile:1

FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# ── Stage 1: install all workspace deps ───────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
# Copy all package manifests so pnpm can resolve the workspace graph
COPY packages/shared/package.json  ./packages/shared/package.json
COPY packages/db/package.json      ./packages/db/package.json
COPY packages/config/package.json  ./packages/config/package.json
COPY services/api/package.json     ./services/api/package.json
RUN pnpm install --frozen-lockfile

# ── Stage 2: pnpm deploy (self-contained bundle for this service) ─────────────
FROM deps AS deploy-stage
# Copy all source so pnpm deploy can resolve workspace package symlinks
COPY packages/ ./packages/
COPY services/api/ ./services/api/
# pnpm deploy creates /deploy with only the deps + source needed by @novel/api
RUN pnpm --filter @novel/api deploy --prod /deploy

# ── Stage 3: lean runtime image ───────────────────────────────────────────────
FROM node:20-alpine AS runtime
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app
COPY --from=deploy-stage --chown=appuser:appgroup /deploy ./

USER appuser

EXPOSE 8080
ENV PORT=8080 NODE_ENV=production

# Run the app directly via the bundled tsx binary. Do NOT use `pnpm start`: at
# runtime that invokes corepack, which downloads the latest pnpm (11.x) requiring
# Node ≥22 → `ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite` on this Node 20 image →
# container exits(1) before the server binds $PORT (Cloud Run "failed to start").
CMD ["/app/node_modules/.bin/tsx", "src/index.ts"]
# deploy: dev Cloud Run secrets wired (WORKER_SHARED_SECRET, DATABASE_URL) 2026-07-02
