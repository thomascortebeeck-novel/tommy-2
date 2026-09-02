# B — Database Relational Integrity Review

**Repo:** `novel-experience-flowfix` · **Date:** 2026-07-24 · **Mode:** READ-ONLY static analysis (no Postgres executed)
**Artifacts:** `services/api/src/db/schema.sql` (1955 lines, 62 `CREATE TABLE` + 2 `CREATE VIEW`), `services/api/src/db/migrations/*.sql` (15 files), `services/worker/src/app.ts`, `packages/db/src/*`.

Line refs below are `schema.sql:<line>` unless another file is named.

---

## Executive summary

- **62 tables, 2 views.** 77 `*_id` columns carry a real `REFERENCES`; ~10 semantically-relational `*_id` columns do **not** (the rest are PKs or external provider strings). The genuinely risky gaps are the **polymorphic entity columns**.
- **Polymorphic entity refs (activity OR restaurant) have no FK and mostly no validated discriminator.** `booking_slots.matched_entity_id`/`preferred_entity_id`, `match_candidates.entity_id`, `booking_contingency.matched_entity_id`/`recommended_entity_id`, `booking_slot_audit.entity_id`, `user_experience_history.entity_id`. Only `booking_slots` has a CHECK-constrained `slot_type` discriminator; `match_candidates.slot_type` and `user_experience_history.entity_type` are un-CHECKed, and `booking_slot_audit` has **no discriminator column at all**. Catalog rows are hard-deletable → dangling references. **(B1, B2 — P1)**
- **Delete behaviour: 75/77 FKs are `ON DELETE NO ACTION`, 2 are `CASCADE`, 0 are `SET NULL`.** Combined with the anonymize-never-delete model this avoids accidental cascades, but there is no defined null-out for optional refs, and the polymorphic columns bypass FK enforcement entirely. **(B10 — P3)**
- **Match hot path is a deliberate full-table scan:** `handleMatch` runs `SELECT … FROM activities a JOIN partners p` with **no WHERE, empty params**, per slot per booking, pulling every row incl. JSONB vectors (`services/worker/src/app.ts:1210-1218` activities, `:1334` restaurants). `activities`/`restaurants` have **zero indexes**. Scales O(catalog) per booking. **(B3 — P2)**
- **Outbox polling is well-indexed** — `email_messages`, `push_messages`, `whatsapp_messages` all have partial indexes matching the sweep predicate (`scheduled_for WHERE sent_at IS NULL […]`). Minor predicate mismatch on WhatsApp. **(B7 — P3)**
- **schema.sql is NOT replay-equivalent to `migrations/`.** No migration creates the core tables; `migrations/` is a partial delta log atop an unversioned baseline (= schema.sql). Dozens of inline-`ALTER`-added columns appear in **zero** migration files. Equivalence is unverifiable and the api replay test is skipped unless `RUN_DB_TESTS=1`. **(B4 — P2)**
- **Two 2026-07-22 migrations use `DO $$` blocks** that the repo's own additive guard rejects (documented no-no). **(B8 — P3)**
- **`audiences.filter_expr` JSONB** drives marketing-send targeting yet is opaque/unvalidated/unindexable. **(B5 — P2)** Several FK columns on join/scrub paths are unindexed. **(B12 — P2/P3)**

---

## Table 1 — FOREIGN-KEY-MISSING columns (orphan risk)

Excludes primary keys (`users.user_id`, etc.) and external-provider string ids (`provider_message_id`, `stripe_session_id`, `button_id`) which are correctly not FKs.

