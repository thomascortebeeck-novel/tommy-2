# Partner discovery & extraction pipeline

> Split out of CLAUDE.md 2026-08-06. Read when touching partner discovery,
> venue extraction, or the admin discovery surface.

## Partner discovery & extraction pipeline (2026-07-26 → 2026-08-06) — LIVE IN PROD

Two-stage, admin-gated way to grow the catalog. **Discovery** (finds new venues) →
admin approve → **Extraction** (fills every field + AI axis scores) → admin review →
**Publish** (creates real partner+restaurant/activity rows). Both stages are agentic
**Claude skills**, not worker code.

- **Data:** `venue_suggestions` queue table (status lifecycle `suggested→approved→
  extracting→needs_review→published` +rejected/archived; `assertSuggestionTransition` in
  `@novel/shared/suggestion-status`). `partners.booking_channel` (`api|web_widget|email|
  phone|walk_in`) + `booking_channel_details` JSONB (`{provider,bookingUrl,…}`). Extract
  payload contract = `@novel/shared/venue-extraction` (`VenueExtraction` incl.
  `groupSize`, `bookingLeadTime`, `availability`). Migrations `2026-07-26-venue-suggestions.sql`.
- **API:** `services/api/src/routes/suggestions.ts` — `POST/GET/GET:id/PATCH
  /admin/suggestions` + `POST /admin/suggestions/:id/publish` (composes partner+venue in
  one txn; requires `needs_review`). Booking fields wired into `partners.ts` CRUD.
- **Admin:** new **Discovery** tab (`apps/web/.../DiscoveryTab.tsx`): queue, approve/reject,
  manual-add (name/URL), **Extract now** (approved→extracting), review drawer (pre-filled
  forms, axis sliders w/ confidence, **Open booking page** link), Publish. `foodTypes` are
  **clickable chips** over the broad taxonomy. Queue table has an **Added** timestamp column
  (renders `created_at`). Phase-6 **Discover 10 restaurants/activities** buttons + recent-runs strip.
- **Skills:** `.claude/skills/partner-{discovery,extraction,booking-probe}/SKILL.md` (repo-scoped).

## Booking probe + partnership-first outreach (2026-08-07) — Phase 1 landed

Spec: [`../superpowers/specs/2026-08-06-partner-outreach-and-booking-probe-design.md`](../superpowers/specs/2026-08-06-partner-outreach-and-booking-probe-design.md).

**Why:** almost every discovered activity funnels into a prepaid "reserve" button, which
is unusable for a pay-on-location product. We have to email a human instead — and to
write that email we need the same facts the venue's own form would have collected.

- **`partner-booking-probe` skill** walks a venue's reservation funnel **read-only** and
  records what it demands. ⛔ **It must never submit** — a probe that submits creates real
  reservations for evenings nobody attends, silently, at scale.
- **`venue_suggestions.booking_profile`** (JSONB, contract `@novel/shared/booking-profile`)
  holds the result: provider, prepayment (type/amount/refundability/cancellation window),
  `requiredFields` (what the outreach email must carry), party-size range, lead time,
  availability surface, contact address **and where it was found**, confidence + URL trail.
  Distinct from `booking_channel_details`, which is a guess from widget presence.
- **`venue_suggestions.partnership_status`** (`@novel/shared/partnership-status`) —
  `unknown → pitching → agreed | declined | unreachable`. Advances **independently** of
  `status` (the extraction pipeline); they are separate lifecycles.
- 🔒 **Publish gate:** `POST /admin/suggestions/:id/publish` now 409s
  `partnership_not_agreed` unless `partnership_status = 'agreed'`. A self-service venue
  (widget/api **and** no prepayment, confidence ≥ 0.6) is set to `agreed` by the prober —
  there is nothing to negotiate. Everything else must clear the pitch first. **Do not
  weaken this**: it is what stops a guest being sent somewhere that wants cash at the door.
  A low-confidence probe fails safe to "needs a pitch".
- **`outreach_drafts`** stages auto-drafted partner emails. The SEND goes through the
  existing outbound path, so the allowlist check and message log stay in one place. A DB
  CHECK enforces `sent_by`+`sent_at` on any `sent` row, and a partial unique index allows
  only one live draft per (suggestion, kind) so a bulk send cannot double-dispatch.
- Migration `2026-08-07-partner-outreach.sql` (no `DO` blocks; verified idempotent and
  double-apply-safe on a throwaway PG). Columns registered in `schema-canary.ts`.

