# Story / Communication Engine — Design Proposal

**Status:** Proposal (research + design only; no code changed)
**Author:** Research pass, 2026-07-01
**Scope:** Let admins author reusable communication content (facts, games, instructions, prompts) and attach rich, multi-parameter targeting rules so the *right* content lands in the *right* booking at each day-of sequence step — without weakening the messaging governance rails.

---

## 1. Summary & goals

Today the day-of WhatsApp conversation is a **fixed 4-step sequence** hard-coded in `packages/shared/src/messaging-policy.ts` (`AUTOMATED_MESSAGE_ALLOWLIST`, `sequenceStep` 1–4) and rendered from **hard-coded templates** in `services/worker/src/templates.ts`:

| Step | Trigger | Template | Component |
|------|---------|----------|-----------|
| 1 | `day_of_reveal` | `user_dayof_whatsapp` | `cta_url` (map) |
| 2 | `dayof_post_activity` | `user_dayof_post_activity` | `cta_url` (map) + *local fun/historical fact* |
| 3 | `dayof_dinner_game_offer` | `user_dayof_game_offer` | `reply_buttons` (Yes/No) |
| 4 | `dayof_dinner_game` | `user_dayof_game` | `interactive` (reply-gated) |

The copy for steps 2–4 is currently **static per language**. The operator wants that copy to become **admin-authorable, reusable content items** whose selection is **data-driven**:

- **(a) Entity-scoped facts** — a fact tied to a specific activity or restaurant the user is going to (e.g. "This bouldering hall was a WWII bunker").
- **(b) Occasion/theme-scoped games** — a game that only fits `romance`, `colleagues`, `extreme_sport`, etc.
- **(c) Location/weather-scoped fun facts** — a fact that only makes sense in the rain, or within 500 m of a landmark.
- **(d) …and more:** slot_type, taste axes, group_size, language, time-of-day.

**Goal:** an admin creates a **content item** once (type + channel + NL/EN payload) and attaches a **set of targeting predicates**. At day-of scheduling time the worker resolves, per booking and per sequence step, the **single best-matching, pre-approved** content item and sends it — via the existing template-only / interactive-component machinery. **Admins author; the system only *selects and sends* on the allowlisted day-of triggers. No AI authors customer copy. Ever.** (`docs/messaging-governance.md`, root `CLAUDE.md`.)

**Non-goals:** new send triggers (the allowlist is a §15 locked contract — unchanged), marketing/nurture flows, free-form AI text, autonomous sends.

---

## 2. Conditional-targeting model

### 2.1 The shape of the problem

Content selection = **"given a booking context, of the content items eligible for this sequence step, pick the best-matching pre-approved one."** The context available at day-of time (all already loaded in the worker — see `services/worker/src/app.ts` `handleDayOf`/orchestrate paths):

- `booking`: `type` (single/multi/themed), `group_size`, `occasion`, `theme_tags[]`, `date`, `start_time_pref`, `language`, `home_lat/lng`, `max_distance_km`.
- `booking_slots`: `slot_type` (activity/restaurant), `matched_entity_id`, `chosen_category`.
- The **matched entity**: `activities`/`restaurants` row → `lat/lng`, `indoor_outdoor`, `weather_sensitive`, `price_tier`, `theme_tags[]`, `activity_has_category`, `restaurant_has_food_type`.
- `user_taste_profile`: the 5 axes + `preferred_occasion` + `preferred_theme_tags`.
- **Weather**: `ForecastResult` from `services/worker/src/matching/weather.ts` (`getForecastCached` / `getForecastSafe`, Open-Meteo, `poor`/`rainProbabilityMax`/`windspeedMax`).

### 2.2 Recommended approach: **predicate rows (EAV-lite) + additive scoring**, not JSONB blobs

I evaluated three designs:

| Option | How rules are stored | Verdict |
|--------|----------------------|---------|
| **A. JSONB rule blob** per item (`{all:[…], any:[…]}`) | one `targeting JSONB` column | Flexible but **opaque to SQL** — can't pre-filter candidates in Postgres, can't index, hard to validate/preview, drifts from the repo's typed-column convention. Rejected as primary. |
| **B. Boolean columns on the item** (`occasion TEXT`, `weather TEXT`, …) | fixed columns | Simple but **not extensible** — every new parameter is a migration + code change, and can't express OR / multi-value cleanly. Rejected. |
| **C. Predicate rows (chosen)** — one row per `(param, operator, value)` in a child table, grouped into AND-groups, scored | relational rows | **Extensible** (new param = new enum value, no schema change), **SQL-filterable** (cheap pre-filter of impossible items), **previewable/validatable** with Zod, matches repo conventions (BIGSERIAL/TIMESTAMPTZ/IF NOT EXISTS, additive). Chosen. |

**Design C** mirrors how the codebase already models tag/category relations (`activity_has_category`, `restaurant_has_food_type`) and how matching already scores additively (`match-score.ts`: theme/occasion/rating bonuses summed). It stays inside the house style.

> **Scoring, not hard-filtering, is the default.** Like `match-score.ts`, most predicates contribute a **bonus** to a content item's score for a booking; a small set of predicates are **hard gates** (must-match or the item is ineligible — e.g. an entity-scoped fact for a *different* venue must never show). Highest score wins; ties broken by admin `priority` then most-recently-updated. This gives graceful fallback: if nothing scores, fall back to a **default item** for that step, and if there's no default, **fall back to today's static template** (zero-regression).

### 2.3 Proposed Postgres tables (DDL sketch — follows repo conventions)

Additive, idempotent, no deletes. Append to `services/api/src/db/schema.sql` in a new `-- ============ NOVA-XXXX: story/communication engine ============` block.

```sql
-- A reusable, admin-authored unit of day-of communication.
-- Copy is bilingual (NL+EN). Payload carries interactive-component config
-- (NOVA-3872 shapes) as validated JSONB. NEVER free-form/AI — admin-authored only.
CREATE TABLE IF NOT EXISTS content_item (
  content_id     BIGSERIAL PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('fact','game','instruction','prompt')),
  -- Which day-of sequence step this item can serve. Mirrors messaging-policy
  -- OUTBOUND_TRIGGERS; a CHECK keeps it on the allowlist (governance).
  sequence_trigger TEXT NOT NULL CHECK (sequence_trigger IN
    ('day_of_reveal','dayof_post_activity','dayof_dinner_game_offer','dayof_dinner_game')),
  channel        TEXT NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp')),
  -- Interactive shape reuses WHATSAPP_INTERACTIVE_KINDS (messaging-policy.ts).
  wa_component   TEXT CHECK (wa_component IN ('text','cta_url','reply_buttons','location')),
  body_nl        TEXT NOT NULL,
  body_en        TEXT NOT NULL,
  -- Component params: buttons[], cta url template, media, game config. Validated
  -- by Zod (packages/shared) before insert; shape governed, never rendered raw.
  payload        JSONB NOT NULL DEFAULT '{}'::jsonb,
  priority       INT NOT NULL DEFAULT 0,          -- tie-breaker; higher wins
  is_default     BOOLEAN NOT NULL DEFAULT FALSE,  -- fallback when no rule matches
  status         TEXT NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','approved','archived')),
  approved_by    BIGINT REFERENCES users(user_id),
  approved_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_content_trigger
  ON content_item(sequence_trigger, status) WHERE status = 'approved';

-- A named AND-group of predicates. An item can have several rule-sets; the item
-- matches a booking if ANY rule-set matches (OR across sets, AND within a set).
CREATE TABLE IF NOT EXISTS content_rule_set (
  rule_set_id  BIGSERIAL PRIMARY KEY,
  content_id   BIGINT NOT NULL REFERENCES content_item(content_id),
  label        TEXT,                              -- admin note, e.g. "rainy romance"
  weight       INT NOT NULL DEFAULT 10,           -- score added when this set matches
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ruleset_content ON content_rule_set(content_id);

-- One predicate: (param, operator, value). Grouped (AND) by rule_set_id.
-- `is_gate` predicates MUST match or the whole item is ineligible for the booking.
CREATE TABLE IF NOT EXISTS content_predicate (
  predicate_id BIGSERIAL PRIMARY KEY,
  rule_set_id  BIGINT NOT NULL REFERENCES content_rule_set(rule_set_id),
  param        TEXT NOT NULL CHECK (param IN (
                 'activity_id','restaurant_id','category','theme_tag','occasion',
                 'slot_type','city','geo_radius','weather','temp_band','indoor_outdoor',
                 'time_of_day','taste_axis','group_size','language')),
  operator     TEXT NOT NULL CHECK (operator IN
                 ('eq','in','contains','within_km','gte','lte','between','is_true')),
  value        JSONB NOT NULL,   -- e.g. 42 | ["romance","date"] | {"lat":..,"lng":..,"km":0.5}
  is_gate      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_predicate_ruleset ON content_predicate(rule_set_id);

-- Audit trail of what was actually chosen & sent per booking/step (append-only,
-- like billing_ledger / partner_messages). Idempotency key prevents double-send.
CREATE TABLE IF NOT EXISTS content_delivery (
  id             BIGSERIAL PRIMARY KEY,
  booking_id     BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_id        BIGINT REFERENCES booking_slots(slot_id),
  sequence_trigger TEXT NOT NULL,
  content_id     BIGINT REFERENCES content_item(content_id),  -- null = fell back to static
  matched_score  REAL,
  language       TEXT NOT NULL,
  provider_ref   TEXT UNIQUE,   -- e.g. "content:{booking}:{trigger}" → send-once
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_delivery_booking ON content_delivery(booking_id);
```

