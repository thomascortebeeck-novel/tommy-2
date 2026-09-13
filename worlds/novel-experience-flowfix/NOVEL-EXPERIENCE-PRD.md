# Novel Experience — Product Requirements Document (PRD)

> **Purpose.** Self-contained, decision-complete specification of the **Novel Experience** platform, written to be consumed by a Paperclip agent company. Hire one CEO agent; it reads this, scaffolds the project, decomposes the work into tickets, hires/assigns specialist builder agents, and drives the build to a working product.
>
> **Everything runs on the Claude Max subscription** — all agent reasoning goes through the local `claude` CLI (`ANTHROPIC_MODE=claude_cli`), never a paid Anthropic API key. See §17.
>
> - Document version: v1.1 (Paperclip + Claude Max edition)
> - Build target: faithful reconstruction of Novel Experience (couples surprise-date platform).
> - Last updated: 2026-06-27

---

# PART A — PRODUCT SPECIFICATION

## 1. Vision & Business Model

### 1.1 One-liner
**Novel Experience** (`novel?`) is a surprise date-booking platform for couples in Antwerp, Belgium. A couple takes a short taste quiz, books a Friday/Saturday-evening experience, and Novel reveals a human-approved, weather-aware activity and/or restaurant — kept a mystery until the day of.

### 1.2 Core promise
- Personalized: matches ranked from the couple's taste profile (5 preference axes + category weights).
- Surprise: the venue stays hidden until a day-of WhatsApp reveal.
- Human-approved: a human admin approves the top AI-ranked match before anything is booked.
- Weather-aware: outdoor/weather-sensitive options excluded when the forecast is poor.
- Guaranteed: if nothing is confirmed 24h before the date, the service fee is auto-refunded.

### 1.3 Business model
| Aspect | Detail |
|---|---|
| Revenue | Service fee charged at booking time. |
| Venue payment | Paid on-site, directly to the venue. |
| Pricing | Single €3.99 · Multi €4.99 · Themed €5.90. |
| Refund guarantee | Nothing confirmed 24h before → full fee auto-refund. |
| North-star metric | Share of experiences rated > 4 / 5 overall. |

### 1.4 Scope boundaries (v1)
- Geography: Antwerp + immediate surroundings only.
- Timing: Friday & Saturday evenings only (start 19:00 / 20:00 / 21:00).
- Lead time: minimum 5 days between booking and date.
- Group size: 2–6 people.
- Languages: Dutch (default) + English.

## 2. Personas & User Journeys

### 2.1 Personas
1. The Couple (primary user).
2. The Admin (operator) — reviews each booking's top match, approves/rejects.
3. The Partner (venue) — contacted via templated WhatsApp/email; never sees free-form AI text.

### 2.2 Core loop (the couple)
1. Sign up / sign in (Firebase Auth).
2. **Onboarding taste quiz** — shown to every new account right after sign-up (gated on `tasteProfileDone`) before the dashboard. Produces the 5-axis profile + category weights, but the UX leads with **2 interactive, image-driven, animated scales** (Energy: `active_calm` — Chill⟷Adventurous; Together-vibe: `lively_intimate` — Cosy⟷Lively); the other 3 axes are quick secondary this-or-that taps. Model stays 5-axis.
3. Book → first pick HOW (illustrated mode picker, 2026-07-08): **custom evening** (`single` = one Activity *or* one Restaurant; `multi` = Activity **+** Restaurant — each slot steered by an optional category: activity categories or restaurant food types, "surprise me" default) **or theme night** (`themed` = a `themed_experiences` preset pairing, server-derived slots). Then group size, budget tier, date, start-time preference, occasion, distance & travel mode, accessibility, notes. The old per-slot mystery level is gone — the category pick IS the surprise dial. **A booking is only ever Activity and/or Restaurant slots — no separate drinks/dessert/rides steps.**
4. Matching → engine ranks candidates; booking enters `awaiting_approval`.
5. Admin gate → human approves the top candidate.
6. Orchestration → partner contacted via template; day-of messages scheduled; booking `confirmed`.
7. Day-of reveal → WhatsApp message with final venue + weather-adjusted tips.
8. Review → 1–5 score + "more / less of this" direction feedback.