## Outreach queue (2026-08-07) — Phase 2 landed

- **`partner_pitch` is an ADMIN-ONLY ACTION, not an automated trigger** (operator
  2026-08-07: a pitch is marketing, since the venue is not a partner yet). It sits in
  `ADMIN_ONLY_ACTIONS` beside `audience_broadcast`, **not** in
  `AUTOMATED_MESSAGE_ALLOWLIST` — that list is transactional-only by a guarded invariant
  ("no automated marketing"), and putting it there turns the build red. Dispatch calls
  `assertAdminActionAllowed("partner_pitch")`.
- 🔒 **Marketing carries an opt-out obligation**, met by **`outreach_suppressions`**:
  checked at draft time AND again at send time, the copy always carries an explicit
  opt-out line, and "Do not contact" writes the address in permanently + marks the venue
  `declined`. `requiresMarketingConsent` is `false` because a VENUE has no
  `marketingOptIn` flag — suppression is the gate, not consent state.
- `partner_pitch_email` template (NL+EN) in `lib/marketing/email-templates.ts`.
- **`lib/outreach/draft-builder.ts`** — **pure**: no DB, no network, no send. Decides who
  gets a pitch (needs one, and reachable) and turns `booking_profile` into template params.
  `bookingRequestFacts()` maps the venue's own `requiredFields` onto booking data and
  returns anything we cannot supply as `unsupported`, so a gap is seen before dispatch
  rather than after a reply.
- **`routes/admin/outreach.ts`** — `POST /admin/outreach/draft` (auto-draft),
  `GET /admin/outreach` (queue), `POST /admin/outreach/dispatch` (**the send**),
  `PATCH /admin/outreach/:id` (reply/bounce/skip).
- 🔒 **Rails, do not weaken:** dispatch is admin-only and records `sent_by`;
  `assertOutboundAllowed` runs per message; the body is rendered from `params` so no
  free-form text can be supplied by a request; **max 25 per dispatch** (outreach shares
  the customer sending domain, so one click must not blast the queue); a venue with no
  address is written as a visible `skipped/no_email` row — that is the admin's one
  genuinely manual job and must not be silently dropped.
- Dispatch flips the venue to `partnership_status = 'pitching'`, which the publish gate
  reads — a venue mid-conversation cannot reach the catalog.

- **Admin UI:** `components/admin/OutreachTab.tsx` (its own Ops-console tab). Preview the
  exact rendered email, **Accept** it, then send one at a time or a ticked batch;
  **"Open in my email client"** (a `mailto:` from the preview route, so the human sends
  from their own mailbox and nothing leaves the API); and "Do not contact". ⚠️ **Selection
  starts EMPTY and there is no select-all** — with marketing mail the safe default is that
  a stray click sends nothing. Do not add one.
- 🔒 **Two-act approval (operator 2026-08-10).** `drafted → approved → sent`. Accepting
  judges the WORDS; sending judges the MOMENT. Enforced in three layers, all of which must
  stay: dispatch loads **only** `approved` rows (an unaccepted id comes back as
  `not_approved`, never silently dropped); a DB CHECK rejects a `sent` row lacking
  `approved_by`/`approved_at`; and the UI only offers Send on an accepted row.
  **Re-drafting resets `approved → drafted` and clears the approver** — the content
  changed, so the earlier acceptance no longer refers to what would be sent. The partial
  unique index covers `approved` too, or a re-draft would create a second dispatchable row.
  Migration `2026-08-10-outreach-approval.sql`.

- **Stale-pitch age-out** runs on `POST /admin/outreach/draft` (`OUTREACH_STALE_DAYS`,
  default 14): a pitch sent with no reply flips the venue `pitching → unreachable`.
  Without it a silent venue is stuck forever — never re-pitched (we do not re-pitch
  mid-conversation) and never publishable (the gate needs `agreed`). Done on the click
  rather than as a worker sweep because the whole loop is admin-paced; move it to `/tasks`
  if dispatch ever becomes automatic.
- **`partner-booking-agent` skill** drives a free booking widget end-to-end (operator
  2026-08-06 chose this over an admin-assisted deep link). Four rules, and the skill
  states the failure they exist for — a guest arriving to no table:
  (1) never a funnel that asks for money (`isAutoBookable`); (2) **never report `booked`
  without parsing a confirmation that names the submitted date and party size** —
  anything ambiguous is `uncertain` and escalates; (3) one attempt per (booking, venue),
  because a retry after an ambiguous attempt double-books; (4) `PARTNER_AUTOBOOK_ENABLED`
  kill switch + a canary mode that stops before the final submit.