**Parameter → context source (evaluation table):**

| `param` | Operator(s) | Resolved from |
|---------|-------------|---------------|
| `activity_id` / `restaurant_id` | `eq` (**gate**) | `booking_slots.matched_entity_id` for the slot |
| `category` | `in`/`contains` | `activity_has_category` / `chosen_category` |
| `theme_tag` | `contains` | entity `theme_tags[]` (⚠️ 2026-07-08: `bookings.theme_tags` was DROPPED — feed `ctx.themeTags` from the matched venues' tags, or the `themed_experiences` preset's tags for theme nights) |
| `occasion` | `eq`/`in` | `bookings.occasion` (fallback `user_taste_profile.preferred_occasion`) |
| `slot_type` | `eq` (**gate**) | `booking_slots.slot_type` |
| `city` | `eq` | reverse-geo/`home_address` or entity metadata (see §5) |
| `geo_radius` | `within_km` | haversine (`matching/geo.ts` `haversineKm`) from `{lat,lng}` in value to entity lat/lng |
| `weather` | `eq` (`rain`/`clear`) | `ForecastResult.poor` / `rainProbabilityMax` (`weather.ts`) |
| `temp_band` | `between` | Open-Meteo temp (add `temperature_2m_max` to the daily query — see §5) |
| `indoor_outdoor` | `eq` | entity `indoor_outdoor` |
| `time_of_day` | `between` | `bookings.start_time_pref` / sequence step timing |
| `taste_axis` | `gte`/`lte` | `user_taste_profile.axis_*` |
| `group_size` | `eq`/`gte`/`lte`/`between` | `bookings.group_size` |
| `language` | `eq` | `bookings.language` (also selects `body_nl` vs `body_en`) |

### 2.4 Evaluation algorithm (at day-of scheduling time)

Pure, unit-testable module `services/worker/src/story/select-content.ts` (sibling style to `matching/match-score.ts`):

