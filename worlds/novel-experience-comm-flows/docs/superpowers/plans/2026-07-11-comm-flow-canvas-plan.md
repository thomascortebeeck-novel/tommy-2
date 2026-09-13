# Communication Flows Tab — Visual Canvas, Dynamic Variables & Anchored Timing

**Date:** 2026-07-11 · **Status:** Proposed (responds to Thomas's vision note of 2026-07-11) · **Builds on:** `docs/superpowers/specs/2026-07-09-conversation-flows-and-games-design.md` (approved, phases 1–4 landed in PR #30)

---

## 1. Vision → what it means against the shipped system

Thomas's vision: a dedicated **Communication flows** tab next to Games; two flow types — **custom** (serves 1-leg *activity or restaurant* and 2-leg *either order* bookings, game slots resolved dynamically) and **themed** (fully authored story, fixed games); the admin builds the whole flow **visually like a HubSpot workflow** — connected cards with arrows — from two components: **communication** (text / image / video / GIF / Google-Maps directions) and **game**. Timing between messages is a fixed delay ("+5 min") **or** anchor-based ("10 min before arrival at location 1"). Copy contains **dynamic variables** resolved from booking data ("it takes {{travel_minutes}} min by bike").

**Verdict: the engine is ~80% built. This is chiefly an *editor and data* project, not an engine rewrite.**

| Vision element | Status | Where |
|---|---|---|
| Custom vs themed flow kinds | ✅ shipped | `whatsapp_flows.kind` `dayof_custom`/`dayof_theme`, one-active-custom index (`schema.sql:1008-1017`) |
| 1-leg / 2-leg, order-free | ✅ shipped | typed segments `during_activity`/`during_restaurant` resolve per booking; absent segments silently skipped (`flowSequence.ts:112-134`); restaurant-first supported (`sequence.ts:52-59`) |
| Matched vs pinned game slots | ✅ shipped | `slot_mode`, `gameMatcher.ts` 5-axis blend scoring |
| Communication node w/ media | ✅ shipped | `message`/`buttons` nodes + `media_asset_id` (jpeg/png/mp4), upload + dedupe (`routes/media.ts`) |
| Anchor-based timing | ✅ shipped | segment anchor + `offset_min` (`computeAnchors`, `sequence.ts:90-113`) |
| Dynamic variables | 🟡 partial | `{{token}}` render exists with 11 tokens incl. `*_maps_url` (`flowSequence.ts:58-85`) — no editor picker, small vocabulary, games path skips substitution |
| Fixed delay between messages | 🟡 partial | expressible only as hand-computed offsets on one anchor; orphan `delay` node type corrupts on round-trip |
| "N min **before** arrival at location X" | ❌ missing | `offset_min` is 0–600 (no negatives) and `booking_slots.confirmed_time` is **never written by prod code** — anchors are guesses from `date + start_time_pref` |
| Travel-time variable / bike | ❌ missing | no routing anywhere; fixed 15-min transit gap; `travel_mode` lacks `bike`; funnel's travel fields are **dropped by POST /bookings** |
| Maps-directions node | 🟡 partial | `{{*_maps_url}}` as plain text; `buildCtaUrlPayload`/`buildLocationPayload` exist **unused** (`whatsapp.ts:69-112`) |
| GIF | 🟡 partial | spec says GIF-as-MP4; upload rejects `image/gif` |
| Visual tree with arrows | ❌ missing | flat form list with lane headers; connectors explicitly deferred in phase 3-4 plan |
| Communication flows tab | 🟡 partial | lists already split in memory (`GamesTab.tsx:857-860`) but render inside Games tab; **no "New custom template" button exists at all** |

---

## 2. Design decisions (D1–D6)

**D1 — Persistence stays segment+offset; the canvas *renders* a tree.** The 2026-07-09 brainstorm locked "anchored segments, not HubSpot delay chains" because fixed chains can't track evenings whose leg times vary per booking — that reasoning still holds and it is exactly what makes "10 min before arrival" possible. Arrows are **derived, not stored**: no x/y columns, no edge table. Rewriting to a true graph would mean rewriting `resolveFlowSequence`, materialisation, and the round-trip converters for zero runtime gain.

**D2 — "Delay between messages" = editor sugar, compiled to offsets.** The card UI offers "⏱ +5 min after previous"; on save the editor accumulates deltas into `offset_min` against the segment anchor. Runtime untouched. True send-relative chaining ("+5 min after the previous message *actually* sent") conflicts with the materialise-ahead architecture (one morning sweep pre-renders all rows; dispatch has ~5-min granularity) and is **rejected**. Kill the orphan `delay` node type properly: migrate any rows, remove from Zod/CHECK, stop the silent round-trip corruption.

**D3 — Two visually distinct edge kinds.** Solid arrows = **reply routing** (button `goesTo` — real runtime behaviour, executes in `flowEngine.ts`). Dashed spine = **timeline sequence** (derived from resolved fire order — documentation, not routing). Scheduled day-of nodes ignore `next_rules`; drawing uniform arrows would lie to admins. Corollary: no timeline edge may *leave* a `game_slot` implying "after the game finishes" — game slots send via flowEngine post-commit and nothing can be timed off their completion.

**D4 — Anchor picker = segment + before/after + minutes.** Card timing UI reads "10 min **before** ⚓ *arrival at location 1*" and stores `segment='before_first', offset_min=-10`. Requires: negative offsets (Zod, UI, per-segment sort, resolver clamp — floor −120), and **a real write path for `booking_slots.confirmed_time`** (today only the e2e spec writes it via raw SQL). Admin-side per-slot time input first; partner-confirm capture second.

**D5 — `{{travel_minutes}}` = haversine estimate, no external API.** `travelMinutes()` with per-mode speeds already exists (`matching/geo.ts:8-33`); venues have NOT-NULL lat/lng. Add `bike` mode (NL market), fix the POST /bookings field-dropping bug so `home_lat/lng`/`travel_mode` actually persist, and label copy as an estimate ("~{{travel_minutes}} min"). A routing API is a v2 upgrade behind the same token.

**D6 — Meta template compliance: decision needed from Thomas (blocks real sends only, not the build).** The internal "template rail" (`messaging-policy.ts:646-668`) is governance, *not* the WhatsApp Business template API — outbound business-initiated sends are plain text. The 09:00 reveal is business-initiated by definition; in production Meta will reject it outside a 24h service window. Options:
- (a) register every day-of step as an approved Meta template → kills free-form canvas authoring;
- (b) rely on the couple keeping a session window open → fragile;
- **(c) recommended hybrid:** the 09:00 reveal ships as one approved, parameterised Meta template ending in a button ("Ready? 👀"); the tap opens the 24h window; everything after rides the window as free copy. Add window tracking (last inbound per booking) + defer-and-retry when closed.
All phases below are testable locally on the capture transport regardless of this decision.

---

## 3. Data model changes (manual SQL against novel-db, no DELETEs)

1. `whatsapp_flow_nodes.offset_min` — allow negatives (add `CHECK (offset_min BETWEEN -120 AND 600)`; today unconstrained in DDL, 0–600 only in Zod).
2. New node type `directions` in the `type` CHECK + Zod: fields `directions_target text CHECK ('first_venue','second_venue','next_venue')`, caption = existing NL/EN content. Renders as WhatsApp `cta_url` payload (fallback: text with maps link).
3. Remove/retire `delay` node type (no prod rows expected; verify, then drop from CHECK + Zod).
4. `bookings.travel_mode` CHECK gains `'bike'`; funnel adds the option.
5. **Bug fix:** `POST /bookings` INSERT (`routes/bookings.ts:174-191`) actually persists `max_distance_km`, `travel_mode`, `notes`, `accessibility_needs`, `home_lat/lng` (currently validated then silently dropped — matcher falls back to Antwerp-center + car).
6. Write paths for `booking_slots.confirmed_time`: admin PATCH (booking detail, per-slot datetime) now; optional partner-confirm capture later.
7. No new tables. Token manifest is code, not DB (`packages/shared/src/flow-tokens.ts`).

---

## 4. Token manifest — single source of truth for variables

One shared module consumed by **editor autocomplete**, **author-time validation**, and **worker rendering** so they can't drift:

```ts
type FlowToken = {
  key: string;                 // {{key}}
  labelNl: string; labelEn: string;
  source: 'booking'|'user'|'venue'|'theme'|'computed';
  earliestSegment: DayofSegment;   // spoiler safety: venue tokens ≥ their reveal
  example: string;             // for editor preview
}
```

Existing 11 tokens (`first/second/next_venue_*`, `fun_fact`, `user_name`, `booking_date`, `start_time`) plus new: `theme_name`, `occasion`, `group_size`, `weather_hint`, `first/second_venue_description`, `arrival_time_leg1/leg2`, `travel_minutes`, `next_venue_travel_minutes`, `travel_mode_label`. Rules:

- **Author-time validation replaces silent failure.** Today unknown tokens render as empty string and a pre-reveal `{{next_venue_name}}` gets the whole message silently guardrail-skipped at 09:00. The editor must flag both while typing (unknown token = error; token×segment spoiler conflict = error), keeping the worker-side guardrail as backstop.
- **Unify substitution across both runtimes.** `flowEngine` (game sends) currently does *no* substitution — `{{user_name}}` in a game node goes out literally. Route both paths through `renderFlowNodeBody`.

---

## 5. Phases (each shippable, verified, PR'd)

### Phase 1 — Communication flows tab + list hygiene *(small, immediate win)*
- Add `"flows"` to `AdminTab` union/TABS (`AdminPage.tsx:19-21`), new **Communication flows** tab hosting the day-of lists + editor; Games tab keeps `kind='game'` only.
- **"New custom template"** button (missing today) with 409 `custom_template_already_active` handling.
- Group flow lists by `family_id`, show latest version + active state (fixes the ops-console duplicate rows — the "Custom experience — default ×2, Off" clutter is append-only versioning rendering every version flat).
- i18n `admin.flows.*` NL/EN.

### Phase 2 — Token manifest, variable picker, preview *(before canvas: canvas validation needs it)*
- `packages/shared/src/flow-tokens.ts`; extend `FlowBodyParams` + params assembly (`app.ts:2200-2212`); unify flowEngine substitution.
- Editor: "insert variable" menu on every content textarea (inserts at cursor), inline token validation per §4.
- **Preview panel:** render the flow against 4 sample booking shapes — 1-leg activity, 1-leg restaurant, 2-leg, 2-leg restaurant-first — showing resolved copy, resolved times, and which segments got skipped. This is how admins *see* that one custom template serves all compositions.

### Phase 3 — FlowCanvas: the visual tree *(the centrepiece)*
- Replaces the form list for day-of kinds (games get the single-lane variant). Vertical canvas, segment swim-lanes as stacked bands; **cards ordered by resolved fire time** — fixes today's lie where display order (insertion) diverges from send order (offset).
- Between consecutive cards: an editable **timing chip** ("+5 min" / "10 min before ⚓ arrival at location 1") implementing D2/D4.
- SVG connector overlay: solid arrows for button routing, dashed timeline spine (D3). No drag-into-2D — vertical with branch connectors, per approved spec §7. Drag-to-reorder within a lane recomputes offsets.
- Card bodies: media thumbnail, buttons, game-slot styling (matched: "🎲 best match at send time"; pinned: game name), validation badges; inline caps (5 blocks/segment, 3 buttons, 20-char titles, offset bounds).
- Plumbing: reuse `toEditorNodes`/`toPayloadNodes` round-trip (tested); **rebind editor to the new flowId after versioned save** (PATCH returns a new id the UI currently ignores); fix the UI `SEGMENTS` order to import shared `DAYOF_SEGMENTS` (they currently disagree).
- No heavy graph library — a flex column + absolutely-positioned SVG layer covers vertical-with-branches; revisit only if drag interactions demand it.

### Phase 4 — Timing hardening: negative offsets, arrival authority, travel time
- Negative `offset_min` end-to-end (Zod, DDL CHECK, resolver ordering, canvas chip).
- `confirmed_time` admin write path (booking detail per-slot time input); anchors already read it everywhere — this instantly makes "arrival at location 1" real instead of `start_time_pref + defaults`.
- Bug fix §3.5 (POST /bookings drops fields) + `bike` mode; travel-aware transit gap in `computeAnchors` (haversine + mode speed replaces fixed 15-min where coords exist); `{{travel_minutes}}` tokens.
- Replace hardcoded `+02:00` (`schedule.ts:32`) with proper Europe/Brussels handling — wrong for winter bookings.

### Phase 5 — Directions node + GIF
- `directions` node type per §3.2; wire the existing, tested-but-unused `buildCtaUrlPayload`/`buildLocationPayload` into `createWhatsAppClient` + dispatch + capture logging.
- GIF: accept `image/gif` in the picker/route, send as looping MP4 (WhatsApp has no native GIF). MVP without server transcode: picker hint "GIFs: upload as MP4"; transcode (ffmpeg) only if admins actually hit the wall.

### Phase 6 — Meta template strategy (D6) *(gates production sends, not the build)*
- Decide a/b/c with Thomas; implement window tracking + opener template + defer-if-closed on the chosen path.

---

## 6. Testing & rails (unchanged project constraints)

Allowlist/template rail respected for any new trigger; capture transport untouched (day-of runs locally via the manual sweep trigger); zero DELETE SQL; manual novel-db migrations; `pnpm verify` per phase gate incl. 75% **branch** coverage in worker; per-push approval; prod merges admin-only. Test focus per phase: resolver (negative offsets, travel gaps, 1-leg/2-leg/restaurant-first, skipped segments), token manifest exhaustive-render + spoiler-conflict tests, canvas round-trip e2e (build tree → PATCH payload → reload → identical tree), idempotent sweep re-run, guardrail regression.

## 7. Out of scope (deliberate)

Per-booking flow editing (spec §10, still rejected — author once, resolve automatically); free-form 2D graphs; send-relative delay chaining; timing anything off a game's actual completion; image content scanning; routing-API travel times (v2 behind the same token); partner-app UI for confirming times (admin write path first).
