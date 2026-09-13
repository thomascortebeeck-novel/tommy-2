# Novel Experience — backlog (Task DAG §21)

Materialized tickets. Status as of the initial build (2026-06-28). The CEO keeps
this current each heartbeat. `done` = delivered + gate evidence; `todo` = not started.

## E0 — Foundation
- [x] T0.1 Scaffold monorepo + tooling — **done**
- [x] T0.2 ESLint rules incl. frontend `pg` ban — **done**
- [x] T0.3 schema.sql (all §4 tables) — **done**
- [x] T0.4 pg pool + withTransaction — **done**
- [x] T0.5 Seed + Antwerp fixtures — **done**
- [x] T0.6 Zod schemas — **done**
- [x] T0.7 Booking state machine + canTransition + tests — **done** (7 tests)

## E1 — API
- [x] T1.1 Firebase auth + admin gate — **done**
- [x] T1.2 /healthz, /me — **done**
- [x] T1.3 /quiz — **done**
- [x] T1.4 /browse — **done**
- [x] T1.5 POST /bookings (+lead-time/Fri-Sat, slots, match dispatch) — **done**
- [x] T1.6 GET /bookings/:id (user-scoped) — **done**
- [x] T1.7 /admin/bookings + approve + orchestrate dispatch — **done** (12 API tests)

## E2 — Engine (Worker)
- [x] T2.1 geo.ts — **done**
- [x] T2.2 filters.ts + exclusion.ts — **done**
- [x] T2.3 weather.ts (Open-Meteo) — **done**
- [x] T2.4 score.ts (cosine + axis, §6.2) — **done**
- [x] T2.5 rank.ts + top-10 persistence — **done**
- [x] T2.6 pairing.ts — **done**
- [x] T2.7 POST /tasks/match — **done**
- [x] T2.8 POST /tasks/orchestrate (template-only) — **done** (52 worker tests)

## E3 — Frontend & brand
- [x] T3.1 Brand tokens + Tailwind preset — **done**
- [x] T3.2 UI kit — **done**
- [x] T3.3 App shell, routing, AuthContext, React Query — **done**
- [x] T3.4–T3.9 Landing/SignIn/Home/Quiz/Browse/Book/Status/Admin pages — **done**
- [x] T3.10 i18n NL/EN + toggle + detection — **done** (vite build green)

## E4 — Quality, security, delivery
- [x] T4.1 Unit tests (state machine, matching, billing invariants) — **done**
- [x] T4.2 Integration test (lifecycle) — **done**
- [x] T4.3 Security audit vs §11/§15 — **done** (SECURITY-REVIEW.md: OVERALL PASS)
- [x] T4.4 Dockerfiles + GitHub Actions + Terraform + WIF — **done**
- [ ] T4.5 Open PR (human-gated merge) — **blocked on operator** (push needs per-push OK; merge is human-only)

## Open operator actions
1. `claude setup-token` → paste `CLAUDE_CODE_OAUTH_TOKEN` into `.env` + Paperclip secret (enables the CEO/builder LLM layer).
2. Commit + push branch `feat/novel-experience-initial-build` (per-push OK) and open the PR against `main`.
3. (Optional) Install Docker → `pnpm db:up && pnpm db:seed` to run the DB-backed flow end-to-end.