### 2.3 Admin journey
1. Open Approval Queue (all bookings in `awaiting_approval`).
2. Inspect top candidate, couple context, date/time.
3. Approve → triggers orchestration. (Reject/re-match is a v1.1 extension.)

## 3. Functional Requirements

### FR-AUTH — Authentication & profile
- FR-AUTH-1 Users authenticate with Firebase ID tokens (Bearer). Backend verifies via Firebase Admin SDK.
- FR-AUTH-2 First authenticated call upserts a `users` row keyed by `firebase_uid`.
- FR-AUTH-3 `GET /me` returns identity + onboarding flags (`tasteProfileDone`, `language`).
- FR-AUTH-4 Admin authorization via a server-side gate (allowlist of admin UIDs).

### FR-QUIZ — Taste profiling
- FR-QUIZ-1 Quiz captures 5 axes in `[-1, 1]`: `active_calm`, `handson_spectator`, `novelty_comfort`, `heady_sensory`, `lively_intimate`.
- FR-QUIZ-2 Quiz captures a category weight vector (e.g. `{art:0.8, adventure:0.5, ...}`).
- FR-QUIZ-3 Submitting the quiz upserts `user_taste_profile` (1:1 with user).
- FR-QUIZ-4 Optional capture of `user_restrictions` (accessibility) and `user_cuisine_blocklist`.
- FR-QUIZ-5 **Onboarding gate:** a new account is routed into the quiz right after sign-up (before the dashboard) whenever `tasteProfileDone` is false.
- FR-QUIZ-6 **Two-scale onboarding UX:** the quiz leads with 2 hero, image-driven, animated bipolar scales — Energy (`active_calm`) and Together-vibe (`lively_intimate`); the remaining 3 axes are captured as quick secondary this-or-that image taps. All 5 axes + the category vector are still persisted. Interactive, `prefers-reduced-motion`-safe, NL + EN.

### FR-BROWSE — Discovery
- FR-BROWSE-1 `GET /browse` returns activities, restaurants, themed bundles filtered by taste, budget, distance, accessibility, blocklists.
- FR-BROWSE-2 Results exclude entities in the user's 90-day experience history.
- FR-BROWSE-3 Each item carries a computed `distance_km` from the user's home.

### FR-BOOK — Booking creation
- FR-BOOK-1 `POST /bookings` validates (Zod) type, group size (2–6), budget tier (1–5), date (Fri/Sat), start-time preference, optional `chosenCategory` per slot (activity category / restaurant food type; absent = "surprise me"), distance, travel mode. `themed` additionally requires `themeId` and sends no slots (server derives them from the preset).
- FR-BOOK-2 Rejects with `422 lead_time` if the date is < 5 days out.
- FR-BOOK-3 Creates a `bookings` row (`status='queued'`) and one `booking_slots` row per slot.
- FR-BOOK-4 On creation, dispatches a `match` task to the worker (fire-and-forget locally; Cloud Tasks in prod).
- FR-BOOK-5 `GET /bookings/:id` returns status + slots + candidate count, user-scoped (`WHERE user_id = $1`).

### FR-MATCH — Matching (worker)
- FR-MATCH-1 `POST /tasks/match` filters candidates (geo, budget, accessibility, capacity, availability, weather, cuisine blocklist, prior-90-day exclusion).
- FR-MATCH-2 Scores survivors with the weighted model in §6.2 and ranks descending.
- FR-MATCH-3 Persists the top 10 to `match_candidates` (rank 1..10) and advances booking to `awaiting_approval` (or `no_availability` if none).
- FR-MATCH-4 Weather check uses Open-Meteo (no API key) for the booking date.
- FR-MATCH-5 For `multi` bookings, produces a coherent activity+restaurant pairing.

