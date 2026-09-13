# C — Architecture & Boundary Review

**Repo:** `novel-experience-flowfix` · **Date:** 2026-07-24 · **Mode:** READ-ONLY static analysis
**Inputs:** builds on `A-restrictions.md` (matching-path defects) and `B-database.md` (schema/FK/blob).
This review looks at package/service boundaries, the two god files, the messaging outbox, dependency
direction, and config flow. Line refs are `file:line`.

---

## Executive summary

- **One db layer, zero data-access layer.** Both services import the single shared pool `@novel/db`
  (`getPool`/`query`/`withTransaction`, `packages/db/src/pool.ts`). There is **not** a second divergent
  db layer — good. But there is also **no repository/query abstraction on top of it**: the worker embeds
  **56** raw SQL call-sites and the api **73**, all hand-written strings against the *same physical schema
  the api owns* (`schema.sql`). The two services are coupled through the database, not through a contract. **(C1, P1)**
- **The "dedupe-key outbox" is three near-duplicate pipelines with two incompatible idempotency
  conventions.** `email_messages`/`push_messages` use a real `dedupe_key TEXT UNIQUE` + `ON CONFLICT`
  (`schema.sql:1383,1717`); `whatsapp_messages`/`partner_messages` have **no dedupe_key** and rely on
  non-atomic `WHERE NOT EXISTS (… step_key …)` guards over a **non-unique** index (`schema.sql:1332`).
  Three sender modules and three dispatch handlers re-implement the same poll→send→record loop. **(C2, P1)**
- **Import direction is clean.** `apps/web` imports only `@novel/shared` (21×), never `@novel/db`/`pg`/
  `express`/service code. `packages/shared` imports nothing downward from services/apps. No runtime cycles found. **(positive)**
- **Domain wire-types are single-sourced** in `packages/shared/src/schemas.ts` (zod). Worker's own interfaces
  are compute-internal, not duplicates. The gap is *persisted row shapes*, re-typed inline at every SQL site. **(C8, P3)**
- **Worker `app.ts` (3603) and api `admin.ts` (1702)** are the two structural liabilities; both decompose
  cleanly along handler/route seams into independent PRs. **(C3 P2, C4 P2)**
- **No validated env/config anywhere.** No zod env schema, no `config.ts`/`env.ts` in either service;
  ad-hoc `process.env` reads (api **110**, worker **48**) fail *late* at first use, not at boot. **(C5, P2)**
- **Shared types are marooned in the god files.** 19 api route files import `type AppDeps` from `../app.js`;
  worker leaf modules import `type DbQuery` from `../app.js`. Type-only (no runtime cycle) but it makes the
  god file double as the types hub, blocking clean extraction. **(C6, P2)**

---

## 1. Boundary map — owns / leaks

| Package/Service | Owns | Leaks / boundary problems |
|---|---|---|
| `packages/db` | The **only** Postgres access primitive: `getPool`/`query`/`withTransaction`/`closePool` (`pool.ts`), seed, prod-sync tooling, Antwerp fixtures. | Exposes only a thin `query(text, params)` — **no query objects, no typed repositories**. Every caller writes raw SQL. `main`/`types` point at `./src/index.ts` (ships TS source, not built dist). |
| `packages/shared` | Single source of truth for **wire/domain types** (`schemas.ts` zod: `BookingCreate`, `MatchTask`, `SlotType`, `Activity/RestaurantCreate/Update`), status machine (`booking-status.ts`), messaging **vocabulary + policy** (`messaging-policy.ts`), tokens, restrictions map, telemetry/alerting. | **Reads `process.env`** in `alerting.ts:41,66,73` and `test-mode.ts:34` — a pure/leaf package reaching into ambient env instead of receiving it (C7). Otherwise clean: imports nothing from services/apps. |
| `packages/scheduling` | Google Cloud Tasks enqueue wrapper (`configureScheduler`). | Clean. Zero `process.env` reads. |
| `packages/config` | Brand tokens CSS + tailwind preset only. | Name collides with the *idea* of runtime config; it is **not** an app-config package (no env schema lives here). |
| `services/api` (Express/Zod) | HTTP surface, auth (Firebase), route handlers, **owns `schema.sql`** and `migrations/`, marketing enqueue, webhooks. Composition root in `index.ts`→`app.ts`. | Writes the schema by hand-SQL across 73 sites; **worker writes the same tables** (see C1). `admin.ts` god file (C4). 110 scattered `process.env` reads, no validated config (C5). |
| `services/worker` (matching + sweeps) | Matching pipeline (`matching/*`), 10 sweep/dispatch handlers, day-of sequencing, WhatsApp/email/push senders, flow engine. | Embeds **56 raw SQL sites** against api-owned tables incl. `whatsapp_messages`, `booking_slots`, `match_candidates`, `push_subscription` (C1). `app.ts` god file (C3). Shared injectable types (`DbQuery`, `WorkerDeps`) live *in* `app.ts` (C6). |
| `apps/web` (Vite/React) | UI only. | **Clean**: imports `@novel/shared` (21×) and nothing server-only; **0** `process.env` reads (uses Vite `import.meta.env`). No leak. |

