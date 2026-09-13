# Conversation Flows & Game Matching — Phases 1–2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the day-of WhatsApp sequence flow-driven (admin-authored, anchored segments) and add 5-axis game matching with feedback capture — Phases 1–2 of `docs/superpowers/specs/2026-07-09-conversation-flows-and-games-design.md`. Phases 3 (media/Firebase) and 4 (FlowCanvas UI) get their own plan once this lands.

**Architecture:** Extend the NOVA-299 flow engine (`whatsapp_flows`/`_nodes`/`_state`) with `kind`/`family_id`/`game_profiles` and segment-anchored nodes. A new pure resolver (`flowSequence.ts`) maps a day-of flow onto the booking's real timeline using the anchor math already in `sequence.ts`; the existing `/tasks/dayof` sweep materialises the steps (legacy builder stays as fallback). Game slots resolve lazily in the sweep via a pure matcher (`gameMatcher.ts`); picks are recorded in `game_slot_picks`. Feedback asks become reply-chained; bare 1–5 inbound replies are captured into `reviews` / `experience_review`.

**Tech Stack:** TypeScript ESM, Express, pg (BIGINT→string coercion at boundaries!), Zod (packages/shared), Vitest. Repo: `/c/Users/ThomasCortebeeck/novel-experience-paperclip` (cd in every Bash — cwd resets).

## Global Constraints

- Messaging governance §15/§24.2: every enqueue site calls `assertOutboundAllowed`; new triggers need `AUTOMATED_MESSAGE_ALLOWLIST` rows; template-only or flow-node content; **zero DELETE SQL** (append-only versioning).
- `WHATSAPP_TRANSPORT=capture` in services/worker/.env is never touched.
- SCORE_WEIGHTS Gate G2 tests must not change (venue formula untouched).
- Locale files: check for duplicate JSON keys (check-i18n DUPLICATE class).
- DB migrations are applied manually to local `novel-db` (schema.sql is CREATE/ALTER IF NOT EXISTS style).
- `pnpm verify` green before every commit. No pushes without explicit approval.
- Segment cap: max **5** blocks per segment (`DAYOF_MAX_BLOCKS_PER_SEGMENT`), generalising the 3-facts cap which stays for legacy.
- Dormant NOVA-SE `content_item` engine: untouched, out of scope.

---

### Task 1: Schema — flow kinds, families, game profiles, segments, picks, media stub

**Files:**
- Modify: `services/api/src/db/schema.sql` (append after whatsapp_flow_state block, ~line 623)
- Apply manually to local novel-db.

**Interfaces (produces):** columns/tables used by all later tasks: `whatsapp_flows.kind|theme_id|family_id`, `game_profiles`, `whatsapp_flow_nodes.segment|offset_min|slot_mode|pinned_flow_family_id|media_asset_id|media_spoiler_safe`, `whatsapp_flow_state.accepted|advanced_count`, `game_slot_picks`, `media_assets`.

- [ ] **Step 1: Append DDL** (ALTER IF NOT EXISTS style, additive only):