### FR-ADMIN — Approval
- FR-ADMIN-1 `GET /admin/bookings` lists all `awaiting_approval` bookings with top candidate + couple context.
- FR-ADMIN-2 `POST /admin/bookings/:id/approve` advances `awaiting_approval → approved` and dispatches an `orchestrate` task. Rejects with `409` if not in the right state.

### FR-ORCH — Orchestration (worker)
- FR-ORCH-1 `POST /tasks/orchestrate` sends templated partner outreach (WhatsApp + email backup), logging every message to `partner_messages`.
- FR-ORCH-2 Schedules day-of user WhatsApp messages in `whatsapp_messages` (`scheduled_for`).
- FR-ORCH-3 Advances `approved → contacting → confirmed`.
- FR-ORCH-4 All partner/user sends are template-only; no free-form AI text ever leaves the system.

### FR-DAYOF — Day-of & review
- FR-DAYOF-1 On the experience date the booking advances `confirmed → day_of`; scheduled reveal messages send.
- FR-DAYOF-2 After the experience, booking advances `day_of → completed`.
- FR-DAYOF-3 `reviews` captures `overall_score` (1–5) and `more_or_less` direction; appends to `user_experience_history`.

### FR-BILL — Billing
- FR-BILL-1 Service fee recorded as an append-only `billing_ledger` row at booking confirmation.
- FR-BILL-2 Stripe `provider_ref` is UNIQUE (idempotent webhooks).
- FR-BILL-3 Refunds are new ledger rows (type `refund`), never updates/deletes.
- FR-BILL-4 24h-before auto-refund rule emits a `refund` row + cancels the booking.

### FR-I18N — Localization
- FR-I18N-1 Full NL/EN coverage across every screen; NL default.
- FR-I18N-2 Language toggle persists to `localStorage` (`novel-lang`) and syncs `<html lang>`.

## 4. Domain Model (Data)

Source of truth: `services/api/src/db/schema.sql` (idempotent DDL). Postgres 15. Money in `NUMERIC(10,2)`. Timestamps `TIMESTAMPTZ`.

### 4.1 Users & taste
- `users` — `user_id BIGSERIAL PK`, `firebase_uid TEXT UNIQUE`, `first_name`, `last_name`, `email`, `phone_verified BOOL`, `home_address`, `home_lat`, `home_lng DOUBLE PRECISION`, `language TEXT DEFAULT 'nl'`, `created_at`.
- `user_taste_profile` (1:1) — `user_id PK FK`, `axis_active_calm`, `axis_handson_spectator`, `axis_novelty_comfort`, `axis_heady_sensory`, `axis_lively_intimate REAL`, `category_vector JSONB`.
- `user_restrictions` — composite PK `(user_id, restriction)`.
- `user_cuisine_blocklist` — composite PK `(user_id, food_type)`.
- `user_experience_history` (append-only) — `id PK`, `user_id FK`, `entity_type`, `entity_id`, `partner_id FK`, `category`, `done_at`, `booking_seq`.

### 4.2 Partners & inventory
- `partners` — `partner_id PK`, `company_name`, `contact_first/last`, `phone`, `whatsapp`, `email`, `website`, `description`.
- `activities` — `activity_id PK`, `partner_id FK`, `name`, `lat`, `lng`, `price_tier INT`, `duration_min`, `capacity_min/max`, `indoor_outdoor`, `weather_sensitive BOOL`, `language`, `accessibility_flags TEXT[]`, `axis_scores JSONB`, `category_vector JSONB`.
- `restaurants` — `restaurant_id PK`, `partner_id FK`, `name`, `lat`, `lng`, `price_tier`, `capacity_max`, `axis_lively_intimate REAL`, `axis_novelty_comfort REAL`, `accessibility_flags TEXT[]`.
- `activity_has_category` — PK `(activity_id, category)`, `weight REAL`.
- `restaurant_has_food_type` — PK `(restaurant_id, food_type)`.
- `themed_experiences` — `theme_id PK`, `name`, `slug UNIQUE`, `activity_id FK?`, `restaurant_id FK?`, `story_ref`, `price_tier TEXT DEFAULT 'themed'`.
- `occasions` — `occasion_id PK`, `name`.