### 1a. Is worker db-access divergent from api's? — No.
Both go through `@novel/db`. `services/worker/src/index.ts:6` `import { query, withTransaction } from "@novel/db"`;
api `lib/*` and `routes/admin.ts:7` import the same. **One pool, one primitive.** The problem is the *absence*
of a layer above it: the worker and api independently hand-author SQL against a schema only the api "owns"
(migrations live under `services/api/src/db/`). A column rename in an api migration silently breaks a worker
SQL string — there is no compile-time contract. This is textbook shared-database coupling between two
independently-deployed services.

### 1b. Type duplication — low, and single-sourced.
`packages/shared/src/schemas.ts` is the SSOT for all wire/domain zod types (`schemas.ts:23,44,106,188,279,589,624`).
Worker interfaces (`MatchScoreInput`, `BookingVenues`, `ActivityEnvInfo`, `MatchWeights`) are internal to the
matching compute and are **not** re-declarations of shared types. Spot-check of booking/match/restriction/slot:
no cross-package duplicate definitions. The one real gap is **persisted row shapes** — every `SELECT` re-declares
its result columns inline (e.g. `app.ts:564` `{ step_key: string | null; … }`), so the same
`whatsapp_messages`/`booking_slots` row is retyped dozens of times with no canonical DB-row type (C8).

### 1c. Import direction — clean, no downward leaks.
- `apps/web` → server-only imports (`@novel/db`, `pg`, `express`, `services/*`): **none found**.
- `packages/shared`/`packages/scheduling` importing from `services/`/`apps/`: **none found**.
- Direction is strictly `apps/web → shared`, `services/* → shared,db,scheduling`. Correct DAG at the *package* level.

---

## 2. God-file decomposition

### 2a. Worker `services/worker/src/app.ts` — 3603 LOC → 12 modules

Handler seams verified by line (`async function handle*` / helpers / routes). Each row is an independent PR;
suggested order: warm-ups (deps, contingency, retention) → dispatch trio → the three big handlers.

| Proposed file | Responsibility | ~LOC moved | Risk |
|---|---|---|---|
| `deps.ts` | `WorkerDeps`, `DbQuery`, `DbWithTransaction`, all `*Summary` types (currently 96-171) | ~80 | **Low** — pure move; unblocks C6 (leaf modules stop importing `app.js`) |
| `http/server.ts` | `createApp` factory, `workerAuth` (172-184), all 13 `/tasks/*` routes (192-484) — thin dispatch to handlers | ~300 | **Low** — routes already delegate |
| `dispatch/whatsapp.ts` | `handleDispatch` (553-689) + `loadBookingVenues` (490-534) | ~180 | Med — shares WA client/capture |
| `dispatch/email.ts` | `handleDispatchEmail` (719-828) | ~110 | Med |
| `dispatch/push.ts` | `handleDispatchPush` (866-1012) | ~150 | Med |
| `match/handler.ts` | `handleMatch` (1015-1491) — candidate load, filter, score, persist | ~480 | **High** — core matching, heaviest test surface |
| `orchestrate/handler.ts` | `handleOrchestrate` (1540-1911), `makePartnerToken` (1495), `notifyPartnerSlack` (1514), `startBookingConfirmedFlows` (2051-2086) | ~560 | **High** — many outbox writes (partner + WA) |
| `feedback/handler.ts` | `handleFeedbackCapture` (1985-2050), `enqueueFeedbackAsks` (1933), `feedbackAskAnswered` (1912) | ~130 | Med |
| `escalate/handler.ts` | `handleEscalate` (2133-2348) | ~215 | Med — mutates `matched_entity_id` (see A5) |
| `dayof/handler.ts` | `handleDayOf` (2386-2885), `enqueueEssentials24h` (2886-3047), `resolveGameSlots` (3078-3271), `slotTimingTag`/`escapeEssentialsHtml` | ~900 | **High** — largest seam, timing-sensitive |
| `contingency/handler.ts` | `handleContingency` (3299-3408) | ~110 | **Low** — self-contained |
| `retention/handler.ts` | `handleRetention` (3461-3603) | ~145 | **Low** — self-contained GDPR scrub |