```sql
-- ============ 2026-07-09: flows v2 — kinds, families, segments, game profiles ============
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'game'
  CHECK (kind IN ('game','dayof_custom','dayof_theme'));
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS theme_id BIGINT REFERENCES themed_experiences(theme_id);
ALTER TABLE whatsapp_flows ADD COLUMN IF NOT EXISTS family_id UUID;
UPDATE whatsapp_flows SET family_id = id WHERE family_id IS NULL;
ALTER TABLE whatsapp_flows ALTER COLUMN family_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_dayof_custom
  ON whatsapp_flows(kind) WHERE kind = 'dayof_custom' AND active;

CREATE TABLE IF NOT EXISTS media_assets (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  url          TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime         TEXT NOT NULL,
  bytes        INT  NOT NULL,
  sha256       TEXT NOT NULL,
  created_by   BIGINT REFERENCES users(user_id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS segment TEXT
  CHECK (segment IS NULL OR segment IN
    ('reveal','before_first','during_first_leg','during_activity','during_restaurant',
     'between','during_second_leg','wrap_up'));
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS offset_min INT NOT NULL DEFAULT 0;
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS slot_mode TEXT
  CHECK (slot_mode IS NULL OR slot_mode IN ('matched','pinned'));
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS pinned_flow_family_id UUID;
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS media_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS media_spoiler_safe BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE whatsapp_flow_nodes DROP CONSTRAINT IF EXISTS whatsapp_flow_nodes_type_check;
ALTER TABLE whatsapp_flow_nodes ADD CONSTRAINT whatsapp_flow_nodes_type_check
  CHECK (type IN ('message','buttons','delay','branch','game_slot'));

CREATE TABLE IF NOT EXISTS game_profiles (
  flow_id                UUID PRIMARY KEY REFERENCES whatsapp_flows(id) ON DELETE CASCADE,
  axis_active_calm       NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_active_calm BETWEEN -1 AND 1),
  axis_handson_spectator NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_handson_spectator BETWEEN -1 AND 1),
  axis_novelty_comfort   NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_novelty_comfort BETWEEN -1 AND 1),
  axis_heady_sensory     NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_heady_sensory BETWEEN -1 AND 1),
  axis_lively_intimate   NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (axis_lively_intimate BETWEEN -1 AND 1),
  timing_tags            TEXT[] NOT NULL DEFAULT '{}',
  priority               SMALLINT NOT NULL DEFAULT 5 CHECK (priority BETWEEN 0 AND 10),
  attached_activity_id   BIGINT REFERENCES activities(activity_id),
  attached_restaurant_id BIGINT REFERENCES restaurants(restaurant_id),
  game_type              TEXT NOT NULL DEFAULT 'quiz' CHECK (game_type IN
    ('quiz','fun_fact','location_suggestion','photo_challenge','prediction',
     'this_or_that','two_truths','menu_roulette','memory_lane')),
  CHECK (attached_activity_id IS NULL OR attached_restaurant_id IS NULL)
);

ALTER TABLE whatsapp_flow_state ADD COLUMN IF NOT EXISTS accepted BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE whatsapp_flow_state ADD COLUMN IF NOT EXISTS advanced_count INT NOT NULL DEFAULT 0;

-- One row per resolved game slot per booking: the pick or the skip reason.
CREATE TABLE IF NOT EXISTS game_slot_picks (
  id             BIGSERIAL PRIMARY KEY,
  booking_id     BIGINT NOT NULL REFERENCES bookings(booking_id),
  node_id        UUID NOT NULL REFERENCES whatsapp_flow_nodes(id),
  picked_family  UUID,
  skipped_reason TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (booking_id, node_id)
);
```

- [ ] **Step 2:** Apply to local DB: `psql "$DATABASE_URL" -f` the delta (or paste the block); verify `\d whatsapp_flows` shows kind/family_id.
- [ ] **Step 3: Commit** `feat(db): flows v2 schema — kinds, families, segments, game profiles, slot picks`.

### Task 2: Shared — segment constants, Zod extensions, allowlist rows

**Files:**
- Modify: `packages/shared/src/constants.ts` (append), `packages/shared/src/schemas.ts` (Flow* block), `packages/shared/src/messaging-policy.ts`
- Test: `packages/shared/src/__tests__/schemas.test.ts`, `.../messaging-policy.test.ts`

**Interfaces (produces):**
- `DAYOF_SEGMENTS = ['reveal','before_first','during_first_leg','during_activity','during_restaurant','between','during_second_leg','wrap_up'] as const`; `type DayofSegment`.
- `GAME_TIMING_TAGS = ['at_confirmation','before_first','during_activity','between','during_restaurant','after_last'] as const`.
- `DAYOF_MAX_BLOCKS_PER_SEGMENT = 5`.
- `GAME_SCORE_WEIGHTS = { axisAlignment: 0.5, priority: 0.25, feedback: 0.25 } as const` + `MIN_GAME_FEEDBACK_SAMPLES = 2` + `GAME_FEEDBACK_NEUTRAL = 0.5`.
- Zod: `FlowNodeInput` gains `segment` (enum optional), `offsetMin` (int ≥0 default 0), `slotMode`/`pinnedFlowFamilyId` for new nodeType `game_slot`; `FlowCreate` gains `kind` (default 'game'), `themeId` optional, `gameProfile` optional (`GameProfileInput`: 5 axes −1..1 default 0, timingTags enum array, priority 0–10 default 5, attachedActivityId/attachedRestaurantId optional, gameType enum). `validateFlowNodes`: game_slot allowed only in dayof kinds, matched needs no pin, pinned requires `pinnedFlowFamilyId`; segment required on all day-of nodes; ≤5 blocks per segment; `FlowButton` gains optional `sentiment: 'positive'|'negative'`.
- messaging-policy: new triggers `dayof_flow` (whatsapp, `whatsapp_flow_node`) and `flow_game_start` (whatsapp, `whatsapp_flow_node`).