| Table.column | Line | Should reference | Discriminator? | Risk |
|---|---|---|---|---|
| `booking_slots.matched_entity_id` | 177 | activities OR restaurants (polymorphic) | `slot_type` CHECK IN('activity','restaurant') L172 ✔ | No FK; entity hard-delete → dangling; wrong-type id possible |
| `booking_slots.preferred_entity_id` | 984 (inline ALTER) | activities OR restaurants (polymorphic) | keyed off `slot_type` (implicit) | No FK; same as above; column added outside CREATE TABLE |
| `match_candidates.entity_id` | 187 | activities OR restaurants (polymorphic) | `slot_type` TEXT **no CHECK** L186 ✖ | No FK, no CHECK on type |
| `booking_contingency.matched_entity_id` | 336 | activities OR restaurants | via `slot_id`→booking_slots only | No FK, no local discriminator |
| `booking_contingency.recommended_entity_id` | 337 | activities OR restaurants | via `slot_id`→booking_slots only | No FK, no local discriminator |
| `booking_slot_audit.entity_id` | 948 | activities OR restaurants | **none** ✖ | No FK **and** no way to tell entity type from the row |
| `user_experience_history.entity_id` | 48 | activities OR restaurants | `entity_type` TEXT **no CHECK** L46 ✖ | No FK, no CHECK on type |
| `user_experience_history.partner_id` | 49 | `partners(partner_id)` (non-polymorphic!) | n/a | Plain missing FK — should be `REFERENCES partners` |
| `partner_messages.template_id` | 203 | (WhatsApp/Meta template name — external) | n/a | Acceptable: external template key, TEXT |
| `whatsapp_messages.template_id` | 213 | (Meta-approved template name — external) | n/a | Acceptable: external |
| `messages.template_id` | 478 | (template name — external) | n/a | Acceptable: external |
| `automations.template_id` | 880 | `marketing_templates(template_key)` | n/a | Soft ref by key (schema comment says so); no FK, but target is UNIQUE — low risk |
| `email_outbox.template_id` | 973 | (template key — external) | n/a | Acceptable: capture-sink telemetry |

**Note:** `activities`/`restaurants`/`themed_experiences` etc. `*_id` columns flagged by the raw scan are PKs, not FKs — correct. The `partner_id` on `user_experience_history` (L49) is the one plain non-polymorphic missing FK.

---

## Table 2 — JSONB / array blob classification

Legend: **(a)** read-only telemetry/display — fine as blob · **(b)** queried/joined logic — should be relational or at least GIN-indexed & shape-validated.

| Column | Line | Type | Class | Usage / risk |
|---|---|---|---|---|
| `user_taste_profile.category_vector` | 26 | JSONB | (b-lite) | Loaded in `handleMatch`, dot-producted in `scoreMatch`. Opaque math vector — never SQL-queried by key, so blob is defensible; **unvalidated** (bad shape silently degrades matching) |
| `user_taste_profile.preferred_theme_tags` | 28 | TEXT[] | (b-lite) | Tag set for theme matching; app-side, no GIN index |
| `activities.axis_scores` / `category_vector` | 84,85 | JSONB | (b-lite) | Match vectors, opaque — blob OK but unvalidated |
| `activities.accessibility_flags` / `theme_tags` | 83,86 | TEXT[] | **(b)** | Filter/match data; forces load-all-then-filter-in-app, **no GIN index** → compounds B3 full-scan |
| `restaurants.accessibility_flags` / `theme_tags` | 105,106 | TEXT[] | **(b)** | Same as activities |
| `themed_experiences.theme_tags` | 130 | TEXT[] | (a) | Display/preset tags |
| `bookings.accessibility_needs` | 157 | TEXT[] | (b-lite) | HARD gate in `filterCandidate`; read as blob, app-side — acceptable |
| `bookings.dayof_plan` | ~990 (ALTER) | JSONB | (b, validated) | Drives day-of sequence; **Zod-validated at write** (shared `DayofPlan`) — acceptable |
| `whatsapp_inbound_messages.raw_payload` | 419 | JSONB | (a) | Provider telemetry |
| `messages.payload` | 477 | JSONB | (a) | Conversation payload/display |
| `whatsapp_flow_nodes.buttons` / `next_rules` | 595,597 | JSONB | **(b)** | Flow-engine transition rules DSL; evaluated in app; unvalidated shape → bad node breaks flow at runtime |
| `content_item.payload` | 646 | JSONB | (a) | Content body |
| `content_predicate.value` | 683 | JSONB | **(b)** | Rule-engine predicate value (`42 | ["romance"] | {lat,lng,km} | {axis,value}`); heterogeneous by design, unvalidated |
| `audiences.filter_expr` | 861 | JSONB | **(b)** | **Segmentation logic that selects users for marketing sends.** Opaque, unvalidated, unindexable — see B5 |
| `campaign_runs.summary` | 902 | JSONB | (a) | Run results/telemetry |
| `app_settings.value` | 1007 | JSONB | (a) | Runtime flags, read by key |
| `game_profiles.timing_tags` | 1165 | TEXT[] | (b-lite) | Game-attach filter tags |
| `marketing_templates.headers` | 1375 | JSONB | (a) | Render-time email headers |
| `email_events.payload` | 1410 | JSONB | (a) | Provider event telemetry |
| `activity_categories.tags` / `food_types.tags` | 1447,1470 | TEXT[] | (b-lite) | Taxonomy tags; low cardinality |