Note: the three `dispatch/*` files are the natural home for the C2 outbox unification — do C2 as part of extracting them, not after.

### 2b. Api `services/api/src/routes/admin.ts` — 1702 LOC → 7 sub-routers + index

`adminRouter(deps)` (28) mounts ~30 routes spanning 8 domains. Split into per-domain sub-routers composed by a thin index.

| Proposed file | Routes (line) | ~LOC moved | Risk |
|---|---|---|---|
| `admin/themes.router.ts` | GET/POST/PATCH/DELETE `/themes` (46-212) | ~166 | Low |
| `admin/settings.router.ts` | GET/PATCH `/settings` (213-238) | ~26 | Low |
| `admin/bookings.router.ts` | list/approve/reject/dayof-plan/candidates/detail/slots·attach/time/request-availability/simulate-dayof/messages (239-528, 1057-1341) | ~700 | **High** — core admin surface, booking state transitions |
| `admin/moderation.router.ts` | `/reviews`, `/contingencies`, `/waitlist` (625-733) | ~110 | Low — read-mostly |
| `admin/conversations.router.ts` | `/conversations`, `/conversations/thread`, `/conversations/:id/send` (734-1056) | ~320 | Med — outbound send |
| `admin/comms.router.ts` | `/broadcast`, `/bookings/:id/send-confirmation` (1342-1448) + `sendPartnerOutreachEmails` (1639) | ~170 | Med — outbound; guarded by `assertOutboundAllowed` |
| `admin/users.router.ts` | `/users`, `/users/:id` (1449-1638) | ~190 | Low |
| `admin/index.ts` | compose sub-routers, keep `adminRouter(deps)` signature | ~30 | Low — preserves the public factory |

---

## 3. Outbox / dispatch verdict — **NOT one abstraction; three copies + two idempotency conventions**

**Idempotency is split into two incompatible mechanisms:**

| Table | Idempotency | Where | Atomic? |
|---|---|---|---|
| `email_messages` | `dedupe_key TEXT UNIQUE` + `ON CONFLICT (dedupe_key) DO NOTHING` | `schema.sql:1383`; `lib/marketing-enqueue.ts:177-181`; `lib/email-verification.ts:100-103` | **Yes** (unique index) |
| `push_messages` | `dedupe_key TEXT UNIQUE` + `ON CONFLICT (dedupe_key) DO NOTHING` | `schema.sql:1717`; `lib/marketing-enqueue.ts:255-259` | **Yes** |
| `whatsapp_messages` | **no dedupe_key**; `INSERT … SELECT WHERE NOT EXISTS (… step_key …)` / pre-`SELECT 1` guard | `app.ts:1732-1737, 1958-1962, 1950`; index `schema.sql:1332` is **non-unique** | **No** — TOCTOU race |
| `partner_messages` | **no dedupe_key**; plain `INSERT` (`app.ts:1761,1776`) | — | **No** |