- ⚠️ **The 24h no-reply fallback already existed** — `services/worker/src/handlers/escalate.ts`
  (`/tasks/escalate`) times out stale partner confirms, re-points the slot to the next
  ranked candidate, or moves the booking to `no_availability`. Do not rebuild it.

**Still to build:** the availability-check-before-outreach step for booking-time email
(auto-draft the next candidate after `OUTREACH_TIMEOUT_HOURS`), and `partner-booking-agent`.
⚠️ Sending stays **admin-triggered** throughout, and partner sends are template-only
(`messaging-policy.ts:203`) — never per-venue AI prose.
- **Operator rules (LOCKED):** food_types kept **BROAD** (region/style: asian,
  mediterranean… — fold narrow cuisines; map in `docs/design-reference/venue-flag-vocabulary.md`).
  **Restaurants score only 2 axes** (`lively_intimate`+`novelty_comfort`; other 3 neutral 0);
  activities score all 5. Activities must be **couples-bookable (party of 2, up to ~10 —
  booking gates by party size), short-notice, availability-known**; prepay is **flagged,
  not auto-rejected**; honor walk-in exceptions to advertised group minimums; Antwerp-city
  only (metro suburbs flagged).
- **Backfill data:** `pipeline-backfill/` — 41 restaurant + 9 activity extracted payloads
  (loader-ready), plus discovery candidates. Loader `pipeline-backfill/load-suggestions.mjs`
  (POST→PATCH→needs_review; normalizes food_types + bookingChannelDetails aliases; paged
  dedup). Fill steps in `pipeline-backfill/LOADING.md`. **Prod state 2026-08-06:** both
  migrations applied; **66 suggestions in prod** — 41 restaurant + 9 activity `needs_review`
  (loaded from `pipeline-backfill/` by **direct DB insert**, since the discovery service token
  is POST-only and can't PATCH the extracted payload) + 9 restaurant + 7 activity `suggested`
  (routine-discovered, await Approve→Extract→review→Publish).
- **Local dev without Docker (2026-07-27):** no docker/psql on the machine — use portable
  Postgres via `embedded-postgres` (`scratchpad/pg/start-pg.mjs`, PG18 UTF8 on :5432,
  `initdbFlags --encoding=UTF8 --locale=C`, persistent). API on :8080 with `E2E_TEST_MODE=1`,
  loader auth = `Bearer e2e-uid:<admin-uid>` (uid in `ADMIN_UIDS`). Web must set
  `VITE_API_BASE_URL=http://localhost:8080` (api.ts defaults to :3000).
- **Phase 6 automation — SHIPPED 2026-08-06:** `discovery_jobs` queue + admin Discover
  buttons + `/admin/discovery-jobs` API (one-in-flight-per-kind + terminal-state guards).
  Auth = **scoped service token** (`Authorization: Bearer service:<DISCOVERY_SERVICE_SECRET>`
  via `serviceOrAdmin` middleware) reaching ONLY all `/admin/discovery-jobs` + `POST
  /admin/suggestions` — never publish/other admin. ⚠️ discovery + suggestions routers MUST be
  mounted **before** the blanket-`requireAuth` admin routers in `app.ts` (PR #108) or the token
  401s first. `DISCOVERY_SERVICE_SECRET` = a **Secret Manager** ref (rotated 2026-08-06).
  Routine = a **scheduled Claude Code cloud routine** (claude.ai/code/routines, id
  `trig_01HT3r9Cu2LG8SAAZL9SrBZr`, on the operator's Claude subscription): **weekly Monday
  06:00 UTC + manual "Run now" any day** (no day-gate — every fire enqueues 1 restaurant + 1
  activity, 409-guarded, then drains). Runbook `docs/runbooks/discovery-routine.md`. ⚠️ the
  routine's cloud environment **"Network access" must be OFF "Trusted"** or egress to
  `api.novel-experience.com` 403s. VERIFIED end-to-end (a run discovered 9 restaurants + 7
  activities). ⚠️ `ADMIN_UIDS` + the secret ref are set directly on the service, NOT in
  `deploy.yml` → a future workflow deploy could drop them (bake them in).

