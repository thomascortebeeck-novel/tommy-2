# syntax=docker/dockerfile:1

FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /app

# ── Stage 1: install all workspace deps ───────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json  ./packages/shared/package.json
COPY packages/db/package.json      ./packages/db/package.json
COPY packages/config/package.json  ./packages/config/package.json
COPY services/worker/package.json  ./services/worker/package.json
RUN pnpm install --frozen-lockfile

# ── Stage 2: pnpm deploy (self-contained bundle for this service) ─────────────
FROM deps AS deploy-stage
COPY packages/ ./packages/
COPY services/worker/ ./services/worker/
RUN pnpm --filter @novel/worker deploy --prod /deploy

# ── Stage 3: lean runtime image ───────────────────────────────────────────────
FROM node:20-alpine AS runtime
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app
COPY --from=deploy-stage --chown=appuser:appgroup /deploy ./

USER appuser

EXPOSE 8081
ENV PORT=8081 NODE_ENV=production

# Run directly via the bundled tsx binary — NOT `pnpm start` (runtime corepack
# downloads pnpm 11.x needing Node ≥22 → node:sqlite crash on this Node 20 image).
CMD ["/app/node_modules/.bin/tsx", "src/index.ts"]
# deploy: dev Cloud Run secrets wired (WORKER_SHARED_SECRET, DATABASE_URL) 2026-07-02