**Sender modules are three parallel re-implementations**, each with its own transport enum, `resolveXTransport()`,
capture client, real client, and `delivery_status`/`provider_message_id`/`error_message` recording:
- `mailer.ts` — `MailTransport = "resend"|"capture"|"none"`, `resolveMailTransport` (60), `createCaptureMailer` (109), `createResendMailer` (142).
- `push-sender.ts` — `PushTransport = "fcm"|"capture"|"none"`, `resolvePushTransport` (87), `sendPush` (138), `createFcmSend` (216).
- `whatsapp.ts` — `WhatsAppTransportMode = "capture"|"real"|"stub"`, `resolveWhatsAppTransportMode` (183), `createCaptureWhatsAppClient` (211), `createWhatsAppClient` (285).

**Dispatch handlers are three parallel copies** of the same poll→send→record loop:
`handleDispatch` (WA, `app.ts:553`), `handleDispatchEmail` (719), `handleDispatchPush` (866) — each runs
`SELECT … WHERE sent_at IS NULL AND delivery_status='pending' AND scheduled_for <= $1 ORDER BY scheduled_for ASC`
against its own table, sends per row, writes back status.

**`messaging-policy.ts` is the shared *vocabulary + policy* layer, not the outbox.** It defines the channel/category/
trigger/interactive enums (`MESSAGE_CHANNELS`, `MESSAGE_CATEGORIES`, `OUTBOUND_TRIGGERS`, 42-193) and the send-gate
asserts (`assertOutboundAllowed`, `assertAudienceSendAllowed`). It does not touch enqueue, dedupe, or dispatch.

### Proposed unifying interface
1. **One idempotency convention:** add `dedupe_key TEXT UNIQUE` to `whatsapp_messages` + `partner_messages`,
   backfill from `booking_id:step_key`, and replace the `NOT EXISTS` guards with `ON CONFLICT (dedupe_key) DO NOTHING`.
   Closes the WhatsApp double-send race (C2 teeth).
2. **One `Outbox` port** in `packages/shared` (or a new `packages/messaging`):
   `enqueue(channel, dedupeKey, payload, scheduledFor): Promise<{inserted: boolean}>`,
   `pollDue(channel, now, limit)`, `markSent(id, providerMessageId)`, `markFailed(id, error)`.
3. **One `Transport` adapter interface** `{ send(payload): Promise<{providerMessageId}> }`, implemented by the three
   existing senders; transport-mode resolution collapses to one `resolveTransport(channel, env)`.
4. **One generic dispatch loop** parametrized by channel, replacing the three `handleDispatch*` handlers (fits the
   `dispatch/*` split in §2a).

---

## 4. Dependency direction / cycles

**Tooling note:** `pnpm dlx madge --circular` failed on this Windows host (dlx cache `ENOENT` on madge's own
`package.json`, not a repo error). Fell back to manual back-edge spot-checks.

**No runtime import cycles found.** The only back-edges into the god files are **type-only** (erased at compile,
so no runtime cycle) but they are a real structural smell:
- 19 api route files: `import type { AppDeps } from "../app.js"` (`admin.ts:9`, `me.ts:11`, `marketing.ts:22`, … `webhooks.ts:16`).
- Worker leaf modules: `import type { DbQuery } from "../app.js"` (`dayof/tokenParams.ts:12`), `import type { DbQuery, DbWithTransaction } from "./app.js"` (`flowEngine.ts:20`).

Both god files therefore double as the project's shared-types hub. Extracting those types to `deps.ts`/`types.ts`
(C6) removes the back-edges and is a prerequisite for the §2 splits landing cleanly.

---

## 5. Config / env flow

- **No validated config anywhere.** Grep for a zod-parsed env schema (`z.object(...env)`, `envSchema`, `parseEnv`)
  across api/worker/config: **0 matches**. `find` for `config.ts`/`env.ts`/`secrets.ts` in `services/api/src` and
  `services/worker/src`: **none** (only `packages/db/src/sync/config.ts`, which is prod-sync tooling).
- **Ad-hoc `process.env` reads:** api **110**, worker **48**, shared **32** (mostly tests; real = `alerting.ts` ×3 + `test-mode.ts` default param), db 4, web **0**, scheduling **0**.
- **Partial composition roots exist** — `services/api/src/index.ts` and `services/worker/src/index.ts` assemble
  `AppDeps`/`WorkerDeps` and inject them — but the env *reads* are not funneled there; 110 api reads are spread
  across `lib/*` and `routes/*`. A missing or typo'd secret surfaces at *first use* (mid-request / mid-sweep),
  not at boot.