### 4.3 Bookings
- `bookings` — `booking_id PK`, `user_id FK`, `booking_seq INT`, `type` (`single|multi|themed`), `group_size`, `budget_tier`, `date DATE`, `start_time_pref`, `start_time_exact TIMESTAMPTZ`, `occasion_id FK`, `theme_id FK?` (→ `themed_experiences`, set for theme nights — 2026-07-08), `language`, `accessibility_needs`, `notes`, `home_lat/lng`, `max_distance_km REAL`, `travel_mode` (`car|public|walk`), `status TEXT DEFAULT 'queued'`, `created_at`.
- `booking_slots` — `slot_id PK`, `booking_id FK`, `slot_type` (`activity|restaurant`), `chosen_category` (NULL = "surprise me"; the earlier `mystery_mode` column was removed 2026-07-08), `matched_entity_id`, `confirmed_time`, `slot_status DEFAULT 'pending'`.
- `match_candidates` — `id PK`, `booking_id FK`, `slot_type`, `entity_id`, `score REAL`, `rank INT`, `excluded_reason`.

### 4.4 Messaging & reviews
- `partner_messages` — `id PK`, `booking_id FK`, `slot_id FK`, `partner_id FK`, `direction` (`outbound|inbound`), `channel` (`whatsapp|email|sms`), `body`, `template_id`, `created_at`.
- `whatsapp_messages` — `id PK`, `booking_id FK`, `user_id FK`, `step_key`, `body`, `template_id`, `scheduled_for`, `sent_at`.
- `reviews` — `review_id PK`, `booking_id FK`, `slot_type`, `overall_score INT (1-5)`, `more_or_less`.

### 4.5 Billing (append-only)
- `billing_ledger` — `id PK`, `user_id FK`, `booking_id FK`, `type` (`charge|refund|reversal|adjustment`), `amount_eur NUMERIC(10,2)` (always positive; `type` carries sign), `provider_ref TEXT UNIQUE`, `created_at`. Never UPDATE/DELETE.

### 4.6 Invariants
- Every user-data query includes `WHERE user_id = $1`.
- All SQL parameterized (`$1, $2 …`); zero string concatenation.
- Billing ledger append-only; refunds are new rows.
- Partner identity hidden from the couple until the day-of reveal (except in own past-experience history).

## 5. Booking State Machine

Source of truth: `packages/shared/src/booking-status.ts`. Enforced in both API and worker before any `bookings.status` write.

### 5.1 States (10)
`queued`, `matching`, `awaiting_approval`, `approved`, `contacting`, `confirmed`, `day_of`, `completed`, `no_availability`, `cancelled`.

### 5.2 Legal transitions
```
queued            → matching | cancelled
matching          → awaiting_approval | no_availability | cancelled
awaiting_approval → approved | cancelled
approved          → contacting | cancelled
contacting        → confirmed | no_availability | cancelled
confirmed         → day_of | cancelled
day_of            → completed
completed         → (terminal)
no_availability   → (terminal)
cancelled         → (terminal)
```

### 5.3 Contract
- Export `BOOKING_STATUSES` (readonly tuple) and `canTransition(from, to): boolean`.
- Any illegal transition attempt throws / returns false and is never persisted.

## 6. Matching & Orchestration Engine

Location: `services/worker/src/matching/`.

### 6.1 Filter stage (exclude)
| Filter | Excludes when |
|---|---|
| Geo | distance > `max_distance_km` (or est. travel time > 90 min) |
| Budget | `price_tier` incompatible with `budget_tier` |
| Accessibility | a required `accessibility_flag` is missing |
| Availability | closed on `date` / slot unavailable |
| Weather | `weather_sensitive=true` AND poor Open-Meteo forecast |
| Cuisine | `food_type` in user's blocklist |
| Prior | entity in user's 90-day history |
| Capacity | `group_size` outside `[capacity_min, capacity_max]` |

