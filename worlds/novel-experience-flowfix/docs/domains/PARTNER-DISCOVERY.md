# Partner discovery & extraction pipeline

> Split out of CLAUDE.md 2026-08-06. Read when touching partner discovery,
> venue extraction, or the admin discovery surface.

## Partner discovery & extraction pipeline (2026-07-26/27) — branch `feat/partner-discovery-pipeline` (UNPUSHED)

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
  **clickable chips** over the broad taxonomy.
- **Skills:** `.claude/skills/partner-{discovery,extraction}/SKILL.md` (repo-scoped).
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
  dedup). Fill steps in `pipeline-backfill/LOADING.md`. **Prod is admin-only** (operator
  runs loader against prod API → review → Publish; no Claude prod writes).
- **Local dev without Docker (2026-07-27):** no docker/psql on the machine — use portable
  Postgres via `embedded-postgres` (`scratchpad/pg/start-pg.mjs`, PG18 UTF8 on :5432,
  `initdbFlags --encoding=UTF8 --locale=C`, persistent). API on :8080 with `E2E_TEST_MODE=1`,
  loader auth = `Bearer e2e-uid:<admin-uid>` (uid in `ADMIN_UIDS`). Web must set
  `VITE_API_BASE_URL=http://localhost:8080` (api.ts defaults to :3000).
- **Pending:** Phase-6 discovery automation (admin Discover buttons + Monday scheduled
  Claude routine) = DESIGN ONLY (`docs/superpowers/specs/2026-07-27-phase6-discovery-automation-design.md`);
  open item = durable admin credential for the routine (e2e bypass is dev-only).