- **Recommendation:** one `config.ts` per service exporting a `z.parse(process.env)` result, parsed once in
  `index.ts` and passed through `AppDeps`/`WorkerDeps`; forbid `process.env` outside that module via lint. Fail fast at boot.

---

## Findings

### C1 — Two services share one physical schema via hand-written SQL, with no data-access layer · **P1** · effort **L** · confidence **High**
**Claim:** `services/api` owns `schema.sql`/`migrations`, yet `services/worker` writes the same tables directly
through 56 raw SQL strings (api adds 73). The only shared abstraction is `@novel/db`'s `query(text, params)` —
there is no repository, no typed row model, no schema contract between the services.
**Evidence:** worker SQL sites count = 56, api = 73 (grep `pool.query|client.query`); both import `@novel/db`
(`worker/index.ts:6`, `admin.ts:7`); worker writes api-owned tables incl. `whatsapp_messages` (`app.ts:1732`),
`booking_slots` (A5: `app.ts:2324`), `match_candidates`, `push_subscription`; migrations live only under
`services/api/src/db/` (B4).
**Failure scenario:** an api migration renames/retype a column (e.g. `booking_slots.matched_entity_id`); the
worker's hand-SQL still references the old name and fails at runtime in a sweep, with no compile-time signal.
Compounds B4 (schema.sql not replay-equivalent) — the two services can drift independently.
**Fix direction:** introduce a typed data-access layer (repository functions or a shared `packages/db` query
module returning shared row types) that both services consume; make schema changes go through it.

### C2 — Messaging outbox is three duplicated pipelines with two incompatible idempotency conventions; WhatsApp dedupe is non-atomic · **P1** · effort **L** · confidence **High**
**Claim:** `email_messages`/`push_messages` dedupe via `dedupe_key UNIQUE`+`ON CONFLICT`; `whatsapp_messages`/
`partner_messages` have no dedupe_key and use non-atomic `WHERE NOT EXISTS(… step_key …)` over a **non-unique**
index. Three sender modules and three dispatch handlers re-implement the same poll/send/record logic.
**Evidence:** `schema.sql:1383,1717` (dedupe_key UNIQUE) vs `schema.sql:1332` (non-unique WA index) and
`app.ts:1732-1737,1958-1962` (NOT EXISTS guard); senders `mailer.ts:60/109/142`, `push-sender.ts:87/138/216`,
`whatsapp.ts:183/211/285`; handlers `app.ts:553/719/866`; policy-only shared layer `messaging-policy.ts:42-193`.
**Failure scenario:** two concurrent sweeps (or a retried Cloud Task) both evaluate the WhatsApp `NOT EXISTS`
guard before either inserts → **duplicate WhatsApp message** to the customer; email/push are protected from the
same race by their UNIQUE constraint. Divergence also means every new channel re-copies ~250 LOC.
**Fix direction:** §3 — one dedupe_key convention (add to WA/partner tables), one `Outbox` port, one `Transport`
adapter, one generic dispatch loop.

### C3 — Worker `app.ts` is a 3603-LOC god file mixing HTTP server, 10 handlers, enqueue, and helpers · **P2** · effort **L** (as ~12 independent PRs) · confidence **High**
**Claim:** the entire worker runtime — Express factory + 13 routes, all matching/orchestrate/dispatch/dayof/
escalate/contingency/retention/feedback handlers, and their SQL helpers — lives in one file.
**Evidence:** `app.ts` 3603 LOC; handler map in §2a (551, 719, 866, 1015, 1540, 1985, 2133, 2386, 3299, 3461).
**Failure scenario:** every worker change touches one file → merge contention, 2052-LOC test file coupled to it,
and edit-without-full-read risk. Blocks parallel work and raises regression blast radius.
**Fix direction:** §2a table (start with `deps.ts` + contingency/retention).

### C4 — Api `admin.ts` is a 1702-LOC single router across 8 domains · **P2** · effort **M** · confidence **High**
**Claim:** `adminRouter` bundles themes, settings, bookings, moderation, conversations, comms, and users in one file.
**Evidence:** `admin.ts` 1702 LOC; ~30 routes mapped in §2b (46-1638) + helper `sendPartnerOutreachEmails` (1639).
**Failure scenario:** same god-file dynamics as C3 on the admin surface; the booking-state and outbound-comms
routes (highest risk) sit next to trivial theme CRUD.
**Fix direction:** §2b — 7 domain sub-routers behind the unchanged `adminRouter(deps)` factory.