### 6.2 Scoring stage (0.0–1.0)
```
score = 0.40 · taste_cosine        // cosine(user.category_vector, entity.category_vector)
      + 0.30 · axis_alignment      // mean alignment across 5 axes
      + 0.15 · feedback_score      // mean post-experience rating scaled above the 3/5 midpoint
                                   // (RATING_MATCH_BONUS; needs MIN_RATINGS_FOR_BONUS reviews; never negative)
      + 0.15 · category_strength   // activity_has_category.weight for chosen_category (else 0.1)
      + 0.05 · freshness_bonus     // 0.05 if partner is new (<30 days), else 0
```

*Amended 2026-07-08 (operator):* **distance is a HARD GATE, not a score
component** — anything beyond `max_distance_km` is excluded at the filter
stage; within the radius, closeness earns no points (`distanceFactor: 0`).
Its released 15% moved to **couple feedback**: the three 1–5 WhatsApp asks
(activity / restaurant / overall, enqueued by the day-of sweep after the
evening ends) aggregate per venue and drive the `feedback_score` term.

### 6.3 Modules
`filters.ts`, `weather.ts` (Open-Meteo), `score.ts` (cosine + axis), `rank.ts` (sort + top-10), `pairing.ts` (multi-slot combos), `exclusion.ts` (history/blocklist), `geo.ts` (Haversine + travel estimate). Test fixtures in `__fixtures__/antwerp.ts`.

### 6.4 Orchestration
Load approved booking + top candidate → send templated partner outreach (WhatsApp + email backup) → log to `partner_messages` → schedule day-of `whatsapp_messages` → advance to `confirmed`. Cloud Scheduler (or event) fires `confirmed → day_of` on the date.

## 7. API Contract

API: Express on :8080. Worker: Express on :8081. Auth: Firebase Bearer (user routes); admin gate (admin routes); `X-Worker-Token` + OIDC (worker routes).

### 7.1 API service (:8080)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/healthz` | none | `{ ok:true, service:"api" }` |
| GET | `/me` | Bearer | identity + onboarding flags; upserts user |
| POST | `/quiz` | Bearer | upsert taste profile → `201` |
| GET | `/browse` | Bearer | filtered activities/restaurants/themed |
| POST | `/bookings` | Bearer | create booking → `201` (`422 lead_time` if < 5 days) |
| GET | `/bookings/:id` | Bearer | status + slots + candidate count (user-scoped) |
| GET | `/admin/bookings` | Bearer+admin | list `awaiting_approval` |
| POST | `/admin/bookings/:id/approve` | Bearer+admin | approve (`409` if wrong state) |

### 7.2 Worker service (:8081)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/healthz` | none | `{ ok:true, service:"worker" }` |
| POST | `/tasks/match` | `X-Worker-Token` | filter→score→rank→`awaiting_approval` |
| POST | `/tasks/orchestrate` | `X-Worker-Token` | partner outreach + day-of schedule → `confirmed` |

### 7.3 Conventions
- Request/response bodies validated by Zod schemas exported from `packages/shared`.
- 5xx responses generic; full errors logged server-side only.
- All mutations that change `status` go through `canTransition`.

## 8. Frontend Specification

`apps/web` — React 18.3 + Vite 5.4 + React Router 6.26 + React Query 5.59 + i18next 23.15 + Tailwind 3.4 + shadcn. Firebase SDK for auth.

### 8.1 Pages
| Route | Page | Notes |
|---|---|---|
| `/` | Landing | brand hero, value props, CTA; bilingual |
| `/signin` | Sign In | Firebase Auth |
| `/home` | Dashboard | upcoming + past experiences |
| `/quiz` | Taste Quiz | 5-axis + category capture |
| `/browse` | Browse | taxon discovery sections mirroring the booking vocabularies — activities, theme nights, cuisines (one `DiscoveryCard` per taxon, mystery styling); same three lanes on `/` and `/home` |
| `/browse/category/:slug`, `/browse/food_type/:slug`, `/browse/theme/:slug` | Taxon pages | public marketing pages per bookable pick (counts + price bands; preset pages show vibe art); CTA parks `novel.pendingIntent = { kind, value }` |
| `/book` | Booking form | mode picker (custom vs theme night), slots with per-slot category ("surprise me" default), date, occasion, constraints; the "Your evening" phone card mirrors the picks live (chosen category / theme name un-blurs its stop) |
| `/bookings/:id` | Booking status | live status, "being planned" state, reveal |
| `/admin` | Approval Queue | admin-gated |

