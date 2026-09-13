# Loading explored venues into the admin panel (dev) and production

`load-suggestions.mjs` reads a batch dir of `<slug>.json` files (each
`{ suggestion, extractedPayload, axisScores }`), normalizes restaurant food_types to
the broad taxonomy, then per venue: `POST /admin/suggestions` (source_type `manual`,
status `approved`) → `PATCH /admin/suggestions/:id` with the extracted payload + axis
scores + status `needs_review`. The venues then appear in the admin **Discovery** tab
for review + Publish. Idempotent (server dedupes on a normalized key).

Batch dirs:
- Restaurants: `pipeline-backfill/antwerp-2026-07-26` (41 payloads, ready)
- Activities:  `pipeline-backfill/activities-antwerp-2026-07-26/extracted` (Tier-1 keeps)

## 1. Fill the DEV/local admin panel

Prereqs: local Postgres up with `schema.sql` applied; API running on `API_PORT` (8080);
web dev server running; your dev admin uid in `ADMIN_UIDS`; E2E test mode on (so the
`e2e-uid:` bearer works).

```bash
# from repo root
NOVEL_API_BASE=http://localhost:8080 \
NOVEL_ADMIN_TOKEN="e2e-uid:<your-admin-uid>" \
node pipeline-backfill/load-suggestions.mjs pipeline-backfill/antwerp-2026-07-26

NOVEL_API_BASE=http://localhost:8080 \
NOVEL_ADMIN_TOKEN="e2e-uid:<your-admin-uid>" \
node pipeline-backfill/load-suggestions.mjs pipeline-backfill/activities-antwerp-2026-07-26/extracted
```

Dry-run first (no writes): append `--dry-run`. Load only online-bookable venues:
`--only-bookable`.

Then open the **Discovery** tab → each venue is `needs_review` with its fields, axis
scores (value · confidence · rationale), and a **booking-page link** to check how the
partner's booking works → edit → **Publish**.

## 2. Add to PRODUCTION (admin-only)

⚠️ Per the project's hard rules, **prod writes are admin-only** — Claude does not write
to prod. An admin performs this. Two options:

**A. Loader against the prod API (recommended — keeps the review gate):**
```bash
NOVEL_API_BASE="https://<prod-api-host>" \
NOVEL_ADMIN_TOKEN="<prod-admin-firebase-token>" \
node pipeline-backfill/load-suggestions.mjs pipeline-backfill/antwerp-2026-07-26
# repeat for the activities dir
```
This loads the venues into the **prod** Discovery queue as `needs_review`. An admin then
reviews and **Publishes** each in the prod admin panel — so nothing goes live without a
human, and the schema addition (`venue_suggestions`, `partners.booking_channel`) must
already be applied to prod (migration `services/api/src/db/migrations/2026-07-26-venue-suggestions.sql`).

**B. Idempotent SQL seed** (if you prefer the psql content-migration flow used for prior
prod content): generate `INSERT ... ON CONFLICT (dedupe_key) DO NOTHING` statements from
these payloads and apply with `psql "$DATABASE_URL" -f`. Ask and this generator can be
added.

**Prerequisite for prod:** apply the schema migration first:
```bash
psql "$PROD_DATABASE_URL" -f services/api/src/db/migrations/2026-07-26-venue-suggestions.sql
```

## Publish → live rows

Publishing a suggestion (panel button, or `POST /admin/suggestions/:id/publish`) creates
the real `partners` + `restaurants`/`activities` rows (+ join tables) in one transaction
and marks the suggestion `published`. Booking channel + booking URL carry onto the
partner, where the **Open booking page** link is shown in the partner detail.
