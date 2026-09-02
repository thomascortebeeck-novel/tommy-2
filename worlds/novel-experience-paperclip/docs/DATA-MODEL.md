# Novel Experience — Data Model Reference

> Exhaustive field-level reference for every table, view, invariant and API contract.
> Source of truth: `services/api/src/db/schema.sql` (Postgres 15) and `packages/shared/src/*`.
> Companion to [PROJECT-GUIDE.md](PROJECT-GUIDE.md) §5. Conventions: money = `NUMERIC(10,2)`;
> time = `TIMESTAMPTZ`; DDL is idempotent (safe to re-run). Column additions from later NOVA
> migrations are noted per column.

_Generated 2026-07-04 from the live schema; updated 2026-07-08 for the custom-vs-theme
booking model (dropped `booking_slots.mystery_mode` + `bookings.theme_tags`, added
`bookings.theme_id`; `chosen_category` NULL = "surprise me")._

---

## 1. Users & taste

### `users` — one row per registered couple-account holder (lines 5–17; extended 326, 532–541, 712–713, 874, 917)
| Column | Type | Constraints / notes |
|---|---|---|
| `user_id` | BIGSERIAL | **PK** |
| `firebase_uid` | TEXT | **UNIQUE NOT NULL** (auth identity) |
| `first_name` | TEXT | |
| `last_name` | TEXT | |
| `email` | TEXT | |
| `phone_verified` | BOOLEAN | NOT NULL, default FALSE |
| `home_address` | TEXT | |
| `home_lat` | DOUBLE PRECISION | |
| `home_lng` | DOUBLE PRECISION | |
| `language` | TEXT | NOT NULL, default `'nl'` |
| `created_at` | TIMESTAMPTZ | NOT NULL, default `now()` |
| `anonymized_at` | TIMESTAMPTZ | NOVA-22 GDPR: set when PII scrubbed (never row-deleted) |
| `phone` | TEXT | NOVA-3859 |
| `dob` | DATE | NOVA-3859 |
| `city` | TEXT | NOVA-3859 |
| `interests` | TEXT[] | NOVA-3859, NOT NULL default `{}` |
| `marketing_opt_in` | BOOLEAN | NOVA-3870, NOT NULL default FALSE (opt-in) |
| `terms_accepted_at` | TIMESTAMPTZ | NOVA-3867; NULL = account not yet usable |
| `terms_version` | TEXT | NOVA-3867 (re-consent on change) |
| `marketing_opt_in_at` | TIMESTAMPTZ | NOVA-3866; denormalized for audience queries |

### `user_taste_profile` — quiz-derived taste vector, one per user (19–30; extended 266–267)
| Column | Type | Constraints / notes |
|---|---|---|
| `user_id` | BIGINT | **PK**, **FK** → `users(user_id)` |
| `axis_active_calm` | REAL | NOT NULL default 0 (∈[-1,1] at app layer) |
| `axis_handson_spectator` | REAL | NOT NULL default 0 |
| `axis_novelty_comfort` | REAL | NOT NULL default 0 |
| `axis_heady_sensory` | REAL | NOT NULL default 0 |
| `axis_lively_intimate` | REAL | NOT NULL default 0 |
| `category_vector` | JSONB | NOT NULL default `{}` (category→weight) |
| `preferred_occasion` | TEXT | NOVA-16 |
| `preferred_theme_tags` | TEXT[] | NOVA-16, NOT NULL default `{}` |
| `updated_at` | TIMESTAMPTZ | NOT NULL default `now()` |

### `user_restrictions` — dietary/other hard restrictions (32–36)
`user_id` BIGINT NOT NULL FK, `restriction` TEXT NOT NULL. **PK** `(user_id, restriction)`.

### `user_cuisine_blocklist` — cuisines the couple won't eat (38–42)
`user_id` BIGINT NOT NULL FK, `food_type` TEXT NOT NULL. **PK** `(user_id, food_type)`.

