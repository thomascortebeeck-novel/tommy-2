# Conversation Flows & Game Matching — Design

**Date:** 2026-07-09 · **Status:** Approved by Thomas (brainstorm 2026-07-09) · **Approach:** A — one engine, everything is a flow

## 1. Context & goals

Two systems exist today and don't talk to each other:

1. The **day-of sequence is hardcoded** in `services/worker/src/dayof/sequence.ts` (reveal → facts → handover → game offer). It is smart about time — it computes each booking's real timeline from partner-confirmed slot times, activity durations and transit gaps — but admins can only tweak two knobs (`dayof_plan`: facts per leg, game offer on/off).
2. The **flow engine** (`whatsapp_flows` / `whatsapp_flow_nodes` / `whatsapp_flow_state`, admin Games tab) is fully admin-editable — NL/EN steps, buttons, routing, append-only versioning, surprise-guardrail — but is dumb about time: it only knows "send now" and button replies.

Goal: merge them. The day-of communication becomes an **admin-authored flow** built from blocks (text+media, game slots) placed on the evening's timeline. One **custom template** serves all custom experiences; each **theme** may have its own flow with its own tone of voice. **Games** are matched to couples with the same 5-axis machinery used for venues. Admins author once, upfront; every booking resolves automatically — zero per-booking work.

### Decisions locked during brainstorm

- **Timing = anchored segments**, not HubSpot-style delay chains (fixed delays cannot track evenings whose leg times/durations vary per booking). Sequence resolves automatically per booking at day-of time. Editor looks like a canvas.
- **Game scoring = blend**: axis alignment dominates, admin priority and feedback contribute.
- **Game feedback = engagement (flow logs) + inherited overall-evening rating**, both sample-gated.
- **Themed flows pin games manually; the custom template uses matched game slots.**

## 2. Data model (extends existing tables; no new engine)

- `whatsapp_flows` gains:
  - `kind text NOT NULL DEFAULT 'game'` — `game` | `dayof_custom` | `dayof_theme`.
  - `theme_id` FK → `themed_experiences` (nullable; `dayof_theme` only).
  - `family_id uuid NOT NULL` — id of the first version; inherited on every re-version (append-only versioning creates a new flow row). Family makes three things correct: "couple played this game before" survives edits, media stays attached across versions, analytics aggregate per game not per version.
  - Partial unique index: **exactly one active `dayof_custom` flow** at a time.
- `game_profiles` (new; one row per `kind='game'` flow, copied forward on re-version):
  - `flow_id` PK/FK → `whatsapp_flows`.
  - 5 axis scores (`axis_active_calm` … `axis_lively_intimate`, numeric −1..1) — same sliders partners use.
  - `timing_tags text[]` ⊆ {`at_confirmation`, `before_first`, `during_activity`, `between`, `during_restaurant`, `after_last`}.
  - `priority smallint 0–10` (admin manual score).
  - `attached_activity_id` / `attached_restaurant_id` (nullable, at most one set) — venue attachment.
  - `game_type text` — `quiz` | `fun_fact` | `location_suggestion` | `photo_challenge` | `prediction` | `this_or_that` | `two_truths` | `menu_roulette` | `memory_lane`.
- `whatsapp_flow_nodes` gains:
  - `segment text` + `offset_min int DEFAULT 0` (day-of kinds only; games keep NULL = sequential).
  - `media_asset_id` FK → `media_assets` (nullable).
  - `media_spoiler_safe boolean DEFAULT false` — admin attestation for media that can fire pre-reveal.
  - node type **`game_slot`**: `slot_mode` `matched` | `pinned`, `pinned_flow_family_id` (for pinned).
- `media_assets` (new): `id`, `url`, `storage_path`, `mime`, `bytes`, `sha256`, `created_by`, `created_at`.

Everything else is reused untouched: versioning, NL/EN content, button routing (`next_rules`), surprise-guardrail, flow state machine, send logging into Conversations.

## 3. Segments: how "when" works

Typed segment taxonomy, shared by text blocks and game timing tags:

`reveal` → `before_first` (traveling) → `during_first_leg` → `between` → `during_second_leg` → `wrap_up`,
with **type-addressed aliases** `during_activity` / `during_restaurant` that the resolver maps to whichever leg is that slot type for the booking, regardless of order (restaurant-first evenings work).

- Anchors come from the existing day-of math (`legStart` / `legEnd` / `handoverAt` / `revealAt` in `sequence.ts`), reused not rewritten.
- **Segments that don't exist for a booking are silently skipped** — one custom template serves 1-leg and 2-leg bookings without branches.
- Block send time = segment anchor + `offset_min`; blocks within a segment order by offset (canvas order breaks ties). Governance cap: **max 5 blocks per segment** (generalises the 3-facts cap; constant in shared config).
- The current hardcoded sequence is **seeded as the initial `dayof_custom` template** — day one is behavior-identical; admins edit from there. `bookings.dayof_plan` per-leg knobs are superseded by the template (kept readable for old bookings; the admin plan editor is retired with Phase 1).
- Resolution point: the **morning day-of sweep** (existing idempotent handler) picks the flow — theme's `dayof_theme` flow for themed bookings, else the active `dayof_custom`; a theme without a flow falls back to the custom template (never a silent evening) — computes anchors, resolves game slots, and materialises `whatsapp_messages` rows (step_key `flow:{family_id}:{node}` — idempotent). Buttons/branches inside day-of flows run through the existing flow state machine.