### 8.2 Components (`apps/web/src/components`)
`ui/Button` (primary/secondary/ghost), `ui/DiscoveryCard` (the ONE discovery card — same size/layout for activity categories, restaurant food types and theme presets; vibe art or slot-kind glyph, aggregate counts + price band, "Pick this one" CTA that parks the booking intent), `ui/icons` (shared TicketIcon/ForkIcon/SparkIcon slot-kind glyphs), `ui/Logo` (wordmark + mark), `ui/Sparkle`, `ui/Tag`, `ui/LanguageToggle`, `Keyword` (marker-script highlight). (`ExperienceCard`/`WobblyCircle`/`ThemeCard`/`PresetCard`/`TaxonCard` were removed 2026-07-07/08.)

### 8.3 State & data
- React Query for all server state; `AuthContext` for the Firebase session.
- Booking status page subscribes to Firestore realtime (`bookings/{id}`, v1.1); the venue stays hidden until `day_of` (mystery rule).

## 9. Brand & Design System

Single swap point: `packages/config/src/brand-tokens.css`.

### 9.1 Colors
```
--novel-amber:        #FFA700
--novel-amber-deep:   #E08F00
--novel-periwinkle:   #8F93E8
--novel-ink:          #231F20
--novel-ink-soft:     #4A4541
--novel-cream:        #F1EBE6
--novel-cream-deep:   #E4DCD2
--novel-tan:          #E7C9A0
--novel-white:        #FFFFFF
--novel-gradient-01:  linear-gradient(158deg,#FFC15A 0%,#FFA700 42%,#9499EA 100%)
--novel-gradient-02:  linear-gradient(158deg,#8F93E8 0%,#C9A2C0 52%,#FFA700 100%)
```

### 9.2 Typography
- `--novel-font-sans`: Fredoka (structure/body).
- `--novel-font-marker`: Permanent Marker (one emotional keyword per headline).
- `--novel-font-hand`: Caveat (accents).

### 9.3 Shape & depth
- `--novel-radius: 20px`, `--novel-radius-lg: 32px`.
- `--novel-shadow: 0 18px 40px -24px rgba(35,31,32,.45)`; `--novel-shadow-lift: 0 26px 60px -28px rgba(35,31,32,.55)`.

### 9.4 Identity
- Wordmark `novel?` (lowercase; the `?` is integral). Hand-drawn `?` mark in a wobbly circle.
- Tone: warm, playful, hand-made, mysterious. Sparkle ✦ motif.
- Mystery rule: never reveal the venue before the day-of message.

## 10. Internationalization
- i18next with browser language detection; NL default, EN secondary.
- Detection order must NOT let querystring override an explicit user choice; persist to `localStorage` key `novel-lang`.
- Sync `<html lang>` on language change.
- Every user-facing string lives in NL + EN bundles.

## 11. Security & Compliance
- Frontend isolation: ESLint `no-restricted-imports` forbids `pg` in `apps/web`.
- Parameterized queries only; mandatory `WHERE user_id = $1` on user data.
- Billing: append-only ledger; transactional debits (`withTransaction` + `FOR UPDATE`); Stripe `provider_ref` UNIQUE.
- Messaging: template-only to partners and users; no free-form AI sends. Email sending is admin-only; the build must not send email autonomously.
- Secrets: Secret Manager, scoped per service, `_DEV`/`_PROD` variants; WhatsApp token only available to the worker's orchestrate path.
- Auth: Firebase Admin SDK (ADC / emulator); worker defended by `X-Worker-Token` + Cloud Run OIDC.
- Storage: Cloud Storage paths prefixed by `userId/`.
- Secret scanning: Husky pre-commit + CI gitleaks.
- Human gates (non-negotiable): GitHub pushes, prod merges, DB row deletes require explicit human approval. Agents may open PRs but never merge to main/prod or send email.

