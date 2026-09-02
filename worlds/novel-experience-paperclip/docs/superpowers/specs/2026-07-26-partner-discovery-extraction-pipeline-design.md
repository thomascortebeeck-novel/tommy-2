# Partner Discovery & Extraction Pipeline — Design

**Date:** 2026-07-26
**Status:** Approved design, pending spec review
**Repo:** `novel-experience-paperclip` (monorepo)

## 1. Problem & Goal

We need a repeatable way to grow the partner catalog (restaurants first, activities
later) without hand-entering every field. Today a partner/restaurant/activity is
created manually in the admin `PartnersTab` with ~20 fields per venue, including
subjective 5-axis vibe scores and dietary/accessibility hard-gate flags.

Build a **two-stage, admin-gated pipeline** plus **two reusable Claude skills**:

1. **Discovery** (weekly / on-demand skill) — find *new, bookable-online* venues from
   the live web (blogs, press, curators, Maps, public IG), and drop them into an admin
   review queue with a source link. Suggest ~10 restaurants + ~10 activities per run.
2. **Extraction** (skill, runs after an admin approves a suggestion) — deep-research one
   venue and fill *every* catalog field, including AI-inferred axis scores with a
   confidence + rationale for each.

An admin reviews at **two gates**: approve/reject a suggestion (gate 1), then
review/edit the extracted fields and **Publish** (gate 2). Publishing writes real rows
through the existing partner/restaurant/activity CRUD.

The 40+ Antwerp restaurants the operator already listed enter via the **manual-add**
path (skip discovery, start at `approved`) and flow through extraction → review →
publish like any other venue.

### Hard constraint (applies to discovery AND the manual list)

Only include venues that can be **booked online without upfront payment**. API-bookable
is preferred; otherwise email or the partner's stated channel. The chosen channel is
recorded as a first-class field on the partner so the booking process is explicit.

## 2. Non-goals (YAGNI)

- No automatic publishing — a human always approves the suggestion and the extracted
  fields before anything goes live.
- No self-hosting of images this round — extraction captures **source image URLs** only;
  the existing GCS media pipeline (`POST /admin/media`, blurhash, sized variants) is a
  separate later step.
- No new menu-item table — menu/dish data is captured in `extracted_payload` and, at
  publish, fed into the existing `menu_roulette` WhatsApp game flow content model.
- No production writes from the skills. Skills target **dev/local** first. Promotion to
  prod happens through the admin "Publish" action pointed at prod, or a generated
  idempotent migration — keeping prod writes admin-gated per operator rules.
- Weekly cron automation is out of scope for the initial build (Phase 6, later).

## 3. Existing building blocks (reuse, don't reinvent)

| Need | Existing asset | Path |
| --- | --- | --- |
| Admin shell (tabbed SPA) | `AdminPage.tsx` tab union | `apps/web/src/pages/AdminPage.tsx:22` |
| Partner/venue CRUD | `partners.ts` router (`/admin/partners|restaurants|activities`) | `services/api/src/routes/partners.ts` |
| Field forms (cover every extracted field) | `PartnerForm` / `RestaurantForm` / `ActivityForm` | `apps/web/src/components/ui/PartnersTab.tsx` |
| Validators | `PartnerCreate/Update`, `RestaurantCreate/Update`, `ActivityCreate/Update` | `packages/shared/src/schemas.ts:515` |
| Review-queue UI pattern | Bookings `awaiting_approval` queue + approve/reject | `AdminPage.tsx:1298`, `admin.ts:373` |
| Draft/approved status pattern | `content_item.status` `draft|approved|archived` | `schema.sql:649`, `content-engine.ts:55` |
| Admin auth | `requireAuth`+`requireAdmin`, `ADMIN_UIDS` allowlist | `services/api/src/routes/middleware.ts:177` |
| Image upload | `POST /admin/media` + `ImageUploadField` | `services/api/src/routes/media.ts` |
| Axis + scoring semantics | 5 axes, `SCORE_WEIGHTS` | `packages/shared/src/constants.ts:194` |
| Dish game | `menu_roulette` game type + flow nodes | `services/api/src/db/migrations/2026-07-17-content-catalog.sql:347` |

## 4. Data model changes

