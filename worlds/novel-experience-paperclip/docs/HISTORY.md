# Shipped history — Novel Experience

> Archive of "what shipped when". Split out of CLAUDE.md 2026-08-06 (it was 37% of a file
> that loads every session). Nothing here is a standing rule — those stayed in CLAUDE.md.
> Read this when you need archaeology: why a decision was made, or what a PR number covered.

## Shipped 2026-07-06/07 (PR #20 + #21) — product rules & ops tooling

1. **Venue secrecy is a HARD product rule (the Novel USP).** Users never see a
   partner venue's name, photo, address, or detail page — anywhere, ever. The
   public `GET /browse/:kind/:id` endpoint and venue detail pages are GONE;
   discovery deep-links go to **taxon pages** mirroring the booking
   vocabularies (`/browse/category/:slug`, `/browse/food_type/:slug`,
   `/browse/theme/:slug` — see gotcha 9f; aggregate counts + price bands only,
   leak-tested). Guest intent is taxon-level ONLY:
   `novel.pendingIntent = { kind, value }` (older `themeTag`/`bookingType`/
   `mode` intents fail the guard and self-clean). Browse pages carry NO
   custom-vs-theme chooser — that decision lives exclusively in the booking
   flow's mode picker. Cards show mystery vibe art (`public/vibes/*.svg`) when
   no photo data — never venue photos.
   Admin surfaces (Ops console, matching, attach) still see venues: that's the job.
2. **Canonical taxonomy = the 5 `EXPERIENCE_THEMES`** (foodie / adventurous /
   artsy / cozy / nightlife, packages/shared). Never invent tags — `date_night`
   was fixture-seeded rot (73 rows cleaned via UPDATE). UI renders canonical
   tags only; the internal `categories` dimension stays matching-only.
3. **One card everywhere — and one card PER THEME:** `ui/ThemeCard` renders the
   landing lane, Home lane and Browse grid. Venue rows are mystery-safe, so
   per-venue cards degenerate into identical "Surprise evening" duplicates —
   `lib/themeAggregate.ts` collapses `/browse` rows into one summary per
   canonical theme (count, kinds, price spread). Invariant (e2e-pinned in
   home-swim-lanes.spec): no two cards share a `data-theme` or an href.
4. **Ops-console test tooling** (admin `/admin`):
   - "Bypass date rules (test mode)" switch → `app_settings`
     (`booking_date_rules_bypass`) via GET/PATCH `/admin/settings`. While ON,
     `POST /bookings` skips MIN_LEAD_DAYS + Fri/Sat (past dates still rejected);
     the funnel mirrors it through public `GET /bookings/config`.
   - Booking detail → "Berichten (WhatsApp preview)": `GET
     /admin/bookings/:id/messages` rendered as chat bubbles (queued/sent), and
     "Simuleer dag-zelf": `POST /admin/bookings/:id/simulate-dayof` runs the
     worker day-of + send sweeps pinned to the booking's own evening —
     server-gated on the bypass flag. See docs/e2e-journey-runbook.md.
5. **`WHATSAPP_TRANSPORT=capture` in services/worker/.env is the ONLY thing
   preventing real WhatsApp sends** — real Meta Cloud API credentials are
   configured there. Never remove/override it without an explicit operator ask.
6. **E2E CI budget:** the Playwright job runs 290 tests → 35-min timeout, 2
   workers (every run since Jul 4 died 'cancelled' at 20 min / 1 worker); axe
   loads from node_modules, the index.html CSP blocks CDN scripts.
   ⚠️ `test.use({ reducedMotion: "reduce" })` silently no-ops here (matchMedia
   still reports no-preference) — use `page.emulateMedia({ reducedMotion:
   "reduce" })` before goto. And register `page.waitForResponse` BEFORE the
   click that triggers a stubbed request (instant fulfill loses the race).
7. **Shipped 2026-07-07 (E2E repair + a11y hardening, full 290-suite green):**
   (a) Quiz "Next" on step 4 auto-submitted and SKIPPED the restrictions step —
   React reused the button DOM node when swapping Next→Submit, so the click's
   default action fired on the new type=submit. Rule: give conditionally-swapped
   buttons distinct `key`s. (b) 44px tap-target minimum is enforced by
   responsive.spec on every visible landing control (Chip has `min-h-11` on its
   interactive variant; small visuals like dot pagination live INSIDE a 44px
   button). (c) `FormField` (BookingPage) associates label↔control via
   useId+cloneElement — keep it; bare sibling labels leave fields unlabelled.
   (d) aria-labels must CONTAIN the visible text (label-in-name) — see
   `bookingStatus.reveal.mapAriaLabel`. (e) Dead components ExperienceCard/
   FocusCard/WobblyCircle deleted; BrowseCard is the one card.
8. **Shipped 2026-07-08 (theme cards + CI hygiene):** (a) Discovery surfaces
   show ONE `ThemeCard` per canonical theme (see §3 above); authored scenes in
   `public/vibes/theme-*.svg` (one distinct hue+motif per vibe, never venue
   photos). (b) ⚠️ **`pnpm verify` can replay a stale turbo cache for
   `@novel/web:test`** — it stayed green locally while two guard tests
   (locale-parity REQUIRED_KEYS, seo route-count) failed on CI after the /quiz
   removal. After deleting features or touching i18n/route registries, re-run
   `pnpm --filter @novel/web exec vitest run` (uncached) before claiming green.
   (c) Workflow triggers: CI/E2E/Integration/Lighthouse run `push` only on
   develop/main + `pull_request` for branches — do NOT restore
   `push: branches: ["**"]`; it double-bills every PR push (~60 vs ~30
   job-min). (d) Local win32 Playwright visual baselines are gitignored —
   baselines are Linux-generated (e2e/VISUAL-SNAPSHOTS.md).