## 12. Non-Functional Requirements
- Type safety: strict TypeScript across all packages.
- Validation: Zod at every boundary.
- Testing: Vitest unit tests for matching, state machine, auth, db pool; integration tests for the full booking flow.
- Quality gates: `pnpm lint`, `pnpm typecheck`, `pnpm test` all green before any phase is "done".
- Performance: `/browse` and `/bookings/:id` p95 < 500 ms.
- Observability: structured server-side logs; generic client errors.

---

# PART B — BUILD SPECIFICATION

## 13. Architecture & Tech Stack

### 13.1 Monorepo (pnpm 9.12 + Turborepo 2.1, Node ≥20)
```
apps/web              React 18.3 + Vite 5.4            (:5173)
services/api          Express 4.21 + pg 8.13           (:8080)
services/worker       Express 4.21 + pg 8.13           (:8081)
packages/shared       Zod types + booking state machine
packages/config       brand tokens + Tailwind preset
docs/                 architecture, api-reference, business-context, security, style-guide
docker-compose.yml    Postgres 15 (local)
turbo.json            task graph
```

### 13.2 Stack (pinned)
- Frontend: React 18.3.1, Vite 5.4, Tailwind 3.4, React Router 6.26, React Query 5.59, i18next 23.15, Firebase SDK 11.1, TS 5.5.
- Backend: Express 4.21, Firebase Admin 13.0, pg 8.13, dotenv 16.4, cors 2.8, TS 5.5.
- Shared: Zod 3.23.
- Tooling: pnpm 9.12, Turbo 2.1, ESLint 8.57, Vitest 2.1, Husky 9.1, tsx 4.19.
- Data: Postgres 15.
- Cloud (GCP): Cloud Run, Cloud SQL, Firebase Hosting, Cloud Tasks, Firestore (future), Secret Manager, Cloud Storage. IaC: Terraform. CI/CD: GitHub Actions + WIF.

### 13.3 Data flow
`web → API (Firebase Bearer) → Postgres`; API dispatches `match`/`orchestrate` to worker (local fire-and-forget; Cloud Tasks+OIDC in prod); worker reads/writes Postgres and (post-approval) calls WhatsApp/email + Open-Meteo.

## 14. Environments, Config & Deployment
See `.env.example`. Deferred cloud secrets: STRIPE_*, WHATSAPP_*, MAPS_API_KEY in Secret Manager.

### 14.3 Quick start
```
pnpm install
pnpm db:up && pnpm db:seed
pnpm dev
pnpm test && pnpm lint && pnpm typecheck
```

### 14.4 Deploy
Branches: `develop → dev`, `main → prod` (prod merge human-only). Path-based change detection. Web → Firebase Hosting; API/worker → Cloud Run. WIF for keyless auth.

## 15. Locked Decisions (Contracts)
1. Stack pinned to §13.2 versions. No framework substitutions.
2. State machine = the 10 states + transitions in §5; enforced in API and worker.
3. Billing ledger append-only; refunds are new rows; `provider_ref` UNIQUE.
4. All user-data queries parameterized and `WHERE user_id` scoped.
5. Frontend never imports `pg` (ESLint-enforced).
6. Messaging template-only; AI never sends free-form partner/user messages; AI never sends email.
7. Human gates: no autonomous GitHub push, no prod merge, no DB row deletes. Agents open PRs; humans merge.
8. Pricing: Single €3.99 / Multi €4.99 / Themed €5.90; venue paid on-site; 24h auto-refund guarantee.
9. Scope: Antwerp, Fri/Sat evenings, 5-day lead time, group 2–6, NL/EN.
10. Brand tokens live only in `packages/config/src/brand-tokens.css`.