---

## Table 3 — Cascade / ON DELETE behaviour

| FK | Line | ON DELETE | Assessment |
|---|---|---|---|
| `whatsapp_flow_nodes.flow_id` → whatsapp_flows | 589 | **CASCADE** | See B9 — cascade to nodes can abort on NO-ACTION grandchildren |
| `game_profiles.flow_id` → whatsapp_flows | 1159 | **CASCADE** | Same family |
| **All other 75 FKs** | — | **NO ACTION (default)** | Parent delete RESTRICTed if children exist; **no `SET NULL` anywhere** |
| `bookings.user_id` → users | 142 | NO ACTION | User hard-delete blocked by ~15 child tables. App anonymizes-in-place (no row delete, hard rail §24.2), so safe in practice |
| `bookings.occasion_id`, `theme_id` | 150,155 | NO ACTION | Optional refs that RESTRICT rather than null — occasion/theme cleanup needs manual child surgery |
| polymorphic entity cols (Table 1) | — | **no FK** | **Not protected at all** — catalog row can be deleted, orphaning slots/candidates/audit/history |

**What happens on delete:**
- **`users` row:** effectively undeletable (NO ACTION from bookings, taste profile, consent log, push subs, …). Intentional — GDPR path scrubs PII in place (`services/worker/src/app.ts` `handleRetention`, no row delete).
- **`partners` row:** RESTRICTed by `activities.partner_id`/`restaurants.partner_id` (NO ACTION). Cannot delete a partner with catalog rows.
- **`bookings` row:** RESTRICTed by ~12 children (slots, match_candidates, messages, reviews, ledger…). Bookings are anonymized, never deleted — safe.
- **`activities`/`restaurants` row:** the danger. Referenced by FK only from `activity_has_category`/`themed_experiences`/`game_profiles.attached_*` (which RESTRICT). If none of those exist, the row **is deletable**, orphaning every polymorphic `matched_entity_id`/`entity_id`/`preferred_entity_id` that points to it (no FK to stop it). Mitigation today: catalog uses soft-delete `active BOOLEAN` — but the schema provides no guarantee.

---

## Table 4 — Index audit vs hot queries

| Hot table | Indexes present (schema.sql) | Query columns used | Gap |
|---|---|---|---|
| `activities` | **none** | full scan `FROM activities a JOIN partners p` no WHERE (worker:1216); point `WHERE activity_id=$1` (worker:1615, uses PK) | Full scan is by-design (B3); `partner_id` FK unindexed |
| `restaurants` | **none** | full scan (worker:1334); `WHERE restaurant_id=$1` (worker:1625, PK) | Same as activities |
| `email_messages` | `(scheduled_for) WHERE sent_at IS NULL AND delivery_status='pending'` (1393); unique `(provider_message_id)` (1396) | poll `WHERE sent_at IS NULL AND delivery_status='pending' AND scheduled_for<=$1` (worker:735-740) | **Exact match — good** |
| `push_messages` | `(scheduled_for) WHERE sent_at IS NULL AND delivery_status='pending'` (~1727) | poll (worker:890-897) | **Exact match — good** |
| `whatsapp_messages` | `idx_wa_scheduled (scheduled_for) WHERE sent_at IS NULL` (217); `(booking_id,step_key)`; `(user_id)` | poll `WHERE delivery_status='pending' AND scheduled_for<=$1` (worker:579-587) | Partial predicate omits `delivery_status` — still usable, minor (B7) |
| `match_candidates` | `(booking_id, rank)` (192) | `WHERE booking_id=$1 ORDER BY rank` (worker:1585,2256,3367) | **Good** |
| `bookings` | `(user_id)`; `(status)`; `(date)`; retention partial `(date) WHERE anonymized_at IS NULL` | status sweep `WHERE status='contacting'` (worker:2155); date sweeps | **Good** |
| `booking_contingency` | `(status) WHERE status='needs_review'` | sweep by status | **Good** |
| join/scrub FKs | — | retention scrub & joins by `user_id`/`booking_id` | Unindexed: `conversations.user_id`, `content_delivery.user_id`, `content_feedback.user_id`, `email_messages.user_id`, `push_messages.(user_id,booking_id,campaign_run_id,automation_id)`, `campaign_runs.booking_id`, `partner_messages.booking_id`, `activities.partner_id`, `restaurants.partner_id` (B12) |