9. **Shipped 2026-07-08 (custom-vs-theme booking model):**
   (a) The booking form's first step is a two-card mode picker
   (`booking-mode-custom` / `booking-mode-theme`, art in
   `public/vibes/mode-*.svg`). CUSTOM = 1–2 slots (`single`/`multi` on the
   wire), each an activity or restaurant steered by an optional
   `chosenCategory` (activity categories / restaurant food types from
   `GET /browse/taxonomy`; NULL = "surprise me"). THEME = `type: "themed"` +
   `themeId`; the SERVER derives both slots from the `themed_experiences`
   preset (its activity/restaurant land as `preferred_entity_id`, pinned rank 1
   by the match task when eligible). Clients send NO slots for themed.
   (b) REMOVED: `booking_slots.mystery_mode` and `bookings.theme_tags`
   (columns dropped via idempotent `DROP COLUMN IF EXISTS` in schema.sql;
   `bookings.theme_id` added). The matcher's `themeBonus`/`MATCH_W_THEME_BONUS`
   went with them — steering = per-slot category (restaurants: full §6.2
   category weight when the food type matches) + occasion affinity.
   (c) Booking-403 root cause: accounts predating the onboarding consent step
   have `terms_accepted_at` NULL → `POST /bookings` 403 `terms_not_accepted`.
   `OnboardingGuard` now also gates on `termsAccepted` and routes to
   `/onboarding?step=consent` (consent-only mode: quiz pages skipped and POST
   /quiz NOT sent — never clobber real taste axes with neutral defaults).
   (d) Shared slot-kind icons live in `ui/icons.tsx` (TicketIcon/ForkIcon/
   SparkIcon) and vibe art paths in `lib/themeArt.ts` — import from there,
   never redeclare per-component.
   (e) Browse pages carry NO booking-shape decisions (operator, same day):
   the "How do you want to experience this?" chooser was removed; each taxon
   page's CTA parks the pick only, and the booking form's mode picker is the
   single place custom-vs-theme is chosen. /browse/taxonomy is cached
   in-process 60 s (bypassed under NODE_ENV=test — suites share an app
   instance and would leak mocks through the cache).
   (f) **Discovery = the booking vocabularies** (operator, same day — replaced
   the per-vibe pages/cards): three public taxon page kinds —
   `/browse/category/:slug` (activity categories), `/browse/food_type/:slug`
   (restaurant cuisines), `/browse/theme/:slug` (themed_experiences PRESETS —
   `/browse/theme/…` now takes a preset slug, NOT a canonical vibe tag).
   Backed by same-shaped API endpoints (counts + price bands; preset returns
   its marketing identity). Cards: ONE `ui/DiscoveryCard` for all three kinds
   (see §10a); aggregation in `lib/discovery.ts` over `/browse?limit=200`
   rows (the projection now exposes mystery-safe `categories`/`food_types`
   slugs; default limit 50 starves later sections on venue-heavy catalogs).
   Intent v3: `novel.pendingIntent = { kind: "category"|"food_type"|"theme",
   value: slug }` → /book seeds an activity/restaurant slot or preselects the
   preset (theme mode). ⚠️ pg returns BIGSERIAL as strings — `theme_id` is
   Number()-coerced at the API edge (taxonomy, preset endpoint, browse rows);
   keep it that way or BookingCreate.themeId (z.number) 422s.
10. **Shipped 2026-07-08 (unified discovery cards + intent hardening):**
   (a) `ui/DiscoveryCard` is THE card — one component, one size, for activity
   categories, restaurant food types AND theme presets, on the landing
   "Tonight" lanes, the Home lanes and the Browse sections (PresetCard/
   TaxonCard deleted). Testids: `discovery-card` (root, `data-kind`/`data-slug`),
   `discovery-card-link` (stretched link → taxon page), `discovery-card-book`
   (CTA — parks the intent, guests → /signup, users → /book). Lanes/sections
   everywhere run activities → themes → cuisines (operator order); the landing
   gained the cuisines lane.
   (b) ⚠️ **Never touch `novel.pendingIntent` inside a render or a useState
   initializer.** main.tsx runs StrictMode: initializers are double-invoked in
   dev, so a clear() there consumes the intent before the render React keeps
   reads it — /book silently fell back to a default custom evening ON DEV ONLY
   (e2e runs a production build and stayed green). BookingPage reads pure in
   the initializer and clears in a mount effect; the regression test renders
   inside `<React.StrictMode>` (BookingPage.test).
   (c) SignInPage: when a parked intent exists and no explicit deep-link target
   was set, post-auth lands on `/book` (returning users; new users reach it via
   onboarding's `consumePendingIntentTarget`).
   (d) The booking form's "Your evening" phone card (`MysteryTimeline`) takes a
   `stops` prop and mirrors the picks LIVE: a chosen category/cuisine label or
   the preset name un-blurs its stop (hint = slot kind); "surprise me" stays
   sealed. Status pages keep the state-machine arc — don't pass `stops` there.
   (e) **Status labels are split by audience** (operator, same day):
   `home.status.*` = CUSTOMER brand voice — queued/matching/awaiting_approval/
   approved all read "Being planned"/"Wordt gepland", contacting = "Locking it
   in", confirmed = "Locked in"/"Geregeld", no_availability = "Fully booked".
   `admin.state.*` = the REAL machine states (Ops console only). Never leak
   ops language ("Awaiting approval") to customer surfaces, and never collapse
   states in the admin queue — it needs to see what requires action.
   ⚠️ The ops namespace is `admin.state`, NOT `admin.status` — `admin.status`
   is the pre-existing table-header STRING, and a same-named object next to it
   is a duplicate JSON key (last one wins, whole sub-tree silently dropped,
   raw keys render). `check-i18n.mjs` now has a DUPLICATE failure class that
   scans the raw locale text and fails the gate on exactly this.
   (f) ⚠️ **Local dev never records Stripe charges.** With real test keys,
   checkout runs on Stripe's hosted page but the `billing_ledger` charge row
   is written ONLY by the `checkout.session.completed` webhook — which cannot
   reach localhost (and `STRIPE_WEBHOOK_SECRET` is empty in services/api/.env).
   Fulfilment is unaffected (the match task dispatches at booking CREATION,
   not at payment), but admin refunds 404 `no_charge_found` for such bookings.
   To test the money path locally: `stripe listen --forward-to
   localhost:8080/billing/webhook` and put the printed `whsec_…` in
   `STRIPE_WEBHOOK_SECRET`. Verify payments server-side via Stripe's API
   (sessions list), not via the ledger.

11. **Shipped 2026-07-08 (partner experiences + admin ops clarity):**
   (a) **Every partner experience scores the five taste-quiz axes.** Activities
   keep `axis_scores` JSONB (keys UNprefixed: `active_calm`, …); restaurants
   gained the missing three REAL columns (`axis_active_calm`,
   `axis_handson_spectator`, `axis_heady_sensory` — migration in schema.sql,
   default 0 = neutral = old behaviour) and the worker's restaurant
   `entityAxes` now carries all five. The Partners tab forms (activity AND
   restaurant) render 5 sliders flanked by the SAME quiz pole labels
   (`onboarding.<axis>.poleL/R`; -1 = left pole) — never invent new pole
   wording, reuse those keys. ActivityForm also collects `categories`
   (comma input → weight 0.8): an activity without categories is invisible
   to chosen-category matching and the browse lanes.
   ⚠️ **chosen_category is a HARD filter** (operator rule, same day): in the
   worker's handleMatch, a picked activity category / cuisine excludes every
   entity that doesn't carry it (activity_has_category / restaurant food
   types); NULL = "surprise me" = full pool. The category weight only shapes
   ranking WITHIN the filtered pool — never lets an off-category venue in.
   (b) **Admin queue shows composition, not just "single".** GET
   /admin/bookings returns `theme_name` + `slots[{slot_type,
   chosen_category}]` (LATERAL json_agg); the UI renders `BookingComposition`
   tags ("Theme · X" or "Activity · Creative"/"Restaurant · Surprise",
   testid `booking-composition`) in the queue and the detail header. The
   unused `top_candidate_*` fields were dropped from the queue response.
   (c) ⚠️ **pg returns BIGINT as strings — coerce at the API boundary, not in
   the client.** The Ops "Attach" button silently did nothing: candidates'
   `entity_id` (BIGINT) round-tripped as a string, the attach route required
   `typeof === "number"` → 422, and the mutation had no onError. Fixed by
   Number()-mapping candidates/slots in admin.ts responses, accepting numeric
   strings in the attach route, and surfacing attach errors in the panel.
   Every new admin endpoint returning SERIAL/BIGINT ids must Number() them.
   (d) **Approve now notifies the couple** (operator-approved): the worker's
   orchestrate `approved → contacting` transition enqueues ONE WhatsApp
   (`whatsapp_messages` step_key `booking_approved`, template
   `user_booking_approved`, NOT EXISTS-idempotent). Governance: new
   `booking_approved` trigger + allowlist row in
   `packages/shared/src/messaging-policy.ts` — any new automated send needs
   the same trio (trigger + allowlist row + template) and operator sign-off.
   Locally the capture transport records it (visible in the booking's
   "Messages (WhatsApp preview)" panel); nothing actually sends.
   (e) Queue/detail dates render via `formatBookingDate` (short human date,
   locale-aware) — don't print raw ISO timestamps in the Ops console.