```
selectContentItem(trigger, ctx):
  candidates = SELECT content_item WHERE sequence_trigger = trigger
                 AND status = 'approved'
  scored = []
  for item in candidates:
     itemScore = null
     for set in item.rule_sets:
        gatesOk = every gate predicate in set matches ctx   // hard filter
        if not gatesOk: continue
        nonGateOk = every non-gate predicate in set matches ctx
        if nonGateOk: itemScore = max(itemScore, set.weight)
     // an item with NO rule_sets and is_default=true is a wildcard fallback
     if itemScore != null: scored.push({item, score: itemScore + item.priority})
  if scored not empty: return argmax(score, tiebreak: priority, updated_at desc)
  // fallback ladder:
  default = candidates.find(is_default)          // admin-set default for the step
  if default: return default
  return null                                    // → worker renders TODAY's static template
```

- **Gates** guarantee correctness (venue-specific fact never leaks to the wrong venue; game for the wrong `slot_type` is impossible).
- **Weighted sets** give richness: "rainy romance" set (weight 20) outranks "any romance" set (weight 10) when it rains.
- **Deterministic + null-safe fallback** means the feature can ship dark and degrade to today's behavior with zero customer-visible regression.

Evaluation runs against data **already loaded** in `handleDayOf` (booking, slots, taste, forecast) — no extra per-booking DB round-trips beyond one `content_item`/rules fetch, cacheable per trigger.

---

## 3. Plugging into the existing day-of sequence (governance-safe)

The **allowlist and triggers are unchanged** — this feature does **not** add a send. It only changes *which pre-approved body* fills an existing, allowlisted step.

Flow at each day-of step in `services/worker/src/app.ts`:

1. Worker reaches an allowlisted trigger (`day_of_reveal` / `dayof_post_activity` / `dayof_dinner_game_offer` / `dayof_dinner_game`) — exactly as today.
2. It calls `assertOutboundAllowed({ trigger, channel: 'whatsapp' })` (`packages/shared/src/messaging-policy.ts`) — **unchanged gate**. The send is only permitted because the trigger is on the allowlist.
3. **New:** `selectContentItem(trigger, ctx)` returns an **approved** `content_item` (or null).
4. Render its `body_nl`/`body_en` + `payload` into the WhatsApp interactive component (NOVA-3872 machinery). If null → render **today's static template** from `templates.ts`.
5. Write the outbound row **and** an append-only `content_delivery` row (`provider_ref` = `content:{booking_id}:{trigger}` → idempotent send-once, same pattern as `refundProviderRef`).

**Governance invariants preserved (state them in the PR):**

- **Admin authors, system selects+sends.** No model writes customer copy. `content_item.status='approved'` is required to be eligible — an admin explicitly approves (`approved_by`/`approved_at`). Drafts never ship.
- **Template-only stays true.** A `content_item` *is* a template — a fixed, admin-written string with parameter slots, not free-form runtime text. `assertOutboundAllowed`'s `freeform:false` invariant holds. (Recommend extending `AssertOutboundInput` to accept a `contentId` and assert it is `approved`, so the same red-build guard covers content selection.)
- **No new triggers.** `sequence_trigger` has a CHECK constrained to the four existing day-of triggers; adding a fifth is still a §15 governance change.
- **Interactive components via NOVA-3872.** `wa_component` reuses `WHATSAPP_INTERACTIVE_KINDS`; games/offers ride the reply-button + reply-gated plumbing that ticket delivers. Until NOVA-3872 lands, `kind='game'` items are authored/previewable but only *sent* once the interactive channel is live (feature-flag the game steps).
- **No marketing.** Everything here is `transactional` day-of; the marketing/opt-in path (`audience_broadcast`) is untouched.

---

## 4. Admin panel UX

Reuse the existing single-page tabbed admin (`apps/web/src/pages/AdminPage.tsx`, tabs `bookings | users | partners | conversations | marketing`, React Query + `api` + shadcn `Button`/`Tag`/`QueryError` + i18n). Add a **`content`** tab (or "Story Engine").

