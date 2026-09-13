# Novel Experience — Project Guide

> The single reference for how this project is built and how it works: architecture,
> commands, the database, the core logic (matching, content, billing), the API surface,
> user stories, and how the autonomous **Paperclip** agent company operates.
> Companion docs live in `docs/{architecture,api-reference,business-context,style-guide,security}.md`
> and the product spec in `NOVEL-EXPERIENCE-PRD.md`. Rules of engagement are in `CLAUDE.md`.

_Last updated: 2026-07-04._

## Table of contents
1. [Product overview](#1-product-overview)
2. [Architecture & tech stack](#2-architecture--tech-stack)
3. [Environments & cost model (dev/prod)](#3-environments--cost-model)
4. [Essential commands](#4-essential-commands)
5. [Data model](#5-data-model)
6. [Core logic](#6-core-logic)
7. [API & worker reference](#7-api--worker-reference)
8. [User stories](#8-user-stories)
9. [Paperclip — the autonomous agent company](#9-paperclip--the-autonomous-agent-company)
10. [Security & hard rails](#10-security--hard-rails)

---

## 1. Product overview

**Novel Experience** is a **surprise-date booking service for couples in Antwerp**. A couple
answers a short taste quiz, books a **mystery evening** (an activity and/or a restaurant), and the
specific venues stay hidden until the **day of** — when the reveal and a light WhatsApp "engagement"
sequence (facts, mini-games) unfold in real time. The product's magic is the *mystery* + the
*day-of engagement*; that is where it lives.

- **Who:** couples (group size 2–6), booking for themselves or gifting via vouchers.
- **When:** Friday & Saturday evenings only; bookings need ~5 days lead time.
- **Where:** Antwerp; distance/travel-time bounded per booking.
- **Languages:** Dutch (default) and English.
- **How the date is built:** a matching engine picks venues that fit the couple's taste, budget,
  distance, accessibility and the weather, while never repeating a venue they've had before.
- **Humans in the loop:** an **admin** approves each match before partners are contacted;
  **partners** (venues) confirm availability via a signed link.
- **Money:** a small service fee per booking (not the venue bill); gift vouchers; append-only
  billing with automatic refunds if a booking can't be confirmed in time.
- **Built by:** *Paperclip*, an autonomous multi-agent "company" (see §9) — with every push,
  prod merge, DB delete and outbound message gated behind a human.

The live product is at **https://app.novel-experience.com** (Firebase Hosting → Cloud Run API →
Cloud SQL). See §3.

---

## 2. Architecture & tech stack

Monorepo — **pnpm workspaces + Turborepo**. TypeScript throughout.

| Package | Role | Stack | Port (local) |
|---|---|---|---|
| `apps/web` | Customer + admin SPA | React + Vite, Tailwind + shadcn, react-i18next, Firebase Auth, TanStack Query | 5173 |
| `services/api` | Public/admin HTTP API | Express, raw `pg`, Zod, Stripe, Firebase Admin | 8080 |
| `services/worker` | Async jobs (match, orchestrate, day-of, contingency, retention) | Express (token-guarded), raw `pg` | 8081 |
| `packages/shared` | Contracts & pure logic | Zod schemas, booking state machine, matching weights, content engine, messaging policy | — |
| `packages/db` | DB access + seed | `pg` pool, `schema.sql` applier, Antwerp fixtures | — |
| `packages/config` | Design tokens / shared config | Tailwind tokens, brand CSS | — |

**Boundaries (enforced):** the frontend never imports `pg` (eslint-blocked); every SQL query is
parameterized and user/tenant-scoped; money is an append-only `billing_ledger`; all outbound
messaging is template-only via an allowlist. See §10.

**Request flow (prod):** browser → Firebase Hosting (static SPA) → calls the Cloud Run **API** →
Postgres (Cloud SQL). Heavy/async work is dispatched to the **worker** (also Cloud Run). Realtime
booking status is projected to Firestore and streamed to the booking page.

> The exhaustive package/dependency detail is in §4 (commands) and §7 (API surface).

---

## 3. Environments & cost model

Two environments, **one** cloud database, engineered to cost ~€0 when idle.

### Dev — local, free
- **Local Postgres via Podman** (Docker Desktop is NOT required — Podman 5.x + a WSL machine are the
  installed setup). Start it with `podman machine start && podman start novel-db` (container `novel-db` =
  `postgres:15`, `novel`/`novel`/`novel` on `:5432`). First-time: `podman run -d --name novel-db -e
  POSTGRES_USER=novel -e POSTGRES_PASSWORD=novel -e POSTGRES_DB=novel -p 5432:5432 docker.io/library/postgres:15`
  then `pnpm db:seed`.
- `DATABASE_URL=postgres://novel:novel@localhost:5432/novel` lives in **`services/api/.env` and
  `services/worker/.env`** (each service's dotenv loads its own cwd `.env`, NOT the root `.env`).
- The committed `docker-compose.yml` (`pnpm db:up`) is the Docker-based equivalent if you ever run Docker;
  the canonical local path here is Podman.
- Fully offline, throwaway. If `/me` 500s, the DB is down or schema-drifted → start it and `pnpm db:seed`
  (`schema.sql` is idempotent).

**Run it locally (step by step):**
1. `podman machine start` — only if the Podman VM is stopped (check `podman machine list` → `LAST UP`).
2. `podman start novel-db` — start the Postgres container (very first time only, use the `podman run …` above).
3. `pnpm db:seed` — apply `schema.sql` + Antwerp fixtures (idempotent; safe to re-run).
4. `pnpm dev` — runs **web (:5173) + api (:8080) + worker (:8081)** together via Turborepo.
5. Open `http://localhost:5173`.

> ⚠️ Run the **whole stack** (`pnpm dev`), **not** `pnpm --filter @novel/web dev` — web-only means no API on
> `:8080`, so `/me`, `/bookings`, `/browse` fail with `ERR_CONNECTION_REFUSED` and Home/Profile render blank.
> ⚠️ `pnpm db:up` calls **`docker`**, which is **not installed** on this machine — use the Podman commands above.

**Admin access:**
- The admin console is at **`/admin`** (`localhost:5173/admin`) — intentionally **no nav link** (type the URL).
- Server-gated by Firebase UID: `requireAdmin` checks the caller against **`ADMIN_UIDS`** (comma-separated) in
  `services/api/.env`, and the API must be running. Client route is auth-only; the data is admin-gated.
- To grant admin: get the account's `firebase_uid` (after it signs in once with the API up) and add it to
  `ADMIN_UIDS`, then restart the API:
  ```bash
  podman exec novel-db psql -U novel -d novel -c "SELECT firebase_uid, email FROM users;"
  ```
  Signing in with an account whose UID is **not** listed yields the "you need admin access" screen even though
  everything else works — it's an account mismatch, not a bug.

**Troubleshooting (the usual first-run snags):**
| Symptom | Cause → fix |
|---|---|
| `'docker' is not recognized` on `pnpm db:up` | Docker isn't installed → use `podman start novel-db`. |
| `AggregateError [ECONNREFUSED] …:5432` on `pnpm db:seed` | Postgres isn't up → `podman machine start` then `podman start novel-db`. |
| `:8080/... ERR_CONNECTION_REFUSED`, blank Home/Profile | API not running → run the **full** stack with `pnpm dev`. |
| `/admin` → "you need admin access" | Signed in with an account whose UID isn't in `ADMIN_UIDS` → sign in as the admin account, or add your UID (above). |

### Prod — `app.novel-experience.com`
- **Firebase Hosting** (static SPA, free tier) → **Cloud Run** API + worker (scale-to-zero → ~€0
  when idle) → **Cloud SQL** `novel-dev-pg` (the only meaningful cost).
- **Cloud SQL is STOPPED by default** (`activation-policy=NEVER`, ~€1/mo storage) and started
  on demand for demos/tests. Started ≈ €8–12/mo.
- There is **one** cloud environment (the `-dev` names are legacy; that GCP project *is* prod).

### Cost table
| Component | Idle | Active |
|---|---|---|
| Cloud SQL `novel-dev-pg` | ~€1/mo (stopped, storage only) | ~€8–12/mo (running) |
| Cloud Run (api + worker) | ~€0 (scale to zero) | pay-per-request (tiny) |
| Firebase Hosting | €0 (free tier) | €0 |
| Artifact Registry | ~€0.10/mo | — |

### Keeping dev & prod in sync
- **Schema parity is automatic** — `schema.sql` is the single source of truth, applied by
  `pnpm db:seed` to whatever `DATABASE_URL` you point at. Dev and prod can't drift structurally.
- **Data sync** (the "buttons"), via `scripts/db/prod-sql.mjs`:
  - `pnpm db:pull` — **prod → local** (overwrites LOCAL only; read-only vs prod). Safe. Use to
    reproduce a prod issue locally.
  - `pnpm db:push` — **local → prod** (OVERWRITES PROD). 🔒 **Human-only, heavily guarded** — see §10.
- **Wake/stop prod DB:** `pnpm db:prod:start` / `pnpm db:prod:stop`.
  ⚠️ The underlying `gcloud ... patch` often prints a "taking longer than expected" timeout even
  though it succeeds — re-check with `gcloud sql instances describe novel-dev-pg --format='value(state)'`.

### Optional future upgrade: Neon
A serverless Postgres (Neon) would auto-suspend compute to zero (true €0) and offers DB branching
(instant dev/prod copies). Swap = change the `database-url` secret only, zero code change. Trade-off:
PII would leave GCP → needs an EU region + a DPA. Not done; documented for later.

### Test mode (`E2E_TEST_MODE=1`) — dev/CI only

One flag, understood by **both** api and worker via `isE2ETestMode()` in
`packages/shared/src/test-mode.ts` (J7, spec D8). When set, test-friendly defaults cascade
without needing the individual vars — explicit env always wins where noted:

| What | Test-mode default | Override |
|---|---|---|
| Booking lead time | same-day allowed (`MIN_LEAD_DAYS` → 0; past dates still rejected) | — |
| Partner confirm timeout | 30 s (prod 24 h) | `PARTNER_CONFIRM_TIMEOUT_MS` wins if set |
| Day-of message offsets | compressed to seconds (as if `DAYOF_OFFSETS_COMPRESSED=1`) | explicit `DAYOF_OFFSETS_COMPRESSED` wins |
| Email transport | `capture` (rows in `email_outbox`) | explicit `none` wins; explicit `resend` is **forced back to capture** with a loud warning — tests never send real email |
| WhatsApp transport | `capture` | non-capture explicit values are forced back to capture with a warning |
| API auth | `Authorization: Bearer e2e-uid:<firebase_uid>` authenticates as that uid (`requireAdmin` still checks `ADMIN_UIDS`) | — |

**Production refusal (hard):** when `NODE_ENV=production`, `isE2ETestMode()` returns `false`
and logs a warning regardless of `E2E_TEST_MODE` — none of the above can activate in a prod
build, and the auth bypass token falls through to the real Firebase verifier and is rejected.

## 4. Essential commands

**Local development** (local DB via **Podman** — see §3)
| Command | Does |
|---|---|
| `podman machine start` | Start the Podman VM (only if `podman machine list` shows it stopped). |
| `podman start novel-db` | Start local Postgres (`novel`/`novel`/`novel` on `localhost:5432`). |
| `pnpm db:seed` | Apply `schema.sql` + Antwerp fixtures to the DB in `DATABASE_URL` (idempotent). |
| `pnpm dev` | Run **web (:5173) + api (:8080) + worker (:8081)** in watch mode (Turborepo). Use this, not web-only. |
| `pnpm --filter @novel/web dev` | Web only — **no API**; use only for pure landing/UI work (data pages will error). |
| `podman exec novel-db psql -U novel -d novel` | Open a psql shell on the local DB (e.g. inspect `users` / `ADMIN_UIDS`). |
| `pnpm db:up` / `db:down` | docker-compose equivalents — **needs Docker (not installed here)**; prefer the Podman commands. |

**Quality gate** (what every change and every autonomous builder must pass)
| Command | Does |
|---|---|
| `pnpm verify` | The single gate — `scripts/verify.mjs` runs **lint → typecheck → test:coverage → i18n:check** (NL/EN key parity) and prints a one-line JSON verdict. No LLM, spends $0. |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Individual Turborepo fan-outs. |
| `pnpm --filter @novel/web test:e2e` | Playwright funnel (chromium); `:visual` for snapshot diffs. |
| `pnpm --filter @novel/web bundle:check` | First-load bundle budget guard. |
| `pnpm --filter @novel/worker eval` | Matching-quality eval harness. |

**Prod database (Cloud SQL) — see §3 & §10**
| Command | Does |
|---|---|
| `pnpm db:prod:start` / `db:prod:stop` | Resume / stop Cloud SQL (billing on/off; data kept). |
| `pnpm db:pull` | Copy **prod → local** (overwrites local; safe). |
| `pnpm db:push` | Copy **local → prod** (OVERWRITES PROD). 🔒 Human-TTY-only, hard-blocks all automation. |

**Deploy (human-gated)**
- Frontend (prod): `pnpm --filter @novel/web build && firebase deploy --only hosting --project novel-experience-c405f`.
- Backend: Cloud Run auto-deploys on push to `develop` (GitHub Actions). Merges/pushes are human-gated.

**Per-package scripts:** `apps/web` adds `preview`, `test:e2e[:visual[:update]]`, `bundle:check`, `i18n:check`, `lighthouse`. `services/api` adds `start`, `test:integration` (booking state machine). `services/worker` adds `start`, `eval`. `packages/config` lint/typecheck/test are no-ops (CSS-only).

## 5. Data model

Postgres 15; `services/api/src/db/schema.sql` is the single source of truth (idempotent DDL).
**The exhaustive, field-level reference for every table, view, invariant and Zod contract is in
[DATA-MODEL.md](DATA-MODEL.md).** The high-level map:

| Domain | Key tables |
|---|---|
| **Users & taste** | `users`, `user_taste_profile` (5 axes + category vector), `user_restrictions`, `user_cuisine_blocklist`, `user_experience_history` (90-day freshness) |
| **Partners & inventory** | `partners`, `activities`, `restaurants` (each with `venue_key`, geo, `price_tier`, `capacity`, accessibility, `theme_tags`, images), `activity_has_category`, `restaurant_has_food_type`, `themed_experiences`, `occasions` |
| **Bookings** | `bookings` (type/group_size/budget_tier/date/status…; `theme_id` FK → themed_experiences for theme nights, 2026-07-08), `booking_slots` (activity/restaurant legs; `chosen_category` = per-slot category/food-type pick, NULL = "surprise me"), `match_candidates` (ranked results), `slot_inventory` (finite Fri/Sat capacity), `booking_slot_audit` |
| **Messaging & reviews** | `whatsapp_messages`, `partner_messages`, `reviews` (per-slot 1–5), `experience_review` (overall 1–5, one/booking), view `entity_rating_aggregate` |
| **Billing & vouchers** | `billing_ledger` (append-only), `vouchers` |
| **Content/engagement** | `content_item`, `content_rule_set`, `content_predicate`, `content_delivery` (send + uniqueness ledger), `content_feedback` (+aggregate view), `engagement_sessions` |
| **WhatsApp flows** | `whatsapp_inbound_messages`, `whatsapp_conversations`, `conversations`, `messages`, `whatsapp_flows`/`_nodes`/`_state` (reveal-order guard) |
| **Consent & prefs** | `user_channel_prefs`, `user_channel_category_prefs`, `user_consent_log` (append-only) |
| **Ops** | `booking_contingency` (weather review), `partner_confirm_tokens` (signed links), `audiences`/`automations`/`campaign_runs` (marketing), `waitlist` |

**Cross-cutting invariants:** append-only money (`billing_ledger`) and audit tables; UNIQUE idempotency
keys (`provider_ref`, `venue_key`, `token_hash`, `stripe_session_id`); archival by `active`/status
flags and GDPR `anonymized_at` (never row-delete); concurrency guards on `slot_inventory` and the
active-entity partial-unique index. Full detail per table in [DATA-MODEL.md](DATA-MODEL.md).

## 6. Core logic

### 6.1 Booking lifecycle — the locked 10-state machine
`packages/shared/src/booking-status.ts`. Every `bookings.status` write (in API and worker) goes through
`assertTransition(from, to)`, which throws on an illegal jump.

| State | Meaning |
|---|---|
| `queued` | Placed; `booking_created` email fired; awaiting the matcher. |
| `matching` | Worker running filter → score → rank. |
| `awaiting_approval` | Candidates found & persisted; waiting for admin approval. |
| `approved` | Admin approved the shortlist. |
| `contacting` | Reaching out to venues for availability. |
| `confirmed` | Every slot confirmed; confirmation email + first WhatsApp; locked in. |
| `day_of` | The evening has started; day-of sequence runs. |
| `completed` | Window (~4h) elapsed. **Terminal.** |
| `no_availability` | No eligible candidate / slot unconfirmable. **Terminal.** |
| `cancelled` | User- or auto-cancelled (24h no-show refund). **Terminal.** |

**Legal transitions:** `queued→{matching,cancelled}` · `matching→{awaiting_approval,no_availability,cancelled}`
· `awaiting_approval→{approved,cancelled}` · `approved→{contacting,cancelled}` ·
`contacting→{confirmed,no_availability,cancelled}` · `confirmed→{day_of,cancelled}` · `day_of→{completed}`.
Note `cancelled` is reachable from every state up to `confirmed`, **but not from `day_of`** (once the
evening starts, the only exit is `completed`).

### 6.2 Matching engine — how a couple is matched to venues
`services/worker/src/matching/*`, run on `/tasks/match`. Pipeline: **FILTER → SCORE → RANK(cap 10) → PAIR**,
per slot (activity and restaurant ranked independently).

**FILTER** (`filters.ts`) — all-or-nothing gates, first failure rejects with a reason:
| Filter | Rule |
|---|---|
| Geo | reject if home→venue Haversine km > booking `maxDistanceKm` |
| Travel time | reject if `travelMinutes(km, mode) > 90` (`MAX_TRAVEL_MIN`; car 40 / public 20 / walk 5 km/h) |
| Budget | reject if `|price_tier − budget_tier| > 1` (±1 tier) |
| Accessibility | candidate must carry every requested accessibility flag |
| Group capacity | `groupSize` must be within `[capacity_min, capacity_max]` |
| Weather | reject if `weather_sensitive && outdoor && forecast.poor` |
| Cuisine | restaurants: reject if any food type ∈ the couple's cuisine blocklist |
| History | (pre-filter) exclude any entity done within **90 days** (`HISTORY_WINDOW_DAYS`) |

**SCORE** (`score.ts`, locked weights `SCORE_WEIGHTS`):
```
score = 0.40·tasteCosine  (cosine of user vs venue category vectors)
      + 0.30·axisAlignment (mean closeness across the 5 taste axes)
      + 0.15·distanceFactor (closer = higher)
      + 0.15·categoryStrength (per-slot chosenCategory pick; 0.1 floor on "surprise me".
                               Activities: the venue's weight for that category;
                               restaurants: 1.0 when the picked food type matches — 2026-07-08)
      + 0.05·freshnessBonus  (venue's partner < 30 days old)
      − 0.10 weatherPenalty  (outdoor + poor forecast)
      − 0.07 per diversity collision (repeat category/cuisine in the chain, cap 4)
```
Plus additive **nudges** (kept outside the locked §6.2 core): occasion affinity +0.05,
rating bonus up to +0.05 (needs ≥2 reviews). The old per-booking theme-tags nudge was removed
2026-07-08 with `bookings.theme_tags` — vibe steering now happens via per-slot `chosen_category`
and theme presets. A total below `LOW_CONFIDENCE_MATCH_THRESHOLD = 0.40` fires a
warning alert but the candidate is still kept.

**Theme presets (2026-07-08):** a `type='themed'` booking references a `themed_experiences`
row (`bookings.theme_id`); the API derives both slots from the preset and stores its
activity/restaurant as each slot's `preferred_entity_id` — the same J2 pin path then ranks an
ELIGIBLE preferred entity #1 (`breakdown.pinned`, real score; ineligible falls back to normal
ranking, so the hard gates above still protect the couple).

**RANK** — sort desc, cap at `MAX_CANDIDATES = 10`, assign `rank`. **PAIR** (multi/themed) — take top-1
activity + top-1 restaurant, `combinedScore = avg`. **Weather** via Open-Meteo (no key), cached 6h;
`poor = rain ≥ 60% or wind ≥ 40 km/h`, `cold = maxTemp ≤ 10°C`; degrades gracefully if the API is down.

**Flow:** `queued → matching` → per-slot filter/score/rank → one transaction inserts `match_candidates`
(idempotent, never DELETE) and sets `awaiting_approval` (or `no_availability`) under a `SELECT … FOR UPDATE`
lock. An admin then approves → `/tasks/orchestrate` contacts partners.

### 6.3 Content / engagement engine (the day-of magic)
`packages/shared/src/content-engine.ts` — pure selection over **admin-authored, pre-approved** items; it
never writes copy or adds a send. Items are `fact | game | instruction | prompt`, each targeted by
rule-sets of predicates (15 params × 8 operators; `is_gate` predicates must match or the set is ineligible;
predicates **fail closed** so a mis-authored rule can't widen a send).

- **Budget (rule a):** per day-of step — reveal 1, post-activity 2 (only if both slots), dinner-game-offer 1,
  dinner-game 1 → a single-slot evening gets **2** extra content pieces, activity+restaurant gets **4**.
- **Couple-fit (rule b):** bonus (≤6) for matching the couple's taste axes / category / theme / occasion.
- **Feedback prior (rule d):** bonus (≤8) scaled by an item's average 1–5 feedback, gated at ≥2 ratings.
- **Uniqueness (rule e):** never re-send an item the couple has already seen in any booking (the
  `content_delivery` ledger). Selection prefers distinct kinds, then fills the budget; falls back to a
  default item, then to the static template (zero regression).
- **Feedback → attribution:** after the evening the couple rates activity/restaurant (if present) and the
  **overall Novel Experience** (always) 1–5 via WhatsApp buttons; the overall score is attributed to **every**
  content item delivered that booking, feeding each item's quality prior — so the best-loved games rise over time.

### 6.4 Messaging governance
`packages/shared/src/messaging-policy.ts`. A message leaves the system only via a **system_event on the
allowlist** (template-only, all `transactional`) or an explicit **admin** action — there is deliberately no
autonomous/AI initiator. `assertOutboundAllowed` throws unless `(trigger, channel)` is allowlisted, the send
is template-only (no free-form), and the `templateId` matches. Marketing exists **only** as the admin
`audience_broadcast` action and only to `marketing_opt_in = true` recipients; transactional categories can't
be opted out of. Free-form CS replies are allowed only inside the 24h WhatsApp service window. **Email is
admin-only.**

### 6.5 Billing
`services/api/src/routes/billing.ts` + worker day-of. **Append-only** `billing_ledger` (refunds are new
`type='refund'` rows; never UPDATE/DELETE). Service fees: **single €3.99 · multi €4.99 · themed €5.90**
(`SERVICE_FEE_EUR`; this is the booking fee, not the venue bill). **Stripe idempotency:** the money row is
written only on `checkout.session.completed`, keyed by `provider_ref = session id` with
`UNIQUE + ON CONFLICT DO NOTHING`; `payment_intent.succeeded` is a deliberate no-op (different object id →
would double-charge). **24h auto-refund:** if a booking isn't `confirmed` by 24h before start
(`AUTO_REFUND_HOURS`), the day-of sweep appends a refund row (idempotent `provider_ref = auto-refund:fee:{id}`)
and cancels it — all under the locked state machine.

## 7. API & worker reference

### API (`services/api`, :8080)
Auth: `requireAuth` (Firebase Bearer), `requireAdmin` (allowlisted UIDs), or HMAC (3 webhooks, registered
before `express.json()` so the raw body survives signature checks).

| Router | Routes (auth) |
|---|---|
| health | `GET /healthz` (public); `GET /internal/errors` (localhost-only) |
| **me** (`requireAuth`) | `GET/PATCH /me`, `PATCH /me/phone`, `GET /me/profile`, `PATCH /me/restrictions`, `PATCH /me/interests`, `POST/PATCH /me/consent`, `GET/PATCH /me/taste-profile`, `GET /me/export` (GDPR) |
| **quiz** (`requireAuth`) | `POST /quiz` — upsert taste profile + restrictions + blocklist (rate-limited) |
| **browse** (`optionalAuth` — public, guests get neutral personalisation) | `GET /browse/taxonomy` (occasions + themes + booking vocabularies: activityCategories, foodTypes, themedExperiences; in-process cache 60s), `GET /browse` (filtered venues, LRU-cached 60s; projection exposes mystery-safe `categories`/`food_types` slugs), taxon pages mirroring the booking vocabularies: `GET /browse/category/:category` (activity aggregate), `GET /browse/food_type/:foodType` (restaurant aggregate), `GET /browse/theme/:slug` (themed_experiences preset detail) |
| **bookings** (`requireAuth`) | `POST /bookings` (create + reserve capacity + fire match; `type='themed'` derives both slots from the `themed_experiences` preset), `GET /bookings`, `GET /bookings/:id`, `POST /bookings/:id/{review,cancel,reschedule}`, `GET /bookings/config` (public date-rule mirror) |
| **billing** | `POST /billing/webhook` (Stripe HMAC, raw body), `POST /billing/checkout` (auth), `POST /billing/refund/:id` (admin) |
| **waitlist** | `POST /waitlist` (public, IP-rate-limited) |
| **admin** (`requireAdmin`) | `GET /admin/check`; bookings review: `GET /admin/bookings`, `:id/{approve,reject,candidates,detail}`, `:id/slots/:slotId/attach`, `:id/{request-availability,send-confirmation}`; `GET /admin/{reviews,contingencies,waitlist,users}`, `GET /admin/users/:id`; conversations `GET /admin/conversations[/:id]`, `:id/send`; `POST /admin/broadcast` |
| **marketing** (`requireAdmin`) | `GET/POST /admin/audiences` (+`:id` GET/PATCH), `GET/POST /admin/automations` (+`:id` GET/PATCH, `:id/run`), `GET /admin/campaign-runs` |
| **partners** (`requireAdmin`) | CRUD (create/patch; archive via `active=false`, never DELETE) for `/admin/{partners,activities,restaurants}` |
| **webhooks** | `GET /webhooks/whatsapp` (public, Meta handshake), `POST /webhooks/whatsapp` (Meta HMAC, raw body) |
| **partner-confirm** | `POST /partner/confirm` (SHA-256 signed 72h token — the credential; drives `contacting → confirmed/cancelled`) |
| **vouchers** | `POST /vouchers` (auth, + Stripe checkout), `POST /vouchers/redeem` (auth), `GET /vouchers/:code/preview` (public) |

### Worker (`services/worker`, :8081)
`GET /healthz` public; **all `/tasks/*` require the `x-worker-token` shared secret**; bodies Zod-validated;
sweeps accept an optional `asOf`.

| Task | Trigger → what it does |
|---|---|
| `POST /tasks/match` | On booking create → filter/score/rank → persist candidates → `queued→matching→awaiting_approval` (or `no_availability`) + `weather_hint`. |
| `POST /tasks/orchestrate` | On admin approve → template partner WhatsApp + mint HMAC confirm tokens → partner webhooks; legacy mode auto-confirms + enqueues reveal. |
| `POST /tasks/dayof` | Scheduled sweep → `confirmed→day_of→completed` on Fri/Sat timers, reminder + day-of sequence, idempotent 24h auto-refund. |
| `POST /tasks/contingency` | Scheduled → re-check outdoor+weather-sensitive confirmed bookings vs live forecast → flag an admin review with an indoor alt (no auto-swap/contact). |
| `POST /tasks/retention` | Scheduled GDPR → anonymize PII past the retention window (UPDATE only, never delete; idempotent via `anonymized_at`). |
| `POST /tasks/flow/{trigger,advance}`, `/tasks/dispatch` | WhatsApp flow-engine start/advance; dispatch sends due `whatsapp_messages`. |

## 8. User stories

**Couple (customer)**
- As a visitor, I land on the marketing page in my language (NL/EN) and understand the mystery-date concept.
- As a new user, I sign in (Firebase: Google or email/password) and complete a **mandatory taste quiz**
  (2 hero scales + 3 this-or-that + categories + occasion + restrictions) so matches fit me.
- As a couple, I book a **single** (activity *or* restaurant), **multi** (both) or **themed** evening for a
  Fri/Sat ≥5 days out, choosing group size (2–6), budget tier (1–5) and giving my phone (mandatory) for the
  day-of WhatsApp experience.
- As a couple, I **never see the venue** until `day_of`; I watch my booking's live status and, on the day,
  receive the reveal + a light engagement sequence (facts/mini-games).
- As a couple, I rate the activity, the restaurant (if present) and the overall Novel Experience 1–5 by WhatsApp
  buttons afterwards; my overall score reflects how good the engagement was.
- As a gifter, I buy a **voucher** (budget tier + message), pay via Stripe, and the recipient redeems the code
  into their own quiz/booking flow.

**Admin (operator)**
- As an admin, I review each `awaiting_approval` booking with its top-ranked match and **approve** (→ contact
  partners) or **reject/rematch**.
- As an admin, I manage partners/venues, audiences and campaigns, and I trigger the (admin-only) outbound flows.
- As an admin, I complete prod-only actions (Firebase deploy, prod DB push, GitHub merges) that the AI is barred from.

**Partner (venue)**
- As a partner, I receive a **template** WhatsApp/email with a signed confirm link and accept or decline a booking;
  my decision transitions the booking (`contacting → confirmed`/`cancelled`) with no free-form messaging.

## 9. Paperclip — the autonomous agent company

**What it is.** Paperclip is a self-hosted **multi-agent "company" that builds Novel Experience itself**.
It runs the local `claude` CLI against the **Claude Max subscription** (`ANTHROPIC_MODE=claude_cli`,
`CLAUDE_CODE_OAUTH_TOKEN` in `.env`; `ANTHROPIC_API_KEY` deliberately unset) — so its cost is **subscription
quota, not per-token dollars**. A **CEO** agent plans and gates; **role-specialized builder** agents
implement tickets; a deterministic **Verifier** (`pnpm verify`) is the only hard gate. Config lives in
`paperclip/{company.md,routines.json,ceo-prompt.md}` (opus for CEO/architect/security, sonnet for most
builders, haiku for triage).

**The loop** (`supervise.mjs` → `orchestrator.mjs`, 60-second cycles):
1. **Discover** (every 5th cycle, `ceo-inspect.mjs`): headless-Chrome render-probe of the web app, API
   `/healthz`, prod build, a design fingerprint vs the "Mystery" target, and the API `/internal/errors`
   buffer → files fix/design tickets.
2. **Plan** (every 20th cycle, `ceo-plan.mjs`): reads the PRD + board, asks the CEO for new, non-duplicate,
   WAT-filtered tickets.
3. **Unblock**: CEO dispositions each BLOCKED ticket → `retry` (reset to todo, capped at 2) or `needs-human`
   (escalate). Watchdog "Review productivity…" noise tickets are auto-cancelled.
4. **Build** (`autonomy.mjs` → `builder.mjs`, **serial**, priority-ordered): each builder acquires a global
   `.build.lock` (only one edits the shared tree), runs `claude` with a WAT + Definition-of-Done prompt, runs
   `pnpm verify`, and on green **commits the ticket slice locally** (`feat(NOVA-x): …`, excluding `paperclip/`)
   and moves it to `in_review`. It raises a loud review flag for money/security-sensitive paths.
5. **Verify**: after building, `pnpm verify` on the combined tree; if RED, files one deduped "VERIFY
   regression" ticket to repair next cycle.

**Roles:** `frontend, backend, worker, data, qa, devops, security` (+ CEO, architect, Verifier).
**Board UI** at **http://localhost:3100** (`start-server.mjs`; uses its own embedded Postgres on :54329, not
the app DB). `set-token.mjs <token>` wires the Max token.

**Safety mechanisms (why it's safe to leave running):**
- **Spend-limit circuit breaker** — any spend/rate-limit error writes `PAUSED` and stops the loop.
- **`PAUSED` sentinel** (`paperclip/PAUSED`) — supervisor + orchestrator idle while it exists (no spend).
  **It is present now (agents paused).** Delete it to resume.
- **Local commits only, never pushed** — hard rail: builders edit files only; no `git push`/merge, no email,
  no DB deletes; `paperclip/` runtime is kept out of commits.
- Serialization lock; watchdog auto-cancel; retry-cap-then-escalate.

**Start:** `node paperclip/start-server.mjs` (board), then launch the supervisor detached (see `supervise.mjs`
header); one-time `bootstrap-build.mjs` hires the roster + seeds the backlog, `set-token.mjs` wires the LLM.
**Pause/Resume:** create / delete `paperclip/PAUSED`.

**When to use it:** continuous, additive, well-scoped product work — spec-gap tickets, test coverage,
UI/design polish, matching tuning — where `pnpm verify` + serial edits keep the tree safe and a human still
gates every push/merge/secret. **When NOT (needs-human):** git push/merge/PRs, external secrets/API keys,
infra provisioning, DB deletes or prod data pushes, autonomous marketing/free-form messaging, and changes to
the locked 10-state booking machine (plan + sign-off first).

## 10. Security & hard rails

These are enforced (eslint, code, a global PreToolUse hook) and must never be bypassed:

- **Frontend never imports `pg`** — eslint-blocked. All DB access is server-side.
- **Every SQL query is parameterized and user/tenant-scoped** (`WHERE user_id = $n`); no string
  interpolation of user input into SQL.
- **Money is append-only.** `billing_ledger` is INSERT-only; refunds/reversals are new rows, never
  UPDATE/DELETE. Stripe idempotency via `UNIQUE(provider_ref)` + `ON CONFLICT DO NOTHING`.
- **Outbound messaging is template-only, allowlist-gated** (`assertOutboundAllowed`). No free-form or
  AI-authored sends; no autonomous marketing. **Email is admin-only** — the AI may never send email.
- **Human-gated operations (the AI can never do these):** GitHub pushes (per-push human OK), prod
  merges (pressed in the GitHub UI), prod deploys / Firebase Hosting deploy, and **any prod DB
  overwrite**.
- **`pnpm db:push` (local → prod) is engineered to be impossible from automation.** It refuses if any
  AI/CI env marker is present (`CLAUDECODE`, `AI_AGENT`, `ANTHROPIC_*`, `CI`, …), refuses without an
  interactive human TTY, requires `ALLOW_PROD_PUSH=yes-overwrite-production` + a typed phrase + a
  one-time code, and snapshots prod to `scripts/db/backups/` before applying. Do **not** weaken
  `assertHumanOnly()` in `scripts/db/prod-sql.mjs`. Deleting DB rows always needs explicit human approval.
- **The 10-state booking machine is locked** — every status write goes through `assertTransition`.

## Delta 2026-07-08 — WhatsApp flow engine wired (NOVA-299 completion)
Booking reaches `confirmed` (partner accept, admin send-confirmation, or worker legacy auto-confirm) → all active `trigger='booking_confirmed'` flows start for that booking. The WhatsApp inbound webhook advances the newest active `whatsapp_flow_state` for the sender's phone via worker `/tasks/flow/advance` (button id or keyword). Admin CRUD lives at `/admin/flows` (Games tab); adhoc start per booking via `POST /admin/flows/:id/start`. The Conversations tab shows merged two-way threads (automatic outbound + inbound replies) per couple.