### C5 — No validated env/config; secrets fail late, reads scattered · **P2** · effort **M** · confidence **High**
**Claim:** neither service has a config module or a zod-parsed env schema; env is read ad-hoc across the codebase.
**Evidence:** zod-env grep = 0; `find` for config/env/secrets in `services/*/src` = none; `process.env` reads
api 110, worker 48; composition happens in `index.ts` but reads are not funneled there.
**Failure scenario:** a missing `RESEND_API_KEY`/`FCM_*`/`SLACK_WEBHOOK_URL` is discovered mid-sweep or
mid-request as an undefined-deref, not at boot; no single place documents required env.
**Fix direction:** §5 — one `config.ts` per service, `z.parse(process.env)` once at boot, injected via deps; lint-ban `process.env` elsewhere.

### C6 — Shared injectable types marooned in the god files (type-only back-edges) · **P2** · effort **S** · confidence **High**
**Claim:** `DbQuery`/`DbWithTransaction`/`WorkerDeps` and `AppDeps` are declared inside the god files, so leaf
modules import *upward* from `app.js` for types.
**Evidence:** worker `dayof/tokenParams.ts:12`, `flowEngine.ts:20` import `type DbQuery` from `app.js`; 19 api
route files import `type AppDeps` from `../app.js` (`admin.ts:9` … `webhooks.ts:16`).
**Failure scenario:** no runtime cycle (types erase), but the god file cannot be split without first relocating
these types, and any leaf module pulls the god file into its type graph.
**Fix direction:** extract to `deps.ts`/`types.ts` (first PR of §2a/§2b).

### C7 — `packages/shared` reads ambient `process.env` · **P3** · effort **S** · confidence **High**
**Claim:** a pure/leaf package reaches into environment instead of receiving it, creating a hidden runtime dependency.
**Evidence:** `alerting.ts:41,66,73` (`ALERT_MIN_LEVEL`, `SLACK_WEBHOOK_URL`, `NODE_ENV`); `test-mode.ts:34`
defaults its param to `process.env` (benign, param-injectable).
**Failure scenario:** shared behaves differently depending on the host process's env, and cannot be unit-tested
or reused without that env present; couples "pure" shared to deployment config.
**Fix direction:** pass alert config in from each service's config module (ties to C5).

### C8 — Persisted row shapes re-typed inline at every SQL site; no canonical DB-row types · **P3** · effort **M** · confidence **High**
**Claim:** the same table row is retyped anonymously at each `query<T>()` call; `packages/shared` has wire types
but no persisted-row types, so DB shapes are duplicated across handlers.
**Evidence:** e.g. `app.ts:564` inline `{ id; booking_id; user_id; body; step_key: string|null; template_id }`
for `whatsapp_messages`, repeated at other WA reads (`app.ts:1950,1996`); pattern recurs across all 56 worker sites.
**Failure scenario:** a column change requires finding and editing every inline shape; drift between two inline
shapes of the same row goes uncaught. Low urgency, but it is the type-safety gap C1's DAL would also close.
**Fix direction:** define shared DB-row types alongside the DAL (C1); generate or hand-maintain one per table.

---

## Method notes / limits
- No Postgres executed; all static reads of source + `schema.sql`. SQL-site counts are grep tallies of
  `pool.query`/`client.query` (call-sites, not distinct statements).
- `madge` could not run (Windows `pnpm dlx` cache ENOENT on madge itself); cycle conclusion is from targeted
  back-edge greps (imports of `app.js`/`../app`), which is sufficient to rule out the likely cycle sites
  (app.ts ↔ matching/dayof, shared ↔ services) but is not a full graph walk.
- Boundary/type conclusions cross-checked against A (matching path) and B (schema); C1/C8 extend B4's drift risk
  to the service-coupling layer, and C2 extends B7 (WA `delivery_status`/index) to the idempotency mechanism.
```