12. **Shipped 2026-07-08 late (games/flows wired + conversations merged):**
   (a) ⚠️ Two bugs killed the "booking confirmed" WhatsApp: partner-confirm
   enqueued it scheduled for the booking EVENING, and the dispatch sweep
   skipped body-NULL rows forever. Now: enqueue `scheduled_for = now()`,
   and dispatch RENDERS template-only rows at send time (renderTemplate from
   template_id + booking lang/date) and backfills `body = COALESCE(body,…)`.
   Never insert whatsapp_messages rows assuming someone else renders them —
   dispatch is the renderer of last resort.
   (b) **Conversations tab = merged two-way threads.** GET /admin/conversations
   returns one row per couple (outbound whatsapp_messages ⋈ users + inbound
   conversations, keyed `p:<phone>`/`u:<userId>`); GET
   /admin/conversations/thread?userId=&phone= returns both directions sorted,
   outbound rows carry step_key/bookingId. Replying still requires an inbound
   thread (24h window anchored on the couple's message) — outbound-only
   threads are read-only (`admin.conversations.noReplyChannel`).
   (c) **The NOVA-299 flow engine is now WIRED.** booking_confirmed flows
   start on BOTH confirm paths (partner accept + admin send-confirmation →
   api `startConfirmedFlows` in routes/flows.ts) AND the worker legacy
   auto-confirm (`startBookingConfirmedFlows`). The WhatsApp inbound webhook
   advances the newest active flow state by from_phone via worker
   /tasks/flow/advance. Every flow-node send is logged to whatsapp_messages
   (step_key `flow:<flow name>`, sent_at set → dispatch never re-sends).
   (d) **Admin Games tab** (`ui/GamesTab`, `/admin/flows` CRUD in
   routes/flows.ts): authors think in step numbers — the API maps
   stepOrder-based nextRules onto node UUIDs. ⚠️ Node edits NEVER update
   rows: PATCH with `nodes` creates a NEW flow version and deactivates the
   old (append-only §24.2; in-flight whatsapp_flow_state keeps old nodes).
   Adhoc start: POST /admin/flows/:id/start {bookingId} (admin action
   `start_flow`; automated starts ride allowlist row `flow_booking_confirmed`).
   (e) Seeded game **'Couple challenge'** (schema.sql, fixed UUIDs
   `a11ce000-…cc01..04`, trigger booking_confirmed): buttons offer (cc_yes/
   cc_no) → challenge or polite close. The pattern for every new game:
   first node = opt-in buttons, progression reply-gated.
   (f) **Flows v2 (2026-07-09,
   docs/superpowers/specs/2026-07-09-conversation-flows-and-games-design.md):**
   the day-of sequence is now FLOW-DRIVEN. `whatsapp_flows.kind` = game |
   dayof_custom (exactly ONE active — partial unique index) | dayof_theme
   (per themed_experiences); `family_id` groups append-only versions (played-
   before checks, analytics and media aggregate per FAMILY, never per
   version — versioning copies family + game_profiles forward). Day-of nodes
   anchor to typed segments (reveal/before_first/during_activity/between/
   during_restaurant/…, `dayof/flowSequence.ts` resolves them onto the
   booking's real timeline via the shared `computeAnchors`); segments a
   booking lacks are skipped, so ONE custom template serves 1- and 2-leg
   bookings. The sweep renders `{{token}}` placeholders + surprise-guardrail
   per node; no active flow → legacy builder fallback. **Games are matched**
   (`gameMatcher.ts`): hard filters (timing tag, never-played family,
   venue-attached only at its venue) → attached wins outright → else
   0.50·axisAlignment + 0.25·priority/10 + 0.25·feedback (½ engagement from
   flow_state accepted/completed, ½ inherited evening rating; both gated ≥2
   samples, neutral 0.5 below). Picks/skips recorded once per (booking,node)
   in `game_slot_picks`. **Feedback asks are reply-CHAINED** (one at a time,
   activity→restaurant→overall) and bare 1–5 replies are captured via worker
   `/tasks/feedback/capture` into reviews/experience_review BEFORE the flow
   engine sees the digit.
   (g) **Flows v2 Phases 3–4:** node media (image/PNG/MP4 — GIFs travel AS
   MP4, WhatsApp has no GIF type) uploads via POST /admin/media → adapter in
   `api/lib/mediaStorage.ts` (local disk dev, Firebase Storage when
   FIREBASE_STORAGE_BUCKET is set, path {env}/whatsapp/flow-assets/{yyyy-mm});
   sha256 dedupe; WhatsApp caps 5MB/16MB at upload. media_url/media_mime ride
   whatsapp_messages; buttons win over media in one message; pre-reveal media
   without the spoiler-safe attestation is dropped (flow-engine path,
   reveal_step 0). The Games tab is now the FLOWS surface: day-of templates +
   theme flows render as segment swim-lanes (segment select + "+min" offset
   per block, game_slot blocks matched|pinned), theme flows are created from
   the taxonomy picker, games keep the flat editor + matching profile.
   (g2) **Venue images as a flow variable (NOVA-315, 2026-07-13):** activities/
   restaurants/partners gain `image_asset_id`+`image_url` (admin-uploaded via the
   same POST /admin/media, edited in the Partner-tab forms). A flow node's
   `media_source` ('first_venue'|'second_venue'|'next_venue') is the structural
   TWIN of `directions_target`: resolved per booking in the day-of SWEEP
   (`app.ts`) to the matched venue's `image_url` and sent as a WhatsApp image
   (dynamic wins over a static `media_asset_id`; empty-image → text or skip; same
   spoiler gate). Reply-engine leaves it alone (day-of only, like directions). The
   4 custom-shape templates are seeded with a venue-photo step + an OWNED
   placeholder (`/placeholders/venue-photo.svg`); the landing `PhoneChat` shows a
   placeholder image bubble. NO licensed/stock imagery is shipped — real photos are
   admin-uploaded. GameEditor exposes a "Venue photo" select on day-of message nodes.
   (h) **Flows v2 traps (hard-won):**
   - Partial unique index `uq_one_active_dayof_custom` = ONE active custom
     template. Re-versioning MUST deactivate the old flow BEFORE inserting
     the new one inside the same transaction (flows.ts does this) or the
     index collides mid-tx. POST maps that collision to 409
     `custom_template_already_active`.
   - Everything about a game keys on `family_id`, never the flow id:
     played-before, engagement/rating aggregates, pinned slots, media.
     Any new re-version path MUST inherit family_id and copy game_profiles
     forward, or edited games silently re-match as "new".
   - `bookings.dayof_plan` (facts/game-offer knobs) is SUPERSEDED whenever
     an active day-of flow exists — the sweep ignores it entirely on the
     flow path. It only drives the legacy fallback (no active template).
     Don't "fix" per-booking plan edits that have no effect; that's why.
   - Feedback asks go out ONE at a time (chained on replies). Never insert
     all three at once — a bare "1-5" reply becomes ambiguous again.
   - Worker vitest enforces a 75% BRANCH coverage threshold via
     `pnpm verify` (test:coverage). New defensive branches need tests or
     the gate fails even though `pnpm -r test` is green — that mismatch is
     the tell. Delete unreachable branches instead of testing them.
   - Spec + plans: docs/superpowers/specs/2026-07-09-conversation-flows-
     and-games-design.md, docs/superpowers/plans/2026-07-09-flows-games-
     phase{1-2,3-4}.md. Deferred polish: drag-drop canvas, media library
     browser.
   (i) **2026-07-10 review hardening (PR #31) — traps:**
   - Inbound WhatsApp phones are normalized to E.164-with-'+' ONCE at the
     webhook boundary (`normalizeWaPhone`, webhooks.ts) — Meta sends bare
     digits, everything downstream (users.phone, flow_state.from_phone,
     feedback capture, thread merging) matches exact strings. Never compare
     raw `msg.from`; write webhook tests with realistic bare-digit `from`.
   - `booking_slots_active_entity_uniq` is on (slot_type, matched_entity_id):
     activity N + restaurant N is LEGAL (ids come from different sequences).
     Same constraint name as the old single-column version — don't "restore" it.
   - Day-of sweep idempotency = ONE step_key preload per booking into a Set
     (`existingSteps`) — new materialisation paths must check/add to that
     Set, not issue per-node COUNT queries (that N+1 was removed).
   - Browse cache key deliberately EXCLUDES cursor/limit: the SQL fetches the
     full venue set and the route slices per page. Re-adding pagination to
     the key silently turns every next page into a full-scan cache miss.
   - Bundle trap: a bare dynamic `import("firebase/firestore")` defeats
     tree-shaking (+168 kB raw). Firestore loads ONLY via lib/firestoreClient.ts
     (static named imports inside the lazy chunk; vendor-firestore in vite
     manualChunks) and must stay out of the eager lib/firebase.ts.
   - Tailwind: the brand preset has NO `violet` color — shadeless
     bg/text/border/ring-violet are silent no-ops. Use `periwinkle` (solid) or
     default violet-NN shades (alpha); brand-token colors don't support `/NN`
     alpha modifiers (no <alpha-value> in the preset).
   - GamesTab `toEditorNodes`/`toPayloadNodes` are exported with a round-trip
     test (GamesTab.roundtrip.test.tsx) — change the payload shape there and
     in that test together.
   - Review claim verified FALSE (don't "re-fix"): feedback asks do NOT run
     forever on completed bookings — `completed` is excluded from the sweep
     scan, so gating `enqueueFeedbackAsks` on experience_review would only
     suppress slot-asks for couples who reviewed in-app.
   (j) **2026-07-10 voice/tone + Maps + demo-sim traps:**
   - Customer copy rules (operator): NO em/en dashes and NO raw YYYY-MM-DD
     dates in any customer-facing text (WhatsApp templates, flow nodes, game
     content, venue fun_facts, emails). `formatBookingDate()` renders human
     dates; `templates.test.ts` scans every rendered template for dashes —
     it will fail your PR if you reintroduce one. Canon: docs/brand/VOICE-AND-TONE.md.
   - Google Maps directions need NO API key: `mapsDirectionsUrl(address)`
     (worker templates.ts) builds a universal maps.google.com/dir link. Flow
     nodes get it via `{{first_venue_maps_url}}` / `{{next_venue_maps_url}}`.
   - Worker task `asOf` (dayof/dispatch) is Zod `.datetime()` — UTC 'Z' ONLY;
     "+02:00" offsets are rejected with 422.
   - Webhook sims: `provider_message_id` is globally UNIQUE — a reused wamid
     is silently skipped (idempotency guard) and NOTHING routes. Mint fresh
     ids per run. Rating replies need ~2s spacing: the chained next-ask is
     fire-and-forget, and `feedback/capture` only matches SENT asks.
   - `advanceActiveFlow` targets the LATEST active flow run for the phone —
     in simulations, reply to each game right after its slot starts, before
     the next sweep starts another game.
   - PR-stacking trap (how PR #31 got lost): a stacked PR whose base branch
     already merged does NOT auto-retarget unless the base branch was deleted.
     Check `gh pr view N --json baseRefName` before merging stacked PRs.

   (k) **2026-07-11 comm-flow rebuild (branch feat/comm-flows-tab; plan:
   docs/superpowers/plans/2026-07-11-comm-flow-canvas-plan.md). Describes the
   FINAL state — several earlier-in-the-branch designs were superseded, noted
   inline so you don't resurrect them:**

   - **Comm flows tab has two SUB-tabs (FlowsTab.tsx): Custom + Theme.** The
     Games tab is kind='game' only. (Superseded: the earlier single
     family-grouped list and the `groupByFamily` helper are gone.)

   - **Custom = FOUR shape-keyed templates, NOT one-serves-all.** Column
     `whatsapp_flows.custom_shape` ∈ {activity, restaurant, activity_restaurant,
     restaurant_activity}; partial unique index `uq_one_active_dayof_custom_shape`
     = one active template PER shape (replaced `uq_one_active_dayof_custom`; the
     409 handler + tests key off the NEW name). The worker computes each
     booking's shape with `customShapeForLegs(orderedLegs)` (sequence.ts) and
     selects the matching active dayof_custom template STRICTLY — no fallback,
     so a shape with no authored template gets NO custom flow. FlowCreate
     requires `customShape` for dayof_custom. (Superseded: the segment-skipping
     "one template serves 1- and 2-leg" model — the resolver still skips absent
     segments, but selection is now per-shape.)

   - **Day-of editor is a node+edge canvas, NOT segment lanes.** Vertical
     timeline of MILESTONE nodes (start + venue arrivals + wrap-up, from the
     booking) and COMPONENT nodes (message/buttons/game_slot/directions), joined
     by TRIGGER connectors carrying the timing. A component's segment is DERIVED
     from which BAND it sits in (BANDS/SEG_BAND in GamesTab.tsx) — there is NO
     per-node segment dropdown anymore. Timing chips compile "before/after the
     milestone anchor" + "+N after previous" into offset_min (editing a delay
     shifts later cards in the band). NL/EN toggle lives on each message
     FIELD's header (TokenTextarea), not the page header. No graph library —
     hand-rolled SVG/flexbox (bundle budget).
     - **Rendered as a CONNECTED diagram (matches the show_widget mockup).**
       Nodes stack FLUSH in a centered `max-w-3xl` column; each trigger is a
       centered pill with 1px connector stubs above and below, so
       milestone→trigger→component→trigger reads as one continuous vertical
       spine (verify: every card center and pill center share the same x). Nodes
       are colour-coded by type via `TYPE_ACCENT` (GamesTab.tsx): violet
       message, emerald game_slot, sky directions, gold milestones — surfaced as
       a dot LEGEND (`admin.flows.legend.*`), a per-node type CHIP, and a 4px
       left accent bar. Solid SVG arrows overlay button routing only. Colours
       are default-Tailwind (brand palette has no green/blue); only `amber-*` is
       lint-forbidden. (Superseded: the earlier left dashed-rail "spine" and
       left-aligned floating pills — the connecting lines were missing; do not
       reintroduce them.)

   - **Editable per-flow start time:** `whatsapp_flows.reveal_time` (HH:MM,
     nullable → MORNING_REVEAL_HOUR default). Threaded through
     computeAnchors/resolveFlowSequence; the first milestone is an editable
     clock. Zod `RevealTime`.

   - **Themed experiences now have full admin CRUD.** `themed_experiences`
     gained `description` + `active`. Endpoints (admin.ts): GET/POST/PATCH/DELETE
     `/admin/themes`; **DELETE = ARCHIVE (active=false)** — the no-DELETE rail
     (§24.2) + bookings.theme_id FK forbid removal (reversible via PATCH active).
     Inactive themes are excluded from /browse listings and their
     /browse/theme/:slug page 404s. The public theme page (TaxonPage
     ThemePresetPage) renders the admin `description` when set. Slug is
     immutable after create (keeps the URL stable). ThemesPanel.tsx = the UI;
     each theme's WhatsApp story is its dayof_theme flow (edit via GameEditor).
     Custom experiences keep category/food_type URLs and get NO page — unrelated
     to the comm flow.

   - {{token}} vocabulary is packages/shared/src/flow-tokens.ts — editor
     picker/validation, preview, AND worker renderer all import it. Adding a
     token = manifest entry + buildFlowBodyParams (worker dayof/tokenParams.ts).
     Unknown tokens and pre-reveal venue tokens BLOCK save in the editor.
   - offset_min is -120..600: negative = before the anchor, stricter
     author-time spoiler rule (SEGMENT_REVEALED_BEFORE_ANCHOR).
   - booking_slots.confirmed_time write path: PATCH
     /admin/bookings/:id/slots/:slotId/time (+ per-slot editor in booking
     detail). All "arrival at location N" timing reads it.
   - Travel: bookings.travel_mode gained 'bike'; transit gaps + {{travel_minutes}}
     tokens are haversine estimates (matching/geo.ts), clamped 5-45 min,
     fixed-gap fallback. POST /bookings now persists
     maxDistanceKm/travelMode/notes/accessibilityNeeds (were dropped).
   - Timezone: brusselsUtcOffset(date) is DST-aware — never reintroduce a
     fixed +02:00.
   - node type 'directions' (day-of only): caption + directions_target →
     whatsapp_messages.cta_url → dispatch sends interactive cta_url; flow-engine
     path skips the type.
   - Meta compliance is UNRESOLVED: business-initiated day-of sends need an
     approved opener template + 24h-window tracking before real sends — memo:
     docs/superpowers/specs/2026-07-11-meta-template-strategy-memo.md.

## Shipped 2026-07-22/23 (PRs #72–#81) — booking v2, audience comm-flows, browse + dashboard

- **Booking form v2** (/book): €-range budget labels; 17 half-hour start-time chips 14:00–22:00 (StartTimePref + EVENING_SLOT_WINDOWS widened, mirror invariant); max distance FIXED at 20 km (no slider); "Gelegenheid" archived from the funnel (backend dormant); required **audienceType** (couple/friends/colleagues, couple default) on bookings; required **home address** via Google Places (`AddressAutocomplete`, VITE_MAPS_API_KEY, BE-restricted, plain-input fallback) → PATCH /me/address before POST /bookings activates the 20 km filter. Pickers are searchable horizontal card rails; deep links `/book?theme=|category=|food=` preselect (plus localStorage pendingIntent).
- **Audience axis on comm flows**: `whatsapp_flows.audience_type` + `occasion_id` (stored-only, not a dispatch selector). Dispatch: exact audience > couple fallback, theme > custom — one SELECT, every booking always dispatches. Unique active flow per (audience × custom_shape) + NEW equivalent theme guard. Builder: audience tabs on Custom AND Thema sub-tabs; Gelegenheid dropdown in the flow editor. Audience immutable across flow versions (like kind).
- **/browse redesign**: title "Zoek jouw favoriete ervaring" (no 'avond' copy); ONE-row chip rail (kind chips w/ icons · € chips · pinned 📍 Antwerpen); occasion filter archived; swim lanes via shared Lane: Populair (taxa ranked by hidden-venue count) + Nieuw (newest themes) + per-kind lanes.
- **/home dashboard** (logged-in): upcoming hero with countdown (days; hours+minutes inside 48h of startTimePref), suggestions lane fallback; stats strip incl. **taste archetype** (`apps/web/src/lib/archetype.ts` — pure client mapping of the 5 quiz axes, +1 = FIRST word of each axis name); past-experience memory cards (stars from rating join) → **story page** `/bookings/:id/story`; "Verras me opnieuw" rebook chips; gift CTA. Discovery lanes left /home for /browse.
- **Story endpoint** `GET /bookings/:id/story`: 409 until status='completed' (THE reveal gate — venue names only leave the API post-completion, operator decision), then venues + WhatsApp thread (outbound by booking_id; inbound stitched by digits-only phone match over a 30h day window) + review.
- **Notification bell**: `GET /me/notifications` reads the user's SENT push_messages (outbox IS the feed, no new table); unread = localStorage last-seen; foreground FCM refreshes live.
- API additions: GET /bookings += rating/startTimePref/themeSlug/slots; /me/profile += memberSince, stats.venuesVisited, homeAddress/homeLat/homeLng; PATCH /me/address (separate route — PATCH /me rewrites all 5 profile columns).
- Prod migrations APPLIED: `2026-07-22-booking-audience.sql`, `2026-07-22-flow-audience-occasion.sql`.
- CSP (apps/web/index.html) script-src includes maps.googleapis.com — without it Places silently falls back to a plain input.
- NEXT (spec'd, not built): `docs/superpowers/specs/2026-07-23-gift-budget-profile-design.md` — 4-tier budget remap (old 1,2→1 · 3→2 · 4→3 · 5→4), browse kind-filter-within-lanes, profile overhaul (avatar, purchases, restrictions audit), gift = the 3 SERVICE_FEE products (single €3.99 / multi €4.99 / themed €5.99; fix the 5.9 typo).

## Shipped 2026-07-23 (PRs #82–#83) — 4-tier budget, browse filter fix, profile overhaul

- **Budget/price tiers are 1–4 app-wide** (spec G2, PR #82): bands € 0–25 · €€ 25–50 · €€€ 50–100 · €€€€ 100+ p.p. (activities AND restaurants). Validation max 4 in shared schemas (BookingCreate/BrowseQuery/VenueUpsert) + voucher route; 4 €-pills on /book (`book.budget1..4`, tier-5 i18n keys deleted); 4 gift tiles; admin bound 1–4. **Prod data REMAPPED** via `migrations/2026-07-23-budget-4tier.sql` (applied 2026-07-23): DO-free idempotent remap guarded on the absence of the named `*_1_4` CHECKs it adds — that guard pattern is how a data-UPDATE survives the schema.sql double-apply contract. Worker ±1 gate and browse `price_tier <=` untouched.
- **Browse kind chips filter WITHIN lanes** (spec G1, PR #82): themed evenings count as BOTH activity and restaurant (they contain both) — theme lanes survive either kind chip; Thema's chip narrows to themes only; € chips removed from /browse (the `budgetTier` query param stays server-side).
- **Profile overhaul** (spec G3, PR #83): removed stats/referral/interests/Woonplaats/Supporter punten (the `city` value stays in the header form STATE — PATCH /me rewrites all five columns, omitting it would wipe stored data). Added: **avatar upload** `POST /me/avatar` (raw JPG/PNG ≤5 MB → `<env>/avatars/<uuid>.<ext>` through the MediaStorage adapter's new folder param; `users.avatar_url` migration APPLIED to prod 2026-07-23; avatarUrl on GET /me + /me/profile; navbar + profile render it, initials fallback); **archetype badge** + "Doe de quiz opnieuw" → `/onboarding?step=taste-redo` (quiz-only mode: PATCHes /me/taste-profile, never re-records consent, never POSTs /quiz — same mode mechanism as ?step=consent/phone); **restriction vocabularies moved to `packages/shared/src/restrictions.ts`** (PHOBIA/PHYSICAL/FOOD_RESTRICTION_OPTIONS + VENUE_ACCESSIBILITY_FLAGS + RESTRICTION_TO_VENUE_FLAG) with new slugs (fish/egg/soy/sesame, pescatarian/no_alcohol, animals/needles_blood, pregnancy/hearing_impaired/vision_impaired); profile fears/physical reach matching as a **SOFT `accessibility-matched` rationale tag only** (hard gate stays booking-form `accessibility_needs` — the catalog is untagged, hard-gating would empty matches); admin partner forms have vocabulary checkboxes that preserve free-text tags; `GET /me/purchases` (vouchers ∪ billing_ledger, both arms uid-scoped); Profielsterkte = 4×25 actionable chips (foto · smaakquiz · restricties · telefoon); legal links (T&C /terms, FAQ /#faq anchor, mailto hello@).
- Prod migrations APPLIED 2026-07-23 (guarded runner, deploy-first-then-migrate for the remap; avatar column BEFORE the #83 deploy — new GET /me selects it and 500s without it): `2026-07-23-budget-4tier.sql`, `2026-07-23-avatar-url.sql`.
- NEXT (spec'd, not built): **G4** — gift = exactly three products at SERVICE_FEE prices (€3.99/4.99/5.99, fix `SERVICE_FEE_EUR.themed` 5.9→5.99), `vouchers.booking_type` migration, type-aware redemption deep links; delete `VOUCHER_AMOUNTS_EUR`.

## Shipped 2026-07-23 (PRs #84–#87) — comms always-send, booking city+language, landing 3 steps

Spec: `docs/superpowers/specs/2026-07-23-comms-city-landing-stripe-design.md` (H1–H5). MERGED + DEPLOYED to prod 2026-07-23 evening (bundle-verified; booking-city migration applied by operator BEFORE the deploy). NOTE: #85/#86 were merged before GitHub retargeted their stacked bases, so their content reached develop via catch-up **PR #87** — when merging stacked PRs, merge ONE at a time and wait for the next PR's base to show `develop`.

- **PR #84** (e2e CI debt): the LAST two of the 19 CI e2e failures were assertions the earlier fixes *unmasked*: onboarding-quiz asserted `doodle-stage` but the quiz defaults to the meme **`gif-stage`** since 2026-07-18 (`doodle-stage` only under `?variant=doodle`); the mystery slot-kind guard grepped ALL `slot-card` radios and raced the category rail ("Surprise me") — now scoped to the "Slot type" radiogroup.
- **PR #85 (H1)**: **day-of WhatsApp sequence is transactional — ALWAYS sent.** The `whatsappEnabled` gate (worker app.ts, plus its `user_channel_prefs` lookup and the game-slot guard) is REMOVED; the pref column stays (append-only) and `PATCH /me/consent` still accepts `whatsappEnabled` for compat, but nothing reads it in the worker and nothing user-facing writes it. Profile Communicatievoorkeuren = exactly 3 toggles: marketing (News from Novel — email & WhatsApp, one toggle), advertising (repurposed copy: offers via partners/ads), push. Test pins the rule: full sequence enqueues with `whatsapp_enabled=false`.
- **PR #86 (H2+H3)**: `bookings.city TEXT NOT NULL DEFAULT 'antwerp'` (additive; zod `BookingCreate.city` enum `["antwerp"]` is the write guard — widen it at city #2). **Prod follow-up: apply `migrations/2026-07-23-booking-city.sql` after merge** (guarded runner; safe before or after deploy). /book gained the Antwerp city card (first field, preselected sole option) + **experience-language chips** (`lang-chip-nl|en`, default = UI locale) — language needed NO migration, `BookingCreate.language` existed and the form silently sent the locale; the picker just makes the state explicit. Landing "Hoe werkt het?" = 3 steps (`landing.step1..3` + `stepBody1..3`, step4 keys deleted); palette-guard pins `#how .bg-novel-01` count at **3**.
- **H4 BUILT (branch `feat/h4-essentials-24h`, PR pending)** — T-24h essentials: `dress_code`/`essentials_nl`/`essentials_en`/`min_age` on activities+restaurants (`migrations/2026-07-23-venue-essentials.sql` — NOT yet applied to prod; apply BEFORE deploying, the admin detail SELECTs name the columns); admin forms carry the 4 fields; pure composer `services/worker/src/dayof/essentials.ts` (venue-anonymous ordinals, language-matched with cross-fallback, strictest min_age across the route, reassurance line ONLY on full accessibility coverage, generic fallback while the catalog is empty); sweep pass in `/tasks/dayof` fires when `status='confirmed' && start-24h <= now < start`, writes email_messages + push_messages DIRECTLY from the worker (same column shapes as the API's marketing-enqueue) with `essentials24:*` dedupe_keys (UNIQUE + ON CONFLICT = fire-once, sweep downtime delays but never duplicates); policy rows `user_essentials_24h_push/_email`; **NO whatsapp allowlist row on purpose** — T-24h sits outside Meta's 24h service window, the variant waits for an approved utility template and the missing row IS the guard.
- **H5+G4 BUILT (branch `feat/h5-g4-stripe-gift`, stacked on H4, PR pending)** — `SERVICE_FEE_EUR.themed` 5.9→5.99; Stripe catalog: 3 Products/Prices with lookup_keys `novel_fee_single|multi|themed` created ONLY by `services/api/src/scripts/stripe-setup.ts` (idempotent, amount-change creates successor price with transfer_lookup_key; **ops: run once per env test+live** — `npx tsx services/api/src/scripts/stripe-setup.ts`); API resolves the keys at boot and checkouts use price refs with inline price_data fallback (catalog NEVER blocks checkout); gift = the same 3 products (`vouchers.booking_type` migration `2026-07-23-voucher-booking-type.sql`, budget_tier now nullable, legacy tiers backfilled 1→single 2→multi 3-4→themed; `VOUCHER_AMOUNTS_EUR` DELETED); GiftPage sells the 3 products at fee prices; redemption deep link `/book?type=single|multi|themed` (fixes the DEAD `/quiz?budgetTier=` target — /quiz was removed 2026-07-07); BookingPage seeds shape from `?type=`.
- NEXT: nothing — the 2026-07-23 spec train (G1-G4, H1-H5) is fully built.


## Booking journey — built + proven end to end (2026-07-06)
Spec `docs/superpowers/specs/2026-07-05-e2e-booking-journey-design.md` (D1–D9), all landed:
- **Public discovery** (superseded 2026-07-08 — see gotcha 9f): `/browse` + taxon pages
  need no auth (`optionalAuth` middleware — guests get neutral personalisation). A taxon
  page CTA parks the pick only (`novel.pendingIntent = { kind, value }`,
  `apps/web/src/lib/pendingIntent.ts`); it survives signup+onboarding → `/book` preloaded
  (seeded slot or preselected preset). The old detail-page scope chooser is gone;
  `preferredEntity` pinning (`breakdown.pinned`) remains for theme presets server-side.
- **Fulfilment:** partner accepts are per-slot (booking `confirmed` only when the last open
  slot confirms; the accepting partner's other tokens are voided). `POST /tasks/escalate`
  (env `PARTNER_CONFIRM_TIMEOUT_MS`, default 24h) times out silent partners → next ranked
  candidate; declines escalate too; exhaustion → `no_availability`. Auto user-confirmation
  email on `confirmed` (idempotent via `email_outbox`). Escalate/accept skip entities held
  by another active booking (`booking_slots_active_entity_uniq`). ⚠️ Open product decision:
  that index locks a venue to ONE active booking globally, even completed ones — needs
  per-date scoping before real inventory grows.
- **Day-of:** legs ordered by `booking_slots.confirmed_time` (restaurant-first works);
  admin-editable JSONB `bookings.dayof_plan` (facts before / game offer after, per leg,
  cap 3); offsets compressible (`DAYOF_OFFSETS_COMPRESSED=1`).
- **Test mode:** `E2E_TEST_MODE=1` (hard-refused in production; docs/PROJECT-GUIDE.md §Test
  mode) → same-day + any-weekday bookings, 30s partner window, compressed day-of offsets,
  forced capture transports (`MAIL_TRANSPORT=capture` → `email_outbox` rows;
  `WHATSAPP_TRANSPORT=capture` → `sent_at` without network), and the `Bearer e2e-uid:<uid>`
  auth bypass (admin via `ADMIN_UIDS`).
- **The acceptance gate:** `pnpm --filter @novel/web journey` boots api :8091 / worker
  :8092 / vite :4173 against the podman `novel-db` Postgres and drives the WHOLE journey
  (guest browse → … → `completed`) in `apps/web/e2e/full-journey.spec.ts` (skipped unless
  `E2E_JOURNEY=1`, so `pnpm verify` is unaffected). Runbook: `docs/e2e-journey-runbook.md`.
  Run it after touching booking/fulfilment/day-of code — it catches what mocked unit tests
  can't (see gotcha 11).
- **Admin panel:** `http://localhost:5173/admin` (full stack up; signed-in uid must be in
  `services/api/.env` `ADMIN_UIDS` — checked via `GET /admin/check`).
- **Admin "view as user" (read-only impersonation, NOVA-314):** a bottom-left `ImpersonationBar`
  (`apps/web/src/impersonation/`, admin-only) lets an admin search a user and browse the app AS them,
  strictly READ-ONLY. Mechanism: the web client adds header `X-Impersonate-User-Id: <user_id>` on
  data-plane requests; `applyImpersonation` in `services/api/src/routes/middleware.ts` (called from
  `requireAuth` + `optionalAuth`) honors it ONLY when the real caller ∈ `ADMIN_UIDS`, ONLY on
  GET/HEAD/OPTIONS (any mutation → `403 impersonation_read_only`), and only for a non-admin,
  non-anonymized target — then swaps `req.uid`/email/name to the target (no per-route change;
  routes already key off `firebase_uid`). Target search reuses `GET /admin/users?q=`; every start/stop
  is audited to `admin_impersonation_log` via `POST /admin/impersonation/log`. sessionStorage-persisted;
  control-plane calls opt out of the header with `api.*(…, {asAdmin:true})` (so the bar's own
  `/admin/check` stays 200 while impersonating). Ships to prod as-is — relies only on `ADMIN_UIDS`, no config.


---

## How autonomy worked (ARCHIVED — paperclip is disabled, do not run these)

> Moved out of CLAUDE.md 2026-08-06. The paperclip agent company is retired and its drivers
> must never be run (see the ⛔ notice at the top of CLAUDE.md). Kept for archaeology only.

Paperclip's own heartbeat dispatch is unreliable on this crash-recovered instance
(watchdog re-blocks issues), so agents are driven by **local scripts** (PRD §17's
sanctioned "local scheduler" alternative). The board (issues, agents, comments)
stays updated as a view.

- **`orchestrator.mjs`** — the loop, and the **single driver** (PRD §17). When it
  runs, the Paperclip builder *agents* are PAUSED so they don't double-dispatch;
  the orchestrator spawns builders directly and updates the board via the API
  (agents show "paused" in the UI but issues still move + get built). Each cycle:
  `ceo-inspect` (periodically), `ceo-plan` (periodically), **unblock**, build all `todo`,
  then **verify** — a loop-level `pnpm verify` on the combined tree that files a *critical*
  regression ticket if red (catches cross-issue breakage the per-builder verify misses).
  `getIssues` fetches with a server-side status filter (`?status=todo,in_progress,blocked`)
  so real work is never truncated out of the window by the ~hundreds of cancelled issues.
  It also **auto-cancels watchdog noise** (`Review productivity for NOVA-x`, ~5/min) and
  **builds high-priority tickets first**. Edits to the `.mjs` drivers need an orchestrator
  restart; ceo-inspect/ceo-plan/autonomy are spawned fresh each cycle (live without restart).
- **`ceo-inspect.mjs`** — CEO *discovers* problems by actually testing the live app
  (headless render probe of :5173 + build + API) **and screenshots it each cycle**
  (`paperclip/design-shots/`, gitignored) + a color/section fingerprint, critiquing the
  look vs the design target — files both stability AND design-polish fix tickets.
- **`ceo-plan.mjs [N]`** — CEO *invents* N improvement tickets from the spec + board.
- **`autonomy.mjs [NOVA-x …]`** — runs builders **serially** (file lock
  `paperclip/.build.lock`), each: `claude` edits files → `pnpm verify` → mirrors to board.
- **`builder.mjs`** — the build engine (one issue via `BUILDER_ISSUE_JSON`).

**Efficiency guards (2026-07-02, after a token-waste review).** (1) **Spend-limit
circuit breaker** — if any Claude call returns a spend/rate-limit error, the orchestrator
writes `PAUSED` and STOPS instead of spinning every 60s (the logs had 117 wasted
spend-limit calls). Raise the limit + delete `PAUSED` to resume. (2) **ceo-inspect noise
filter** — only files a "browser error" ticket for a REAL app error (uncaught JS / React
error / chunk-load fail / 4xx-5xx resource); Chrome's own `WARNING:`/internal logs (the
`external_registry_loader … Access is denied` flood, NOVA-38xx) are skipped. (3) **Robust
unblock parse** — the CEO unblock step tolerates prose/fences and LOGS the raw output on
failure (was silently "skipping", so blocked tickets never cleared). (4) **Per-ticket
commit** — `builder.mjs` commits each ticket's slice locally on green (`feat(NOVA-x): …`,
paperclip/ excluded) so work is delivered + can't be lost; it still NEVER pushes (human
merges). (5) **Money/security review gate** — a change touching billing/stripe/ledger/
messaging-policy/auth/consent gets a loud `🔒 NEEDS HUMAN REVIEW` comment + high priority;
passing tests alone don't clear it (the Stripe double-charge passed a test asserting the bug).

**Blocked items are auto-resolved.** The CEO classifies each blocked ticket:
`retry` → reset to `todo` (+reassign) so a builder takes it; `needs-human` →
comments **NEEDS HUMAN: <reason>** and leaves it for you. Up to 2 auto-retries,
then it escalates.