---

## Findings

### B1 — Polymorphic entity columns have no FK; catalog rows are hard-deletable → dangling refs · **P1**
**Claim:** Seven columns store an activity-OR-restaurant id with no `REFERENCES` and nothing at the DB level guaranteeing the target exists.
**Evidence:** `booking_slots.matched_entity_id` (177), `booking_slots.preferred_entity_id` (984), `match_candidates.entity_id` (187), `booking_contingency.matched_entity_id`/`recommended_entity_id` (336-337), `booking_slot_audit.entity_id` (948), `user_experience_history.entity_id` (48). A single-column FK is genuinely impossible (two target tables), so the risk is inherent — but it is currently unmitigated at the schema layer.
**Failure scenario:** Admin (or a future feature, or a manual SQL fix) hard-deletes an `activities` row that has no category/theme/game mapping (nothing FK-blocks it). Every `booking_slots.matched_entity_id` pointing at it now dangles; the booking detail and the day-of WhatsApp reveal resolve a non-existent venue → user sees a broken/blank experience. Same path via `match_candidates.entity_id`.
**Confidence:** High (schema is explicit; only mitigation is the app's soft-delete convention, not a constraint).

### B2 — Polymorphic discriminators are un-CHECKed or absent · **P1**
**Claim:** The type tag that says which table a polymorphic `entity_id` belongs to is inconsistently constrained. `booking_slots.slot_type` has `CHECK IN('activity','restaurant')` (172); but `match_candidates.slot_type` (186) and `user_experience_history.entity_type` (46) are bare `TEXT NOT NULL` with **no CHECK**, and `booking_slot_audit` (944-952) has **no discriminator column whatsoever** — `entity_id` alone, unresolvable to a table.
**Evidence:** Lines 172 vs 186, 46, 944-952.
**Failure scenario:** A writer inserts `match_candidates(slot_type='resto', entity_id=42)` or an audit row whose `entity_id=42` is ambiguous; a later reader joins `42` against the wrong table, surfacing an unrelated venue, or the audit trail cannot be reconstructed. No DB error is raised.
**Confidence:** High.

### B3 — `handleMatch` full-scans the entire catalog per slot per booking · **P2**
**Claim:** The candidate load pulls every `activities`/`restaurants` row (incl. JSONB `axis_scores`/`category_vector`/arrays) with no WHERE and no pre-filter; filtering happens in app memory. `activities`/`restaurants` carry zero indexes.
**Evidence:** `services/worker/src/app.ts:1210-1218` (`SELECT a.… FROM activities a JOIN partners p ON p.partner_id=a.partner_id`, params `[]`), `:1334` restaurants; schema.sql has no `CREATE INDEX` on either table. The `active` column exists (added inline) but is not used to pre-filter in SQL.
**Failure scenario:** At 50 venues this is invisible; at 5k venues each booking's match does 2 full scans × N slots, deserialising thousands of JSONB blobs into the worker per booking — latency and memory climb linearly, and concurrent match jobs multiply it. No index can help until the query gains a real WHERE (active/city/geo).
**Confidence:** High.

### B4 — schema.sql is not replay-equivalent to `migrations/`; divergence is unguarded · **P2**
**Claim:** You cannot rebuild the DB from `migrations/*.sql` — no migration creates the core tables (only `activity_categories`, `food_types`, `phone_otp_codes` are `CREATE TABLE`d in migrations, and those also exist in schema.sql). `migrations/` is a partial delta log on top of an unversioned baseline that *is* schema.sql. Many columns added by inline `ALTER TABLE` in schema.sql appear in **zero** migration files: `preferred_entity_id`, `dayof_plan`, `active`, `anonymized_at`, `delivery_status`, `provider_message_id`, `media_url`, `booking_seq` (grep of `migrations/` = 0 matches each).
**Evidence:** schema.sql inline ALTERs at 819, 984, ~990, 815-821, 1307-1313; migration `CREATE TABLE` inventory = 3 tables; `2026-07-17-flow-engine-ddl-sync.sql:7-10` states schema.sql "must NEVER be applied to prod."
**Failure scenario:** A fresh environment (or a reviewer's mental model) built from `migrations/` alone is missing core tables/columns; drift between "what schema.sql produces" and "what prod's migration history produced" is caught only by the api replay test, which is **silently skipped unless `RUN_DB_TESTS=1`** (per project memory). A column present in schema.sql but never migrated to prod = runtime error when code references it.
**Confidence:** High for the structural claim (static). The specific per-column prod gaps would need a live replay to confirm — flagged, not asserted.

### B5 — `audiences.filter_expr` JSONB is opaque marketing-targeting logic · **P2**
**Claim:** `filter_expr JSONB NOT NULL DEFAULT '{}'` (861) encodes which users an automation targets, but the shape is unvalidated at the DB, cannot be constraint-checked, and cannot be indexed for the segmentation query.
**Evidence:** Line 861; consumed by the campaign/automation dispatch path (worker automations block ~2558).
**Failure scenario:** A malformed or overly-broad `filter_expr` (e.g., empty predicate treated as "all users") mis-scopes an automation and enqueues sends to the wrong audience. Because email/push enqueue is idempotent-but-real, a bad filter over-targets before anyone notices; no schema guard exists. (Note the hard rail: real email sending stays admin-triggered — this is about who gets enqueued, not auto-send.)
**Confidence:** Medium-high.

### B6 — Match/filter tag data as un-indexed TEXT[]/JSONB blobs · **P2**
**Claim:** `activities`/`restaurants` `theme_tags` & `accessibility_flags` (83-86, 105-106) are filter/match logic but stored as arrays with no GIN index, so matching must load every row and filter in app — the storage choice *causes* B3.
**Evidence:** Lines 83-86, 105-106; app-side use in `filterCandidate`/`scoreMatch` (worker match loop ~1230-1290).
**Failure scenario:** Same scale wall as B3; additionally, no SQL-level way to answer "which venues carry theme_tag X" for admin/reporting without a seq scan.
**Confidence:** Medium.

### B7 — WhatsApp/partner `delivery_status` has no CHECK; WhatsApp poll index predicate mismatched · **P3**
**Claim:** `whatsapp_messages.delivery_status` (819) and `partner_messages.delivery_status` (821) were added as bare `TEXT NOT NULL DEFAULT 'pending'` with **no `CHECK IN(...)`**, unlike `email_messages` (1386) and `push_messages` (1720) which enumerate valid states. Separately, `idx_wa_scheduled` predicate is `WHERE sent_at IS NULL` (217) but the poll query also filters `delivery_status='pending'` (worker:583).
**Evidence:** Lines 819, 821 vs 1386, 1720; index 217 vs worker:579-587.
**Failure scenario:** A typo'd status (`'snet'`) is accepted into `whatsapp_messages`, silently excluding the row from the pending sweep forever. Index still works (predicate is a superset) — minor perf only.
**Confidence:** High.

### B8 — Two migrations use `DO $$` blocks the additive guard rejects · **P3**
**Claim:** `2026-07-22-booking-audience.sql:15` and `2026-07-22-flow-audience-occasion.sql:25` wrap constraint-adds in `DO $$ … BEGIN … END $$` — the exact construct the repo's additive guard rejects and that project convention forbids in the AI-applied path.
**Evidence:** Both migration lines; `2026-07-17-flow-engine-ddl-sync.sql:8` documents "contains `DO $$` blocks (rejected by the additive guard)."
**Failure scenario:** These migrations fail the guarded apply path and must be hand-applied by an admin, breaking the "additive, guard-checked" migration story and risking prod/dev drift.
**Confidence:** High (the guard behaviour is the repo's own documented rule; whether these two files route through it depends on how they're applied).

### B9 — `CASCADE` on flow → nodes can abort on NO-ACTION grandchildren · **P3**
**Claim:** Deleting a `whatsapp_flows` row cascades to `whatsapp_flow_nodes` (589) and `game_profiles` (1159), but `whatsapp_flow_state.current_node_id` (610) and `game_slot_picks.node_id` reference nodes with NO ACTION — so the cascade delete of nodes is RESTRICTed whenever live state/picks exist.
**Evidence:** Lines 589, 1159, 610; `game_slot_picks.node_id` FK.
**Failure scenario:** An admin tries to delete a retired flow; the delete aborts mid-cascade with a foreign-key error that names an internal node table, confusing the operator. No corruption, but an operational footgun.
**Confidence:** Medium.

### B10 — Blanket NO ACTION, zero SET NULL · **P3**
**Claim:** 75/77 FKs are ON DELETE NO ACTION; none use SET NULL. Optional references (occasion, theme, slot, partner on messages) RESTRICT parent deletes instead of nulling.
**Evidence:** Table 3; FK scan (only 589 & 1159 are CASCADE).
**Failure scenario:** Cleaning up a deprecated `occasion` or `themed_experiences` preset requires manually nulling every referencing booking first; there is no `SET NULL` to do it automatically. Mostly benign given anonymize-not-delete, but it means the schema has no intentional delete policy — the polymorphic columns (B1) fall through it entirely.
**Confidence:** High.

### B11 — `email_events` ↔ `email_messages` linked by string, not FK · **P3**
**Claim:** `email_events.provider_message_id` (1405) joins to `email_messages.provider_message_id` by TEXT, not a real FK to `email_messages.id`.
**Evidence:** Lines 1404-1405, index `idx_email_events_message` (1414); `email_messages` unique partial on `provider_message_id` (1396).
**Failure scenario:** A provider webhook event arrives referencing a `provider_message_id` that never matches a row (out-of-order delivery, or a message the retention sweep scrubbed) — the event is stored but orphaned. Inherent to webhook ingestion and indexed, so acceptable, but there is no referential integrity.
**Confidence:** High.

### B12 — Unindexed FK columns on join/scrub paths · **P2/P3**
**Claim:** Postgres does not auto-index FK columns; several on hot join/retention paths lack a supporting index.
**Evidence:** `conversations.user_id` (456), `content_delivery.user_id` (698), `content_feedback.user_id` (723), `email_messages.user_id` (1371), `push_messages.user_id/booking_id/campaign_run_id/automation_id` (1707-1716), `campaign_runs.booking_id` (896), `partner_messages.booking_id` (197), `activities.partner_id` (72), `restaurants.partner_id` (91) — none appear in any `CREATE INDEX`.
**Failure scenario:** The retention sweep scrubs `email_messages`/`push_messages` for anonymized users by `user_id`; as these tables grow to millions of rows each such pass seq-scans. Same for any parent-delete FK check or reporting join.
**Confidence:** High.

---

## Method notes / limits
- No Postgres was run; all findings are static reads of `schema.sql`, `migrations/`, and `services/worker/src/app.ts`. B4's per-column prod gaps are flagged as needing a live replay (`RUN_DB_TESTS=1`) to confirm.
- FK/column extraction was done by parsing `CREATE TABLE` bodies plus inline `ALTER TABLE` statements; `preferred_entity_id` (984), `dayof_plan`, `active`, `delivery_status`, etc. are added by inline ALTER **outside** their CREATE TABLE block, which is itself a readability/hygiene smell contributing to B4.