### `user_experience_history` — log of past experiences (freshness / 90-day exclusion) (44–54)
| Column | Type | Constraints |
|---|---|---|
| `id` | BIGSERIAL | **PK** |
| `user_id` | BIGINT | NOT NULL, **FK** → users |
| `entity_type` | TEXT | NOT NULL |
| `entity_id` | BIGINT | NOT NULL |
| `partner_id` | BIGINT | |
| `category` | TEXT | |
| `done_at` | TIMESTAMPTZ | NOT NULL default `now()` |
| `booking_seq` | INT | |
*Index:* `idx_history_user (user_id, done_at)`

---

## 2. Partners & inventory

### `partners` — venue operators / businesses (57–68; extended 466, 513, 917)
`partner_id` BIGSERIAL **PK**; `company_name` TEXT NOT NULL; `contact_first`/`contact_last`; `phone`/`whatsapp`/`email`/`website`/`description`; `created_at` NOT NULL default `now()`; `venue_key` TEXT **UNIQUE** (NOVA-18 stable upsert key); `webhook_url` (NOVA-3865); `active` BOOLEAN NOT NULL default TRUE (NOVA-289 archive flag — never delete).

### `activities` — bookable activity venues (70–87; extended 261, 467–472, 505, 734–735, 918)
| Column | Type | Constraints / notes |
|---|---|---|
| `activity_id` | BIGSERIAL | **PK** |
| `partner_id` | BIGINT | NOT NULL, **FK** → partners |
| `name` | TEXT | NOT NULL |
| `lat` / `lng` | DOUBLE PRECISION | NOT NULL |
| `price_tier` | INT | NOT NULL |
| `duration_min` | INT | |
| `capacity_min` | INT | NOT NULL default 1 |
| `capacity_max` | INT | NOT NULL default 99 |
| `indoor_outdoor` | TEXT | (`indoor`/`outdoor`/`both`) |
| `weather_sensitive` | BOOLEAN | NOT NULL default FALSE |
| `language` | TEXT | |
| `accessibility_flags` | TEXT[] | NOT NULL default `{}` |
| `axis_scores` | JSONB | NOT NULL default `{}` |
| `category_vector` | JSONB | NOT NULL default `{}` |
| `theme_tags` | TEXT[] | NOVA-16, NOT NULL default `{}` |
| `venue_key` | TEXT | NOVA-18 **UNIQUE** |
| `address` | TEXT | NOVA-18 |
| `opening_hours` | JSONB | NOVA-18 |
| `price_band` | TEXT | NOVA-18 |
| `description_nl` / `description_en` | TEXT | NOVA-18 |
| `fun_fact` | TEXT | NOVA-3871 (day-of local fact) |
| `image_blurhash` | TEXT | NOVA-3861 (28-char) |
| `image_urls` | JSONB | NOVA-3861 `{"400":…,"800":…,"1200":…}` |
| `active` | BOOLEAN | NOVA-289 NOT NULL default TRUE |

### `restaurants` — bookable dining venues (89–101; extended 262, 473–478, 736–737, 919)
Same shape as `activities` minus activity-only fields, plus dining axes:
`restaurant_id` **PK**; `partner_id` FK; `name` NOT NULL; `lat`/`lng` NOT NULL; `price_tier` NOT NULL; `capacity_max` default 99; `axis_lively_intimate` REAL default 0; `axis_novelty_comfort` REAL default 0; `accessibility_flags` TEXT[]; `theme_tags` TEXT[] (NOVA-16); plus NOVA-18 `venue_key`(UNIQUE)/`address`/`opening_hours`(JSONB)/`price_band`/`description_nl`/`description_en`; NOVA-3861 `image_blurhash`/`image_urls`(JSONB); `active` BOOLEAN default TRUE (NOVA-289).

### `activity_has_category` (103–108)
`activity_id` FK, `category` TEXT NOT NULL, `weight` REAL NOT NULL default 0.5. **PK** `(activity_id, category)`.

### `restaurant_has_food_type` (110–114)
`restaurant_id` FK, `food_type` TEXT NOT NULL. **PK** `(restaurant_id, food_type)`.