All in `services/api/src/db/schema.sql` (idempotent DDL: base `CREATE TABLE` + appended
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`), validated against a throwaway PG double-apply
+ `RUN_DB_TESTS=1` before any push (per project schema-replay rule).

### 4.1 `venue_suggestions` (new table — the queue)

```sql
CREATE TABLE IF NOT EXISTS venue_suggestions (
  suggestion_id        BIGSERIAL PRIMARY KEY,
  kind                 TEXT NOT NULL CHECK (kind IN ('restaurant','activity')),
  name                 TEXT NOT NULL,
  city                 TEXT NOT NULL DEFAULT 'Antwerp',
  source_type          TEXT NOT NULL CHECK (source_type IN
                         ('instagram','blog','press','maps','curator','manual')),
  source_url           TEXT,
  dedupe_key           TEXT NOT NULL UNIQUE,      -- normalized name+city; idempotency
  status               TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN
                         ('suggested','approved','extracting','needs_review',
                          'published','rejected','archived')),
  bookable_online      BOOLEAN,                   -- discovery's filter verdict
  upfront_payment      BOOLEAN,                   -- true = prepay required (excluded)
  booking_channel      TEXT CHECK (booking_channel IN
                         ('api','web_widget','email','phone','walk_in')),
  booking_channel_details JSONB,                  -- provider, url, email, notes
  discovery_notes      TEXT,                      -- why suggested (source excerpt)
  extracted_payload    JSONB,                     -- full extracted field set (see 6.2)
  axis_scores          JSONB,                     -- {axis:{value,confidence,rationale}}
  reviewer_notes       TEXT,
  published_partner_id     BIGINT REFERENCES partners(partner_id),
  published_restaurant_id  BIGINT REFERENCES restaurants(restaurant_id),
  published_activity_id    BIGINT REFERENCES activities(activity_id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at  TIMESTAMPTZ,
  published_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_status ON venue_suggestions(status);
```

**Status lifecycle** (mirrors booking-status discipline — transitions asserted server-side):

```
suggested --approve--> approved --extract--> extracting --> needs_review --publish--> published
    |                     |                                       |
    +------reject---------+------------reject/archive-------------+---> rejected / archived
```

Manual-add enters directly at `approved`. Discovery inserts at `suggested`.

### 4.2 `partners` booking channel (new columns)

```sql
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel TEXT
  CHECK (booking_channel IN ('api','web_widget','email','phone','walk_in'));
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel_details JSONB;
```

`booking_channel_details` shape (all optional): `{ provider, bookingUrl, apiBase,
reservationEmail, phone, notes }`. `provider` examples: `thefork | zenchef | resengo |
opentable | formitable | guestplan | google_reserve | direct`.

## 5. API changes (`services/api/src/routes/`)

New router `suggestions.ts`, mounted at `/admin`, guarded by `requireAuth`+`requireAdmin`
like the other admin routers. Zod validators added to `packages/shared/src/schemas.ts`
(`VenueSuggestionCreate`, `VenueSuggestionUpdate`, `VenueSuggestionExtraction`).

| Method + path | Purpose | Notes |
| --- | --- | --- |
| `POST /admin/suggestions` | Create one suggestion | Used by discovery (batch via array body) + manual-add. `ON CONFLICT (dedupe_key) DO NOTHING`, returns created/deduped. |
| `GET /admin/suggestions` | List for the tab | `?status=&kind=&page=` |
| `GET /admin/suggestions/:id` | Detail incl. `extracted_payload` | Feeds the review screen |
| `PATCH /admin/suggestions/:id` | Status transitions + edits | approve/reject/archive; extraction writes `extracted_payload`+`axis_scores`+`status=needs_review`; admin edits during review. Transitions validated. |
| `POST /admin/suggestions/:id/publish` | Create live rows | Reuses partner+restaurant/activity create logic in a transaction; sets `published_*` + `status=published`. Requires `status=needs_review`. |

Booking fields added to `PartnerCreate`/`PartnerUpdate` and the `partners.ts`
GET/POST/PATCH so the partner page shows/edits `booking_channel` + details.

**Publish composition:** one transaction — insert `partners` row (with booking channel) →
insert `restaurants` (5 axes, geo, price, images url, descriptions) or `activities` →
insert join rows (`restaurant_has_food_type` / `activity_has_category`) → if
`extracted_payload.game_menu` present, upsert the venue's `menu_roulette` game/flow
content → set `published_*` ids + `published_at`. `clearBrowseCache()` + `notifySlack`
as the existing create paths do.

## 6. The two skills

Location: repo-scoped skills dir so they are versioned with the app and can embed the
current enum vocabulary. Both are token-efficient: **per-venue work is delegated to
subagents** (haiku for verification/classification, per operator CLAUDE.md), so the main
context only sees structured results.

Both skills read the app's base URL + an admin token from env/config and talk to the
admin API. Dev/local target first.

### 6.1 `partner-discovery` skill

**Input:** `{ city='Antwerp', restaurantCount=10, activityCount=10 }` + the current live
venue list + open suggestions (for dedup), fetched via `GET /admin/partners` and
`GET /admin/suggestions`.

**Process:**
1. **Find sources dynamically** — web-search for current best sources ("best new
   restaurants Antwerp 2026", local food blogs, curator IG accounts, Gault&Millau/press,
   Google Maps "recently opened"). The source list is discovered each run, not hardcoded.
2. **Gather candidates** from those sources.
3. **Per-candidate verification (subagent, haiku):** is it new (not already live/queued
   via `dedupe_key`)? Is it **bookable online without upfront payment**? Detect the
   likely `booking_channel` + provider from the venue's reservation setup (TheFork/
   Zenchef/Resengo/OpenTable widget → `api`/`web_widget`; else `email`/`phone`). Reject
   prepay-only / ticket-gated venues.
4. **Emit** ~10 restaurants + ~10 activities as `POST /admin/suggestions` (batch),
   `status=suggested`, with `source_type`, `source_url`, `discovery_notes`,
   `bookable_online`, `booking_channel`.

**Output:** rows in the Discovery tab. No extraction here — that's gated on approval.

### 6.2 `partner-extraction` skill

**Input:** a suggestion id (or a name+URL for ad-hoc runs). Fetches the suggestion,
deep-researches the single venue, writes results back via `PATCH`.

**Extracted fields → `extracted_payload`:**
- Identity/contact: legal/display name, address, `lat`/`lng`, phone, whatsapp, email,
  website.
- Commercial: `price_tier` (1–5), `price_band` (€–€€€€), `opening_hours` (JSONB),
  Google rating + review count (informational; feeds `RATING_MATCH_BONUS` semantics).
- Taxonomy: cuisine → **`food_types`** mapped to the existing vocabulary
  (`belgian, french, japanese, ramen, vietnamese, asian, spanish, tapas, seafood,
  vegetarian, vegan, fine_dining, …`); `theme_tags`.
- Hard-gate flags:
  - **Dietary support** the venue offers, mapped to the food-restriction enum
    `gluten, lactose, nuts, shellfish, pork, vegan, vegetarian, halal, kosher`
    (i.e. "has vegan options", "gluten-free available").
  - **`accessibility_flags`** — must use the *same tokens the user-side a11y needs
    produce* (`quiz.ts` `a11y:` mapping) so the matching hard gate works. Aligning this
    vocabulary is a Phase-1 task (do not invent tokens).
  - Activity-only: phobia-relevant attributes (`heights, water, darkness, crowds,
    enclosed_spaces, loud_noise`) captured as structured tags; exact phobia-gate wiring
    confirmed against `filters.ts` in Phase 3.
- Descriptions: `description_nl` + `description_en`.
- `fun_fact` — a day-of local/location fact (venue history, the building, the street).
- Images: source URLs (hero + a few), stored as `extracted_payload.image_source_urls`.
- Booking: `booking_channel` + `booking_channel_details` (provider, booking URL/api,
  reservation email, notes).
- **`game_menu`** (for `menu_roulette`): candidate dishes grouped `starter | main |
  dessert`, each with name + short description + dietary flags — enough for the WhatsApp
  "we picked your partner's starter/main/dessert" flow.
- **`axis_scores`** — the 5 axes, each `{ value ∈ [-1,1], confidence ∈ [0,1], rationale }`:

  | Axis | −1 pole | +1 pole |
  | --- | --- | --- |
  | `active_calm` | active/high-energy | calm/relaxed |
  | `handson_spectator` | hands-on/participatory | spectator/served |
  | `novelty_comfort` | novel/experimental | comfort/familiar |
  | `heady_sensory` | cerebral/heady | sensory/indulgent |
  | `lively_intimate` | lively/buzzy | intimate/quiet |

  (Pole orientation is confirmed against `score.ts` axisAlignment during Phase 3 so signs
  match the engine.)

**Output:** `PATCH /admin/suggestions/:id` with `extracted_payload` + `axis_scores`,
`status=needs_review`.

## 7. Admin UI — Discovery tab

New tab `discovery` in `AdminPage.tsx` (add to the tab union + i18n `admin.tab.discovery`),
built with the house `ui/` components + novel Tailwind tokens + react-query `["admin",
"suggestions"]` keys, matching existing tabs.

- **Queue view** — table of suggestions filtered by status; columns name / kind / source
  (clickable `source_url`) / booking_channel / status. Row actions **Approve / Reject**
  (`PATCH status`). Approving an item is the trigger for running extraction on it.
- **Manual add** — "Add by name or link" form → `POST /admin/suggestions`
  (`source_type=manual`, `status=approved`).
- **Review screen** (status `needs_review`) — a slide-over reusing `RestaurantForm`/
  `ActivityForm` pre-filled from `extracted_payload`, with **axis sliders showing the AI
  value + confidence + rationale** so the admin can trust/adjust each. Includes the
  booking-channel field. **Publish** button → `POST /admin/suggestions/:id/publish`.
- **Partner page** — add `booking_channel` + details to `PartnerForm` so the channel is
  visible/editable on the partner itself.

## 8. Build sequence (phased)

1. **Foundations** — `venue_suggestions` table + `partners` booking columns; Zod
   validators; `suggestions.ts` API (CRUD + publish); booking fields in `partners.ts` +
   `PartnerCreate/Update`. Schema-replay verified. Resolve the `accessibility_flags`
   token alignment here.
2. **Admin Discovery tab** — queue, manual-add, review screen + publish, booking field in
   `PartnerForm`.
3. **Extraction skill** — reusable deep extraction; confirm axis pole signs + phobia gate
   against `score.ts`/`filters.ts`.
4. **Discovery skill** — reusable source-finding + candidate gathering.
5. **Backfill the 40 restaurants** — manual-add → extraction → admin review → publish
   (dev/local).
6. *(Later)* weekly automation — schedule the discovery skill via the `schedule` skill or
   a worker `/tasks/discovery` + Cloud Scheduler.

Phases 1→2 ready the app; Phase 3 unblocks the 40-restaurant backfill (5) even before
discovery (4) exists.

## 9. Testing

- **Schema:** double-apply `schema.sql` on a throwaway PG + `RUN_DB_TESTS=1` before push.
- **API:** unit/integration tests for suggestions CRUD, transition validation
  (illegal transitions rejected), dedupe idempotency (`ON CONFLICT`), and publish
  composition (creates partner + venue + join rows in one transaction; rejects unless
  `needs_review`).
- **UI:** the Discovery tab is gated by `requireAdmin`; queue renders, approve/reject
  mutate + invalidate, review screen round-trips `extracted_payload`.
- **Skills:** dry-run against local API with 2–3 known Antwerp venues from the list;
  assert food_types/accessibility tokens map to existing enums; assert axis values ∈
  [-1,1] with confidence + rationale present.

## 10. Risks & open items

- **`accessibility_flags` vocabulary** must equal the user-side a11y need tokens or the
  hard gate silently fails. Locked down in Phase 1 by reading `quiz.ts`.
- **Axis pole signs** must match `score.ts` axisAlignment; confirmed in Phase 3.
- **Bookable-online detection** is heuristic (widget/provider sniffing); the admin gate is
  the safety net. Prepay/ticket-only venues excluded via `upfront_payment`.
- **Instagram** used only where public; discovery leans on blogs/press/Maps/curators and
  searches for sources each run.
- **Image self-hosting** deferred; source URLs only this round.
- **Prod promotion** stays admin-gated (Publish pointed at prod, or generated migration).