- [ ] Write failing tests (segment enum roundtrip; game_slot validation rules; cap; allowlist rows exist; GAME_SCORE_WEIGHTS sum 1.0) → run (FAIL) → implement → run (PASS) → commit `feat(shared): flows v2 schemas — segments, game profiles, new allowlist triggers`.

### Task 3: Worker — flowSequence resolver (pure) + anchor refactor

**Files:**
- Modify: `services/worker/src/dayof/sequence.ts` — extract exported `computeAnchors(legs, date, startTimePref, offsets): { revealAt, handoverAt[], legStart[], legEnd[] }` from lines 110–126 of `buildDayofSequence` (which then consumes it — behavior identical, existing tests stay green).
- Create: `services/worker/src/dayof/flowSequence.ts`
- Test: `services/worker/src/__tests__/dayof.flowSequence.test.ts`

**Interfaces (produces):**
```ts
export interface DayofFlowNode {           // subset of whatsapp_flow_nodes
  id: string; type: string; segment: string | null; offset_min: number;
  content_nl: string | null; content_en: string | null;
  buttons: FlowButton[] | null; slot_mode: "matched" | "pinned" | null;
  pinned_flow_family_id: string | null; step_order: number;
}
export interface ResolvedFlowStep {
  node: DayofFlowNode;
  scheduledFor: Date;
  /** segment resolved to a concrete leg index (or null) — drives params + guardrail */
  legIndex: number | null;
  revealStepAt: number;      // how many venues are revealed at send time (0/1/2)
}
export function resolveFlowSequence(input: {
  date: string; startTimePref: string | null;
  legs: ReadonlyArray<DayofLegInput>;   // reuse from sequence.ts
  nodes: DayofFlowNode[]; offsets: DayofOffsets;
}): ResolvedFlowStep[];
```

**Resolution rules (implement exactly):**
- Anchors via `computeAnchors`. Segment→instant map: `reveal`→revealAt; `before_first`→revealAt; `during_first_leg`→legStart[0]; `between`→legEnd[0]+transitGapMs (2-leg only); `during_second_leg`→legStart[1] (2-leg only); `wrap_up`→legEnd[last]+seatedBufferMs. Typed aliases: `during_activity`/`during_restaurant` → legStart[k] of the leg with that slotType, else segment doesn't exist.
- Node time = segment instant + offset_min·60_000. Nonexistent segment → node skipped. >5 blocks in one segment → keep the 5 lowest offsets (stable by step_order), drop the rest.
- `revealStepAt`: 0 before revealAt; after revealAt, 1 once ≥ revealAt (first venue named in reveal message); 2 once ≥ `between` handover instant (2-leg) or immediately 2 for 1-leg... **exactly:** revealStep = (t ≥ revealAt ? 1 : 0) + (legs.length > 1 && t ≥ legEnd[0]+transitGapMs ? 1 : 0); for 1-leg bookings max is 1 and only that venue exists.
- Sort chronologically, stable.

- [ ] TDD: cases — 2-leg activity-first default template ordering matches legacy instants; restaurant-first typed mapping; 1-leg activity-only skips between/during_second/during_restaurant; offsets; cap-5 dropping; revealStepAt boundaries. FAIL → implement → PASS → commit `feat(worker): flow-driven day-of sequence resolver`.

### Task 4: Worker — sweep switches to flow-driven (legacy fallback), placeholder rendering, guardrail

**Files:**
- Modify: `services/worker/src/app.ts` — day-of handler (~1794–1968)
- Test: `services/worker/src/__tests__/app.test.ts` (extend J6 block)