## 4. Game matching formula

When a `matched` game slot fires for a booking:

**Hard filters:** game active · content exists in booking language · slot's segment ∈ game's `timing_tags` · couple (user) has **never played it** — any prior booking, family-level · not already picked for another slot this evening.

**Venue-attached override:** if the booking's resolved venue for that segment has attached games, the highest-`priority` one wins outright — no scoring. Attached games are eligible **only** at their venue.

**Score everything else:**

```
game_score = 0.50 · axis_alignment(user_axes, game_axes)     // same math as venues
           + 0.25 · priority / 10
           + 0.25 · feedback
feedback   = 0.5 · engagement + 0.5 · evening_rating
engagement = 0.5 · accept_rate + 0.5 · completion_rate        // from flow-state logs; gate ≥2 offers
evening_rating = (mean overall 1–5 of bookings where game ran − 1) / 4   // gate ≥2 ratings
```

Below a gate, that half sits at **neutral 0.5** (new games neither boosted nor buried). Ties break toward the **least-played** game. **No qualifier → slot skipped silently**, marked on the booking detail so admins see why. Soft rule: prefer a different `game_type` than already picked that evening.

**Pinned slots** (themed flows) start the pinned game directly — the not-played filter is skipped (admin's explicit choice), language/active still checked.

## 5. Media & Firebase Storage

- Bucket `novel-experience-media`, path `{env}/whatsapp/flow-assets/{yyyy-mm}/{uuid}.{ext}` (`env` = `prod`/`dev`). UUID filenames — renames never break URLs; `media_assets` (with sha256) is the source of truth, not the folder tree.
- Upload via a new **admin API endpoint** (validate → store → insert asset row). The web app never talks to Firebase directly; no client keys. Storage adapter interface with a **local-disk implementation for dev** (no Firebase creds needed to boot) and a Firebase implementation selected by env.
- **WhatsApp constraints enforced at upload:** images JPEG/PNG ≤ 5 MB; video MP4 ≤ 16 MB; GIFs accepted/sent as looping MP4 (WhatsApp has no native GIF type).
- **Spoiler policy:** the text guardrail can't scan pixels. Media on nodes that can fire **before the venue reveal** (e.g. `at_confirmation` games) requires `media_spoiler_safe = true`; otherwise blocked at send by the same guardrail mechanism. Day-of segments fire post-reveal.
- `WHATSAPP_TRANSPORT=capture` logs the media URL instead of sending — the no-real-sends rail is unaffected.

## 6. Game types

Types are metadata + editor presets; every game is still a flow — the engine never grows type-specific code. Seeds shipped inactive for the admin to activate/edit: quiz (Couple Challenge exists), fun fact, location suggestion (venue-attached), photo challenge, prediction (fits `before_first`, plays into the surprise), this-or-that, two truths & a lie, menu roulette (restaurant-attached), memory lane (fits `wrap_up`).

## 7. Canvas editor

One **FlowCanvas** component replaces the form-style game editor and serves all three kinds: vertical canvas, **segment swim-lanes** for day-of kinds (single lane for games), block cards (text + media thumbnail + buttons), connector lines for button routing, `offset_min` editable on the card, drag to reorder. Games tab becomes a **Flows tab** with three lists: Custom template, Theme flows, Games. No free-form 2D graph — vertical with branch connectors matches what the engine executes.

## 8. Build order (each phase shippable, verified, PR'd)

1. **Foundations** — schema changes, `family_id` backfill, segment resolver, seed default custom template replicating today's sequence, day-of sweep switches to flow-driven. Behavior-identical release.
2. **Game matching** — matcher + `game_slot` resolution + engagement/rating aggregates; Couple Challenge gets a profile; game slots enter the custom template.
3. **Media** — storage adapter (local + Firebase), upload endpoint, media send in transport (+capture), spoiler checkbox.
4. **Canvas UI** — FlowCanvas editor, theme-flow CRUD, pinned games, game-type presets, Flows tab.

## 9. Testing & error stance

- Segment resolver: 1-leg, 2-leg, restaurant-first, missing confirmed times, nonexistent segments skipped, offsets/caps.
- Matcher: each hard filter, venue override, gates + neutral baselines, least-played tiebreak, evening-diversity soft rule, skip-marker.
- Idempotency: sweep runs twice → nothing doubles (existing step_key discipline).
- Governance: allowlist rows for any new trigger; templates/flows only; guardrail extended to media attestation.
- Errors: no active template → seeded fallback; matcher exception → skip slot, never crash the sweep; mid-day flow edits don't touch already-materialised messages.

## 10. Out of scope

- Per-booking flow editing (explicitly rejected — author once, resolve automatically).
- Free-form 2D flow graphs; CRM-style if/then branching beyond button routing.
- Media in games' pre-reveal segments beyond the attestation checkbox (no image content scanning).
- Feedback-driven *venue* scoring changes (already shipped separately).