### `themed_experiences` — curated activity+restaurant bundles (116–125; extended 263)
`theme_id` **PK**; `name` NOT NULL; `slug` **UNIQUE NOT NULL**; `activity_id` FK; `restaurant_id` FK; `story_ref`; `price_tier` TEXT default `'themed'`; `theme_tags` TEXT[] (union of activity+restaurant tags). **The preset behind theme-night bookings (2026-07-08):** `bookings.theme_id` references a row here, the API derives both slots from it, and the preset's venues land as each slot's `preferred_entity_id` (pinned rank 1 by matching when eligible). Exposed to the booking form via `GET /browse/taxonomy` (`themedExperiences`) and marketed publicly at `GET /browse/theme/:slug` (name/slug/tags only — the paired venues stay sealed). ⚠️ pg returns the BIGSERIAL `theme_id` as a string — the API Number()-coerces it everywhere it leaves the server (BookingCreate.themeId is z.number).

### `occasions` — canonical occasion taxonomy (127–131; slug 260)
`occasion_id` **PK**, `name` NOT NULL, `slug` **UNIQUE**. Seeded: anniversary, birthday, first-date, reconciliation, just-because.

---

## 3. Bookings & slots

### `bookings` — one couple's requested evening (134–156; extended 264–265, 327, 368–369, 810)
| Column | Type | Constraints / notes |
|---|---|---|
| `booking_id` | BIGSERIAL | **PK** |
| `user_id` | BIGINT | NOT NULL, **FK** → users |
| `booking_seq` | INT | |
| `type` | TEXT | NOT NULL **CHECK IN (`single`,`multi`,`themed`)** |
| `group_size` | INT | NOT NULL **CHECK BETWEEN 2 AND 6** |
| `budget_tier` | INT | NOT NULL **CHECK BETWEEN 1 AND 5** |
| `date` | DATE | NOT NULL |
| `start_time_pref` | TEXT | (`19:00`/`20:00`/`21:00`) |
| `start_time_exact` | TIMESTAMPTZ | |
| `occasion_id` | BIGINT | **FK** → occasions |
| `occasion` | TEXT | NOVA-16 slug |
| `theme_id` | BIGINT | 2026-07-08 **FK** → themed_experiences; NULL for custom bookings (the old `theme_tags` vibes column was dropped) |
| `language` | TEXT | NOT NULL default `'nl'` |
| `accessibility_needs` | TEXT[] | NOT NULL default `{}` |
| `notes` | TEXT | |
| `home_lat` / `home_lng` | DOUBLE PRECISION | |
| `max_distance_km` | REAL | |
| `travel_mode` | TEXT | **CHECK IN (`car`,`public`,`walk`)** |
| `status` | TEXT | NOT NULL default `'queued'` (state machine — see PROJECT-GUIDE §6.1) |
| `created_at` | TIMESTAMPTZ | NOT NULL default `now()` |
| `anonymized_at` | TIMESTAMPTZ | NOVA-22 |
| `slot_inventory_id` | BIGINT | NOVA-75 **FK** → slot_inventory |
| `weather_hint` | TEXT | NOVA-655 (`rain`/`cold`/NULL) |
*Indexes:* `idx_bookings_user (user_id)`, `idx_bookings_status (status)`, `idx_bookings_retention (date) WHERE anonymized_at IS NULL`, and `idx_bookings_status_date (status, date)` (perf: worker sweeps).