---

# PART C — AUTONOMOUS BUILD WITH PAPERCLIP (CLAUDE MAX)

See `paperclip/company.md` for the operating runbook, org chart, and onboarding steps. Key rule (§17): everything runs on Claude Max via `ANTHROPIC_MODE=claude_cli`; no `ANTHROPIC_API_KEY`. Board gates (§24): hiring agents, GitHub pushes, prod merges, raising token budgets, and adding an API key all require operator approval. Hard rails: no email, no DB deletes, no autonomous prod merge.

## 21. Task DAG (Epics → Tickets)
- E0 Foundation: T0.1 scaffold; T0.2 ESLint pg ban; T0.3 schema.sql; T0.4 pg pool + withTransaction; T0.5 seed + Antwerp fixtures; T0.6 Zod schemas; T0.7 state machine + canTransition + tests.
- E1 API: T1.1 auth + admin gate; T1.2 /healthz,/me; T1.3 /quiz; T1.4 /browse; T1.5 POST /bookings; T1.6 GET /bookings/:id; T1.7 /admin/bookings + approve.
- E2 Worker: T2.1 geo; T2.2 filters+exclusion; T2.3 weather; T2.4 score; T2.5 rank+persist; T2.6 pairing; T2.7 /tasks/match; T2.8 /tasks/orchestrate.
- E3 Frontend: T3.1 brand tokens; T3.2 UI kit; T3.3 shell+routing+auth+query; T3.4 landing+signin; T3.5 quiz; T3.6 browse; T3.7 booking form; T3.8 booking status; T3.9 admin queue; T3.10 i18n.
- E4 Quality: T4.1 unit tests; T4.2 integration test; T4.3 security audit; T4.4 docker+CI+terraform; T4.5 open PR (human merge).

## 23. Phase Gates
- G0 Foundation: `pnpm install`, `pnpm typecheck`, `pnpm db:up && pnpm db:seed`, `pnpm --filter shared test`.
- G1 API: `pnpm --filter api test` + curl smoke (healthz, 422 lead_time, 404 cross-user, 409 wrong state).
- G2 Engine: `pnpm --filter worker test` (filters/score/rank/pairing; ≤10 candidates; weather exclusion; weights == §6.2).
- G3 Frontend: `pnpm --filter web build`; routes render; NL↔EN toggle persists; no pg import.
- G4 Ship: `pnpm lint && pnpm typecheck && pnpm test`; integration green; SECURITY-REVIEW.md; CI valid; open PR and stop.

## 26. Definition of Done
1. Paperclip company exists (CEO + builders) on Claude Max ($0 metered).
2. Gates G0–G4 pass with evidence.
3. Full couple loop works: signin→quiz→browse→book→awaiting_approval→admin approve→orchestrate→confirmed→day_of→completed→review.
4. Billing append-only with unique `provider_ref`; refund is a new row.
5. NL/EN cover every screen.
6. `pnpm lint && pnpm typecheck && pnpm test` green; security invariants verified.
7. PR open against `main`, CI green — awaiting human merge.

## Addendum 2026-07-08 (operator-approved)
- **§6.2 matching:** a slot's `chosen_category` is a **hard filter** — activities must carry the category (`activity_has_category`), restaurants must serve the food type; NULL ("surprise me") keeps the full pool. The category weight ranks within the filtered pool only. Restaurants now align on all five taste axes (was two); partner experience forms score both types on the same five quiz axes (same pole labels as onboarding).
- **Notifications:** admin approve → customer WhatsApp "being planned" (`booking_approved`); booking confirmed → customer WhatsApp + email immediately (evening-scheduling and body-NULL dispatch bugs fixed), then admin-authored `booking_confirmed` games start (opt-in via reply buttons).
- **Ops console:** queue shows booking composition (theme name / per-slot picks) and readable dates; Conversations tab shows merged two-way threads; new Games tab (flow CRUD, versioned edits, adhoc start per booking).