**Behavior:**
- After loading legs (line ~1864): load the booking's day-of flow — themed → `SELECT ... FROM whatsapp_flows WHERE kind='dayof_theme' AND theme_id=$1 AND active` (booking's theme), else/fallback → `WHERE kind='dayof_custom' AND active`. If found, load its nodes and `resolveFlowSequence(...)`; else legacy `buildDayofSequence`.
- Flow steps materialise in section (4) exactly like legacy steps but: trigger `dayof_flow`, template_id `whatsapp_flow_node`, body = node content in booking language with placeholder interpolation `{{first_venue_name}} {{first_venue_address}} {{second_venue_name}} {{next_venue_name}} {{next_venue_address}} {{fun_fact}} {{user_name}} {{booking_date}} {{start_time}}` (simple `replaceAll`; unknown tokens → empty string). `{{fun_fact}}` = next unused fact line of the step's leg (reuse `splitFunFacts`, one counter per leg). step_key = `flow:{family_id}:{node_id}` (idempotent). Buttons-type nodes: store body; buttons delivery goes through the flow engine in Phase 2 game starts — day-of template v1 uses message nodes only (seed contains none with buttons).
- Guardrail: before insert, `checkSurpriseSafe(renderedBody, venuesNotYetRevealed, step.revealStepAt)` — where the venue set is the booking's two names; throwing node → skip + `summary.guardrailBlocked++` (never crash the sweep).
- `game_slot` nodes: **Phase 1 skips them** (`continue`) — Phase 2 wires the matcher.

- [ ] TDD: fixture with active dayof_custom flow → flow step_keys enqueued, legacy keys absent; no active flow → legacy path unchanged (existing tests prove); guardrail-violating node skipped; idempotent re-run. Commit `feat(worker): day-of sweep runs admin-authored flows with legacy fallback`.

### Task 5: Seed the default custom template (byte-equivalent copy)

**Files:** Modify `services/api/src/db/schema.sql` (seed block, ON CONFLICT DO NOTHING, fixed UUIDs `d0f10000-...-0001` etc.)

- Flow `id/family d0f10000-0000-4000-8000-000000000001`, name `Custom evening — default`, kind `dayof_custom`, trigger `adhoc`, active true.
- Nodes (message type, NL/EN copied verbatim from `user_dayof_whatsapp`, `user_dayof_fun_fact`, `user_dayof_post_activity`, `user_dayof_game_offer` in `services/worker/src/templates.ts`, params → `{{...}}` tokens):
  1. segment `reveal`, offset 0 — reveal copy (uses `{{first_venue_name}}`, `{{first_venue_address}}`).
  2. segment `before_first`, offset 10 — `{{fun_fact}}` interstitial.
  3. segment `between`, offset 0 — post-leg handover (`{{next_venue_name}}`, `{{next_venue_address}}`).
  4. segment `during_restaurant`, offset = SEATED_BUFFER_MIN — game-offer copy. (Typed segment: fires while seated at the restaurant whichever leg that is; activity-only bookings correctly get none. Two deliberate improvements over legacy documented in the commit: restaurant-only bookings get the offer during dinner not after; activity-only get none.)
- [ ] Apply seed locally; run worker suite; commit `feat(db): seed default day-of custom template (legacy-equivalent)`.
- [ ] **Phase-1 gate:** full `pnpm verify` green → this is a shippable release.

### Task 6: Feedback capture — reply-chained asks + rating storage

**Files:**
- Modify: `services/worker/src/app.ts` — `enqueueFeedbackAsks` (send only the FIRST pending ask; called again after each capture) + new task route `POST /tasks/feedback/capture`.
- Modify: `services/api/src/routes/webhooks.ts` — after inbound insert: if trimmed body matches `/^[1-5]$/` → `callWorkerTask("feedback/capture", { fromPhone, rating })` and only fall through to `advanceActiveFlow` when capture reports `captured: false`.
- Modify: `services/api/src/lib/dispatch.ts` + api `app.ts` AppDeps — widen task union with `"feedback/capture"`.
- Tests: worker `feedback.capture.test.ts`, api webhook test.