**Screens:**

1. **Content library (list).** Table of `content_item`s — kind, sequence step, status (draft/approved/archived `Tag`), priority, #rule-sets, updated. Filter by step/kind/status. Reuses the booking-queue table pattern.
2. **Content editor (create/edit).**
   - Kind (fact/game/instruction/prompt), sequence step (dropdown → the 4 triggers), WhatsApp component (`cta_url`/`reply_buttons`/`text`).
   - **NL + EN body** side-by-side (mirrors the app's bilingual convention; reuse i18n toggle pattern).
   - Payload builder appropriate to component: buttons list for `reply_buttons`, URL template for `cta_url`, game config for `game`.
3. **Targeting builder (rule-sets).** Within the editor: "Add rule-set" → rows of `[param] [operator] [value]`, with a **"must match (gate)"** checkbox. `param` picker is data-driven (venue autocomplete from `activities`/`restaurants`, occasion from `occasions`, theme tags from the tag vocabulary, weather = rain/clear, etc.). Multiple sets shown as OR-ed cards, each with a weight slider.
4. **Preview & test.** "Preview against booking #___" — POST to a **read-only** admin endpoint that runs `selectContentItem` server-side against a real/sample context and shows: would-this-item-win? rendered NL+EN body, resolved map/buttons. (Backend-side eval so the frontend never imports `pg`.)
5. **Approve.** Explicit **Approve** action (`draft → approved`, stamps `approved_by`/`approved_at`) — the human-in-the-loop gate. Archive instead of delete (no-delete rail).
6. **Assign-to-story-types shortcut.** From an occasion/theme (e.g. "romance"), quick-create a rule-set pre-filled with that predicate, so admins think in "story types" but the storage stays generic predicates.

All new endpoints under `services/api/src/routes/admin.ts` behind `requireAuth`+`requireAdmin`; all SQL parameterized (frontend never touches `pg`).

---

## 5. Weather + location resolution

Reuse the **existing Open-Meteo integration** (`services/worker/src/matching/weather.ts`) and venue lat/lng — no new provider.

- **Weather predicates** (`weather = rain`, `temp_band between [x,y]`): the day-of context already computes/caches a `ForecastResult` for the evening (`getForecastCached`, keyed+TTL-cached by rounded date/lat/lng). `weather=rain` maps to `ForecastResult.poor === true` (or `rainProbabilityMax ≥ WEATHER_POOR_RAIN_PCT`). For `temp_band`, add `temperature_2m_max` to the daily query in `getForecast` (one-line additive change) and expose it on `ForecastResult`. Degradation: if the forecast is unavailable (`getForecastSafe` → null), **weather predicates fail closed** (don't match) so a rain-only fact never shows on an unknown-weather day; scoring falls through to weather-agnostic items or the static template.
- **Geo predicates** (`geo_radius within_km {lat,lng,km}`, `city eq`): use `haversineKm` (`services/worker/src/matching/geo.ts`) between the predicate's landmark point and the **matched entity's** `lat/lng` (`activities`/`restaurants`). Example: a "near the Cathedral" fact = `geo_radius within_km {lat:51.221, lng:4.400, km:0.5}` → matches only when the booked venue is within 500 m. `city` needs a city field; Antwerp-only today, so seed `city='Antwerp'` on venues (additive column) or resolve from lat/lng bounds — start with a static `city` column default, revisit when expanding cities.

---

## 6. Phased delivery plan (vertical, independently shippable tickets)

Each ticket is a thin end-to-end slice. Ship the whole engine **dark** first (fallback = today's templates), then light it up step by step.

| # | Ticket title | Role | One-line scope |
|---|--------------|------|----------------|
| NOVA-SE-1 | Story-engine schema + Zod contracts | **data** | Add `content_item`, `content_rule_set`, `content_predicate`, `content_delivery` DDL to `schema.sql`; add Zod schemas + param/operator enums to `packages/shared`. |
| NOVA-SE-2 | Content-selection engine (pure) | **worker** | Add `services/worker/src/story/select-content.ts` — predicate eval + additive scoring + gate/fallback ladder; full unit tests, no DB. |
| NOVA-SE-3 | Admin content CRUD API | **backend** | `GET/POST/PATCH` content items + rule-sets under `admin.ts` (auth+admin, parameterized, approve/archive; no delete). |
| NOVA-SE-4 | Admin content library + editor UI | **frontend** | New `content` tab in `AdminPage.tsx`: list, create/edit item with NL+EN body + component config; reuse existing patterns. |
| NOVA-SE-5 | Targeting builder UI | **frontend** | Rule-set/predicate builder (param/operator/value rows, gate checkbox, weight, OR-cards) with data-driven pickers. |
| NOVA-SE-6 | Wire selection into day-of send (dark) | **worker** | In `app.ts` day-of path, call `selectContentItem` before render; fall back to static template; write `content_delivery` (idempotent `provider_ref`); assert item `approved` via extended `assertOutboundAllowed`. |
| NOVA-SE-7 | Weather + geo predicate resolution | **worker** | Add `temperature_2m_max` to `weather.ts`; wire `weather`/`temp_band`/`geo_radius`/`city` predicates; fail-closed on missing forecast. |
| NOVA-SE-8 | Preview/test endpoint + UI | **backend + frontend** | Read-only "preview against booking" endpoint running `selectContentItem`; render winner + NL/EN body in editor. |
| NOVA-SE-9 | Game content on interactive channel | **worker** | Once NOVA-3872 lands, render `kind='game'` items into `reply_buttons`/reply-gated components for steps 3–4 behind a flag. |
| NOVA-SE-10 | Seed starter content + governance test | **data** | Seed a few approved facts/games/instructions per step; add a unit test asserting `sequence_trigger` stays on the allowlist and drafts are never eligible. |

Dependency order: SE-1 → (SE-2, SE-3) → (SE-4, SE-6) → SE-5, SE-7, SE-8 → SE-9, SE-10. SE-2/SE-3 parallelize; UI (SE-4/SE-5) parallelizes with worker wiring (SE-6/SE-7).

---

## 7. Risks / open questions (operator to decide)

1. **Games are richer than a message.** Steps 3–4 ("play a game?") imply multi-turn state (offer → Yes → game → answer). This design selects/authors the *content*; the **stateful game loop** rides NOVA-3872's reply-gated plumbing. Confirm scope: are games single-message quizzes, or multi-turn? Multi-turn needs a small game-session table (out of this proposal's core).
2. **Content approval = human gate.** Confirm the operator wants **explicit admin approval** before an item is eligible (recommended, and consistent with governance) vs. author-and-live. Default here: draft→approve required.
3. **"City" today = Antwerp only.** Start with a seeded `city` column; multi-city reverse-geo is future work. OK to defer?
4. **Overlap / ambiguity policy.** When multiple items tie, we break by `priority` then recency. Is that the operator's intent, or should ties round-robin for variety (avoid the same couple always getting the same fact)? A "don't repeat within N bookings" rule (reuse `user_experience_history` pattern) could be added later.
5. **Weather fail-closed vs fail-open.** Recommended: rain-only facts don't show when weather is unknown. Confirm that's the desired bias (safer, but a rain-only library shows nothing on a forecast outage).
6. **NL/EN authoring burden.** Both bodies are required (`NOT NULL`). Confirm admins will always write both; otherwise add an EN-fallback rule (mirrors `renderTemplate`'s en-fallback).
7. **Governance sign-off.** Extending `AssertOutboundInput` with a `contentId`/approved check and adding `content_item` selection is arguably a messaging-policy touch — recommend it goes through the same operator sign-off as any §15 change, even though no new trigger is added.