### `booking_slots` — one row per activity/restaurant leg (160–169; extended 771–774)
`slot_id` **PK**; `booking_id` FK; `slot_type` **CHECK IN (`activity`,`restaurant`)**; `chosen_category` (activity category or restaurant food type; NULL = "surprise me" — the old `mystery_mode` column was dropped 2026-07-08); `matched_entity_id` BIGINT; `confirmed_time`; `slot_status` default `'pending'`. *Indexes:* `idx_slots_booking (booking_id)`; **partial UNIQUE** `booking_slots_active_entity_uniq (matched_entity_id) WHERE matched_entity_id IS NOT NULL AND slot_status NOT IN ('cancelled','refunded')` (NOVA-659: an entity can't be live in two slots).

### `match_candidates` — ranked match results per booking (172–181; extended 499)
`id` **PK**; `booking_id` FK; `slot_type` NOT NULL; `entity_id` NOT NULL; `score` REAL NOT NULL; `rank` INT NOT NULL; `excluded_reason`; `breakdown` JSONB (NOVA-291 per-component explain). *Index:* `idx_candidates_booking (booking_id, rank)`.

### `slot_inventory` — finite Fri/Sat evening capacity (355–365)
`slot_inventory_id` **PK**; `date` NOT NULL; `start_time` TEXT NOT NULL; `capacity` INT default 8 (`DEFAULT_SLOT_CAPACITY`) **CHECK ≥0**; `booked_count` INT default 0 **CHECK ≥0**; `created_at`; **CHECK `booked_count ≤ capacity`**; **UNIQUE `(date, start_time)`**. *Index:* `idx_slot_inventory_window`. Reserve = single conditional `UPDATE … WHERE booked_count < capacity` (row-lock serializes racers).

### `booking_slot_audit` — append-only admin manual-attach log (904–913)
`id` PK; `booking_id` FK; `slot_id` FK; `entity_id` NOT NULL; `admin_uid` TEXT NOT NULL; `action` default `'attach'`; `created_at`. *Index:* `idx_slot_audit_booking (booking_id, created_at)`.

---

## 4. Messaging & reviews

### `partner_messages` (184–194; extended 782–783)
`id` PK; `booking_id`/`slot_id`/`partner_id` FKs; `direction` **CHECK IN (`outbound`,`inbound`)**; `channel` **CHECK IN (`whatsapp`,`email`,`sms`)**; `body`; `template_id`; `created_at`; `provider_message_id` (NOVA-295); `delivery_status` default `'pending'`.

### `whatsapp_messages` — outbound WhatsApp to customer (196–206; extended 780–781)
`id` PK; `booking_id`/`user_id` FKs; `step_key`; `body`; `template_id`; `scheduled_for`; `sent_at`; `provider_message_id`; `delivery_status` default `'pending'`. *Index:* `idx_wa_scheduled (scheduled_for) WHERE sent_at IS NULL` (dispatch queue).

### `reviews` — per-slot 1–5 score (208–215)
`review_id` PK; `booking_id` FK; `slot_type`; `overall_score` INT NOT NULL **CHECK 1–5**; `more_or_less` TEXT; `created_at`.

### `experience_review` — append-only overall post-experience review (220–228)
`review_id` PK; `booking_id` **UNIQUE** FK (one per booking); `user_id` FK; `rating` INT **CHECK 1–5**; `comment`; `language` default `'nl'` **CHECK (`nl`,`en`)**; `created_at`. Never UPDATE/DELETE. *Index:* `idx_experience_review_user`.

### VIEW `entity_rating_aggregate` (235–243)
Rolls `experience_review` through `booking_slots` by matched entity → `(slot_type, entity_id, review_count, avg_rating)`. Feeds the matching rating-nudge + admin view.

---

## 5. Billing & vouchers

### `billing_ledger` — append-only money ledger (247–255)
`id` PK; `user_id` FK; `booking_id` FK; `type` **CHECK IN (`charge`,`refund`,`reversal`,`adjustment`)**; `amount_eur` NUMERIC(10,2) **CHECK ≥0**; `provider_ref` TEXT **UNIQUE** (Stripe idempotency); `created_at`. NEVER UPDATE/DELETE — refunds are new rows. *Index:* `idx_ledger_booking`.

### `vouchers` — gift voucher purchase & redemption (791–803)
`id` PK; `code` **UNIQUE** (single-use); `buyer_user_id` FK; `budget_tier` SMALLINT **CHECK 1–5**; `gift_message`; `amount_eur` NUMERIC(10,2); `stripe_session_id` **UNIQUE** (webhook idempotency); `paid_at` (set `WHERE paid_at IS NULL`); `redeemed_by` FK; `redeemed_at`; `created_at`. Insert-on-purchase; UPDATE only for pay/redeem; never deleted. *Indexes:* `idx_vouchers_code`, `idx_vouchers_buyer`.

---

## 6. Content / engagement engine

### `content_item` — admin-authored reusable day-of content (605–625)
`content_id` PK; `kind` **CHECK IN (`fact`,`game`,`instruction`,`prompt`)**; `sequence_trigger` **CHECK IN (`day_of_reveal`,`dayof_post_activity`,`dayof_dinner_game_offer`,`dayof_dinner_game`)**; `channel` default `'whatsapp'`; `wa_component` **CHECK IN (`text`,`cta_url`,`reply_buttons`,`list`,`location`)**; `body_nl`/`body_en` NOT NULL (bilingual); `payload` JSONB default `{}` (Zod-validated); `priority` INT default 0 (admin editorial weight); `is_default` BOOLEAN default FALSE; `status` default `'draft'` **CHECK IN (`draft`,`approved`,`archived`)**; `approved_by` FK; `approved_at`; `created_at`/`updated_at`. *Index:* `idx_content_trigger (sequence_trigger, status)`.

### `content_rule_set` — AND-group of predicates per item (631–637)
`rule_set_id` PK; `content_id` FK; `label`; `weight` INT default 10 (base match score); `created_at`. An item matches if ANY rule-set matches.

### `content_predicate` — one targeting predicate (644–656)
`predicate_id` PK; `rule_set_id` FK; `param` **CHECK IN** (activity_id, restaurant_id, category, theme_tag, occasion, slot_type, city, geo_radius, weather, temp_band, indoor_outdoor, time_of_day, taste_axis, group_size, language); `operator` **CHECK IN** (eq, in, contains, within_km, gte, lte, between, is_true); `value` JSONB NOT NULL; `is_gate` BOOLEAN default FALSE (gates MUST match or the set is ineligible); `created_at`.

### `content_delivery` — append-only send + uniqueness ledger (665–678)
`id` PK; `booking_id`/`user_id` FKs; `sequence_trigger` NOT NULL; `content_id` FK (NULL = static-template fallback); `matched_score` REAL; `language` NOT NULL; `provider_ref` **UNIQUE** (`content:{booking}:{trigger}` send-once key); `created_at`. Doubles as the rule-(e) uniqueness ledger — selection excludes any `content_id` already delivered to this user. *Indexes:* `idx_content_delivery_booking`, `idx_content_delivery_user_content (user_id, content_id)`.

### `content_feedback` — append-only per-item feedback (689–697)
`id` PK; `content_id`/`booking_id`/`user_id` FKs; `score` INT **CHECK 1–5**; `created_at`; **UNIQUE `(content_id, booking_id)`**.

### VIEW `content_feedback_aggregate` (701–706)
`(content_id, feedback_count, avg_score)` — feeds the rule-(d) quality prior (`MIN_CONTENT_FEEDBACK` gate).

### `engagement_sessions` — opt-in track state per booking (747–760)
`id` PK; `booking_id` FK; `track` **CHECK IN (`couples_game`,`route_tips`,`landmark_facts`)**; `branch` **CHECK IN (`new_flame`,`long_term`)** (couples_game only); `question_index` INT default 0 (21 = complete); `status` default `'active'` **CHECK IN (`active`,`muted`,`completed`)**; `started_at`/`updated_at`; **UNIQUE `(booking_id, track)`**. *Index:* `idx_engagement_sessions_booking (booking_id) WHERE status='active'`.

---

## 7. WhatsApp flows & conversations

- **`whatsapp_inbound_messages`** (385–394) — `provider_message_id` **UNIQUE** (retry idempotency), `from_phone`, `message_type`, `body`, `button_id`, `raw_payload` JSONB, `received_at`.
- **`whatsapp_conversations`** (401–409) — `from_phone` **UNIQUE**, `window_expires_at` (now()+24h CS window), `last_inbound_id` FK, `updated_at`.
- **`conversations`** (427–437) — generic `(user_id, booking_id?, channel, status)` thread; `status` **CHECK IN (`active`,`closed`,`expired`)**; `window_expires_at`.
- **`messages`** (445–457) — append-only; `conversation_id` FK; `direction` **(`in`,`out`)**; `type` **(`text`,`template`,`interactive`)**; `payload` JSONB; `template_id`; `button_payload`; `provider_ref`; `status` **(`pending`,`sent`,`delivered`,`read`,`failed`)**.
- **`whatsapp_flows`** (548–555) — UUID PK; `trigger` **(`booking_confirmed`,`time_offset`,`inbound_keyword`,`adhoc`)**; `active`.
- **`whatsapp_flow_nodes`** (557–571) — UUID PK; `flow_id` FK **ON DELETE CASCADE**; `step_order`; `type` **(`message`,`buttons`,`delay`,`branch`)**; `content_nl`/`content_en`; `buttons` JSONB; `next_rules` JSONB; `delay_seconds`; **UNIQUE `(flow_id, step_order)`**.
- **`whatsapp_flow_state`** (575–592) — per-booking progress; `reveal_step` INT default 0 (**0**=nothing/**1**=activity/**2**=restaurant revealed — enforces Activity→Restaurant reveal order); `status` **(`active`,`completed`,`paused`)**; **UNIQUE `(booking_id, flow_id)`**.

---

## 8. Channel preferences & consent

- **`user_channel_prefs`** (376–380) — `user_id` PK; `whatsapp_enabled` BOOLEAN default FALSE; `updated_at`. Latest booking's choice wins.
- **`user_channel_category_prefs`** (483–491) — `(user_id, category)` PK; `opted_in` default TRUE. Invariant (in `messaging-policy.ts`): transactional categories must stay opted-in.
- **`user_consent_log`** (718–728; 881–887) — append-only audit; `terms_accepted_at`; `terms_version`; `marketing_opt_in` NOT NULL; `change_source` **(`signup`,`profile`)**; `kind` **(`terms`,`marketing`)**; `created_at`.

---

## 9. Weather contingency & GDPR

### `booking_contingency` — weather day-of review flag (305–319)
`id` PK; `booking_id` **UNIQUE** FK (idempotent sweep); `slot_id` FK; `matched_entity_id`; `recommended_entity_id` (best indoor alt); `rain_probability` INT; `windspeed` REAL; `status` default `'needs_review'` **CHECK IN (`needs_review`,`resolved`)**; `note`; `created_at`. **No auto-swap/auto-contact** — admin reviews.

---

## 10. Partner confirm tokens

### `partner_confirm_tokens` — single-use signed accept/decline links (515–526)
`id` PK; `booking_id` FK; `partner_id` FK; `token_hash` TEXT **UNIQUE NOT NULL** (SHA256 — raw token never stored); `expires_at` (72h); `used_at` (non-null = consumed); `action` **CHECK IN (`partner_accept`,`partner_decline`)**; `created_at`.

---

## 11. Marketing / audiences

- **`audiences`** (817–826) — `filter_expr` JSONB (server-evaluated to parameterized SQL: language, city, createdAfter/Before); `estimated_size`; `created_by` FK.
- **`automations`** (833–846) — `kind` **(`triggered`,`adhoc`)**; `trigger_event`; `audience_id` FK; `channel` **(`whatsapp`,`email`)**; `template_id` NOT NULL; `status` **(`active`,`paused`,`archived`)**.
- **`campaign_runs`** (852–864) — append-only broadcast audit; `run_status` **(`pending`,`running`,`done`,`failed`)**; `recipient_count`; `summary` JSONB; `error_message`.

---

## 12. Misc

### `waitlist` — "coming soon" city demand capture (335–343)
`id` PK; `email` NOT NULL; `city` NOT NULL; `locale` default `'nl'` **CHECK (`nl`,`en`)**; `created_at`; **UNIQUE `(email, city)`** (repeat = no-op). Append-only; **no email sent from this flow**.

---

## Schema-encoded invariants

**Append-only (never UPDATE/DELETE):** `billing_ledger` (refunds = new rows), `experience_review`, `messages`, `content_delivery`, `content_feedback`, `user_consent_log`, `campaign_runs`, `booking_slot_audit`, `waitlist`, `partner_confirm_tokens`. `engagement_sessions`/`vouchers` are UPDATE-status-only. Archival via boolean `active`/status flags (partners, activities, restaurants, content_item) and `anonymized_at` (GDPR scrub in place).

**UNIQUE idempotency keys:** `billing_ledger.provider_ref` (Stripe), `content_delivery.provider_ref` (`content:{booking}:{trigger}`), `vouchers.stripe_session_id` + `vouchers.code`, `whatsapp_inbound_messages.provider_message_id`, `partner_confirm_tokens.token_hash` (SHA256), `venue_key` (partners/activities/restaurants); compound: `slot_inventory (date,start_time)`, `waitlist (email,city)`, `content_feedback (content_id,booking_id)`, `engagement_sessions (booking_id,track)`, `whatsapp_flow_state (booking_id,flow_id)`, `experience_review.booking_id`, `booking_contingency.booking_id`.

**Concurrency guards:** `slot_inventory booked_count ≤ capacity` CHECK + conditional-UPDATE reservation (no double-booked window); `booking_slots_active_entity_uniq` partial unique (no entity in two live slots); `whatsapp_flow_state.reveal_step` (0/1/2) enforces Activity→Restaurant reveal ordering.

**Views:** `entity_rating_aggregate` (venue ratings, feeds match nudge), `content_feedback_aggregate` (per-item avg feedback, feeds content rule-d prior).

---

## API contracts (Zod, `packages/shared/src`)

**Enums** (`schemas.ts`): `Occasion`, `ExperienceTheme` (foodie/adventurous/artsy/cozy/nightlife), `BookingType` (single/multi/themed), `StartTimePref` (19:00/20:00/21:00), `TravelMode` (car/public/walk), `MysteryMode` (full/semi/none), `SlotType` (activity/restaurant), `MoreOrLess` (more/less/same), `Language` (nl/en).

- **`TasteAxes`** — 5 axes, each `∈[-1,1]`: active_calm, handson_spectator, novelty_comfort, heady_sensory, lively_intimate.
- **`CategoryVector`** — `Record<string, number ∈[0,1]>`.
- **`QuizSubmission`** — axes, categoryVector, restrictions[], cuisineBlocklist[], accessibilityNeeds[], occasion?, themePreferences[].
- **`BrowseQuery`** — budgetTier? 1–5, maxDistanceKm? ≤100, type?, locale (nl), cursor ≥0, limit 1–200 (default 50).
- **`BookingSlotInput`** — slotType, chosenCategory? (≤100 chars; absent = "surprise me").
- **`BookingCreate`** — type; groupSize **2–6**; budgetTier **1–5**; date (YYYY-MM-DD; lead-time ≥5d + Fri/Sat validated in route); startTimePref; occasionId?/occasion?; language (nl); accessibilityNeeds[]; notes? ≤2000; maxDistanceKm ≤100; travelMode; themeId?; whatsappOptIn (default false); slots[] (0–2, default []). **superRefine:** single→1 slot, multi→2 slots (one activity AND one restaurant), themed→themeId required + slots empty (server derives both from the themed_experiences preset).
- **`ReviewSubmission`** — slotType, overallScore 1–5, moreOrLess.
- **`ExperienceReviewSubmission`** — rating **1–5**, comment? ≤2000, language (nl). One per booking; accepted only in terminal `completed`.
- **`WaitlistSignup`** — email (≤200), city (1–80), locale (nl).
- **`AdminBookingReject`** — action (cancel/rematch, default cancel), reason? ≤500.
- **Worker tasks** — `MatchTask`/`OrchestrateTask` `{bookingId}`; `DayOfTask`/`ContingencyTask`/`DispatchTask` `{asOf?}`; `RetentionTask` `{asOf?, retentionDays?}`; `FlowTriggerTask` `{bookingId, flowId(uuid), toPhone, lang}`; `FlowAdvanceTask` `{bookingId, toPhone, lang, flowId?, inboundButtonId?, inboundKeyword?}`.
- **Marketing** — `AudienceFilterExpr` (strict: language?/city?/createdAfter?/createdBefore?), `AudienceCreate`/`Update`, `AutomationCreate` (superRefine: triggered→triggerEvent, adhoc→audienceId) / `Update`.
- **Partners/venue CRUD** — `PartnerCreate`/`Update`, `ActivityCreate`/`Update`, `RestaurantCreate`/`Update` (lat [-90,90], lng [-180,180], priceTier 1–5, axes [-1,1], categoryVector [0,1]).
- **Content engine** (`content-engine.ts`) — `contentPredicateInput` `{param, operator, value, isGate}`; `contentRuleSetInput` `{label?, weight 0–1000, predicates[≤20]}`; `contentItemInput` `{kind, sequenceTrigger, waComponent?, bodyNl/En 1–2000, payload, priority -100..100, isDefault, ruleSets[≤10]}`.

See [PROJECT-GUIDE.md](PROJECT-GUIDE.md) §6 for the locked constants (`SERVICE_FEE_EUR`, `SCORE_WEIGHTS`, `MIN_LEAD_DAYS`, `AUTO_REFUND_HOURS`, `HISTORY_WINDOW_DAYS`, `MAX_CANDIDATES`, …), the booking state machine, and the messaging allowlist.

## Delta 2026-07-08 (partner experiences + games wiring)
- `restaurants` now carries all five taste-quiz axes: `axis_active_calm`, `axis_handson_spectator`, `axis_heady_sensory` added (REAL, default 0 = neutral) next to the existing two; matching aligns restaurants on all five.
- `whatsapp_flows` is admin-managed via `/admin/flows` (Ops console Games tab). Node edits create a NEW flow + nodes and deactivate the old one (append-only); `whatsapp_flow_state` UNIQUE (booking_id, flow_id) makes starts idempotent. Seeded flow: **Couple challenge** (fixed UUIDs `a11ce000-…cc01..04`, trigger `booking_confirmed`).
- Every flow-node send is logged to `whatsapp_messages` (step_key `flow:<flow name>`, template_id `flow_node:<uuid>`, sent_at set, so the dispatch sweep never re-sends them).
- `whatsapp_messages` rows with body NULL (template-only, e.g. the partner-confirm user notifications) are rendered by the worker dispatch sweep from `template_id` + booking language/date; the rendered body is backfilled on send.

## Delta 2026-07-09 — Flows v2: kinds, families, segments, game matching

- `whatsapp_flows` + `kind` (`game` | `dayof_custom` | `dayof_theme`), `theme_id`
  (FK themed_experiences, dayof_theme only), `family_id` (first version's id,
  inherited on every re-version — "played before", analytics and media attach
  per family). Partial unique index `uq_one_active_dayof_custom`: exactly one
  ACTIVE custom day-of template.
- `game_profiles` (1:1 with kind='game' flows, copied forward on re-version):
  the five quiz axes (−1..1), `timing_tags` ⊆ {at_confirmation, before_first,
  during_activity, between, during_restaurant, after_last}, `priority` 0–10,
  optional `attached_activity_id` XOR `attached_restaurant_id` (attached games
  are only eligible at that venue and win the slot outright), `game_type`.
- `whatsapp_flow_nodes` + `segment` + `offset_min` (day-of kinds: when the node
  fires on the booking's computed timeline), `slot_mode` matched|pinned +
  `pinned_flow_family_id` (new node type `game_slot`), `media_asset_id` +
  `media_spoiler_safe` (Phase 3), buttons JSONB entries may carry
  `sentiment: positive|negative` (engagement signal).
- `whatsapp_flow_state` + `accepted` (advanced via a positive-sentiment button)
  and `advanced_count` — the engagement aggregates behind game feedback.
- `game_slot_picks` — one row per resolved game slot per booking: picked family
  or `skipped_reason`; UNIQUE (booking_id, node_id) = lazy resolution runs once.
- `media_assets` — Phase 3 media library stub (url, storage_path, mime, sha256).
- Feedback capture: WhatsApp 1–5 replies now land in `reviews`
  (booking_id, slot_type) and `experience_review` (overall) via the worker's
  `/tasks/feedback/capture`; asks are sent one-at-a-time (reply-chained).

## Delta 2026-07-11/12 — Taxonomy admin + SEO

- New `activity_categories` / `food_types` tables: first-class, admin-editable
  bilingual (nl/en) records with SEO fields (title/description/og_image/noindex),
  backfilled from the distinct tags already in `activity_has_category` /
  `restaurant_has_food_type`.
- `themed_experiences` gains the same content/SEO surface (`description_en`,
  `image_asset_id`, `image_url`, `seo_title_nl/en`, `seo_description_nl/en`,
  `og_image_url`, `noindex`) plus a bilingual `name_en` column.
- **Production apply:** this feature's DDL is dev-seeded via `schema.sql` +
  `pnpm --filter @novel/db seed`, but that script also upserts Antwerp dev
  fixtures and must never run against prod. A standalone, idempotent,
  fixture-free migration lives at
  `services/api/src/db/migrations/2026-07-12-taxonomy-admin-seo.sql` — run it
  against prod (`psql "$DATABASE_URL" -f services/api/src/db/migrations/2026-07-12-taxonomy-admin-seo.sql`)
  before deploying the taxonomy-admin-SEO release.