**Capture logic (worker):**
1. Find target: newest `whatsapp_messages` row `step_key IN ('dayof_feedback_activity','dayof_feedback_restaurant','dayof_feedback_overall')`, `sent_at IS NOT NULL`, sent within 72h, joined `users` on phone = fromPhone, that has **no stored answer** — activity/restaurant answered iff a `reviews` row (booking_id, slot_type) exists; overall iff `experience_review` row exists. Order: sent_at ASC (answer the oldest open question).
2. None open → return `{ captured: false }` (webhook then tries flow advance — a "3" may be a game answer).
3. Store: activity/restaurant → `INSERT INTO reviews (booking_id, slot_type, overall_score) SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT 1 FROM reviews WHERE booking_id=$1 AND slot_type=$2)`; overall → `INSERT INTO experience_review (booking_id, user_id, rating, language) VALUES ... ON CONFLICT (booking_id) DO NOTHING`.
4. Chain: re-run `enqueueFeedbackAsks` for that booking — it sends the next unsent ask (order activity → restaurant → overall, existing slot-aware filters and step_key idempotency preserved). Return `{ captured: true }`.

- [ ] TDD each branch (open-activity captured → reviews row + next ask enqueued; all answered → captured:false; 72h window; idempotent double-reply). Commit `feat(feedback): capture 1–5 WhatsApp replies into reviews, chain the asks`.

### Task 7: Game matcher (pure) + aggregates

**Files:**
- Create: `services/worker/src/gameMatcher.ts`
- Test: `services/worker/src/__tests__/gameMatcher.test.ts`

**Interfaces (produces):**
```ts
export interface GameCandidate {
  family_id: string; flow_id: string; axes: Record<AxisKey, number>;
  timing_tags: string[]; priority: number; game_type: string;
  attached_activity_id: number | null; attached_restaurant_id: number | null;
  offered: number; accepted: number; completed: number;   // flow_state aggregates (family-level)
  rating_count: number; rating_mean: number | null;        // experience_review via flow_state bookings
  total_plays: number;
}
export function scoreGame(userAxes: Record<AxisKey, number>, g: GameCandidate): number;
export function pickGame(input: {
  userAxes: Record<AxisKey, number>; candidates: GameCandidate[];
  segmentTag: string;                       // slot's timing tag
  playedFamilies: Set<string>;              // user's history (any booking)
  pickedThisEvening: { families: Set<string>; types: Set<string> };
  legVenue: { activityId: number | null; restaurantId: number | null };
}): { pick: GameCandidate | null; reason?: string };
```
- `scoreGame` = `0.5·axisAlignment + 0.25·(priority/10) + 0.25·feedback`; `feedback = 0.5·engagement + 0.5·rating`; `engagement = offered ≥ 2 ? 0.5·(accepted/offered) + 0.5·(completed/offered) : 0.5`; `rating = rating_count ≥ 2 ? (rating_mean−1)/4 : 0.5`. Reuse the axis-alignment helper used for venues (import/duplicate the cosine/axis code path used in handleMatch — same math, add a tiny shared helper if extraction is trivial).
- `pickGame`: filter (tag ∈ timing_tags; family ∉ played ∪ pickedThisEvening.families; attached game only eligible when its venue matches legVenue). Attached matches win outright (priority desc). Else score; same-type-this-evening candidates get a −0.05 soft penalty; tiebreak least `total_plays`, then family_id asc (deterministic). Empty → `{ pick: null, reason: 'no_candidate' }`.
- [ ] TDD: each filter, attached override + only-at-venue, gates/neutral 0.5, weights sum, type-diversity penalty, least-played tiebreak, determinism. Commit `feat(worker): 5-axis game matcher with engagement+rating feedback`.

### Task 8: Wire game slots — lazy resolution in the sweep + deferred flow start

**Files:**
- Modify: `services/worker/src/app.ts` (day-of section 4) + `services/worker/src/flowEngine.ts` (accepted/advanced_count) 
- Test: extend `app.test.ts` + `flow.db.test.ts`

**Behavior:**
- In the sweep, for each resolved `game_slot` step with `now >= scheduledFor` and no `game_slot_picks` row: load candidates SQL (active `kind='game'` flows + `game_profiles`, family aggregates from `whatsapp_flow_state` grouped by flows.family_id, rating join `experience_review` via state bookings; user played families via state ⋈ bookings on user_id), map segment→timing tag (`during_first_leg/during_second_leg` map to `during_activity`/`during_restaurant` by that leg's slotType), call `pickGame`, then:
  - pick → `assertOutboundAllowed({trigger:'flow_game_start', channel:'whatsapp', templateId:'whatsapp_flow_node'})`, `startFlow(...)` with booking phone/lang/venues + reveal step of the moment, insert `game_slot_picks (booking_id,node_id,picked_family)` (`ON CONFLICT DO NOTHING` — race-safe).
  - none → insert pick row with `skipped_reason`.
  - Pinned slots: resolve family → newest active flow version of that family; skip matcher; not-played filter skipped.
- flowEngine `advanceFlow`: on every successful advance `advanced_count = advanced_count + 1`; when the matched rule was a button whose `sentiment === 'positive'` → `accepted = true` (load buttons of the current node; FlowButton type gains `sentiment?`). Couple-challenge seed: set `cc_yes` sentiment positive (schema.sql seed update — additive UPDATE of the JSONB, ON CONFLICT-safe form).
- [ ] TDD: slot resolves once (picks row idempotency); skip recorded; accepted set on positive button. Commit `feat(worker): game slots resolve + start via matcher in the day-of sweep`.

### Task 9: Admin API + minimal UI for profiles/kinds (canvas comes in Phase 4)

**Files:**
- Modify: `services/api/src/routes/flows.ts` — `insertFlowWithNodes` writes kind/theme_id/family_id (new flow: family=own id; re-version: inherit family + copy game_profiles row + new node columns), GET list/detail include kind/profile/segment fields, POST/PATCH validate via extended Zod.
- Modify: `apps/web/src/components/ui/GamesTab.tsx` — game editor gains: 5-axis sliders (reuse `AxisScoreFields` from PartnersTab — export it or lift to `apps/web/src/components/ui/AxisScoreFields.tsx`), timing-tag checkboxes, priority number input, game-type select, optional venue attach (id inputs), button sentiment select. List shows kind badge.
- i18n: `admin.games.*` additions in both locales (axis section reuses `onboarding.*` pole keys).
- Tests: `services/api/src/__tests__/api.test.ts` flow create/version with profile; `apps/web/e2e/admin-games.spec.ts` (or extend admin-console) profile fields roundtrip.
- [ ] TDD → implement → commit `feat(admin): game profiles + flow kinds in API and Games tab`.

### Task 10: Seed starter games (inactive) + docs + full verify

**Files:** `services/api/src/db/schema.sql` (3 seed games, inactive, NL/EN, fixed UUIDs, ON CONFLICT DO NOTHING): prediction (`before_first`), photo_challenge (`during_activity`), memory_lane (`wrap_up`) — each 2–3 message/buttons nodes + game_profiles row. Couple challenge gets its game_profiles row (`timing_tags '{at_confirmation}'`, type quiz, priority 7).
- Docs: CLAUDE.md §12 update (flows v2, segments, matcher, feedback capture), docs/DATA-MODEL.md + docs/messaging-governance.md deltas, PRD addendum note.
- [ ] Apply seeds locally → full `pnpm verify` (4 workspaces) green → commit `feat(games): starter game seeds + flows v2 docs`.

## Self-review results

- Spec coverage: §2 ✓ (Task 1–2), §3 ✓ (3–5), §4 ✓ (7–8), §6 seeds ✓ (10), §9 testing ✓ (per task); §5 media + §7 canvas explicitly deferred to the Phase 3–4 plan (spec §8 phasing). Feedback-capture gap (spec §4 data dependency) owned by Task 6.
- No placeholders: every task lists exact files, rules, and formulas; code given where novel (DDL, resolver rules, matcher signature/formula, capture SQL semantics).
- Type consistency: `ResolvedFlowStep`/`DayofFlowNode` (T3) consumed by T4/T8; `GameCandidate`/`pickGame` (T7) consumed by T8; `FlowButton.sentiment` (T2) consumed by T8/T9.
