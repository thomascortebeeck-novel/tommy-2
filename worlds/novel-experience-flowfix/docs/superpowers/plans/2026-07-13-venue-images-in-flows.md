# Venue Images as a Communication-Flow Variable — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let admins upload an image on activities/restaurants/partners and show the matched venue's photo dynamically in the day-of WhatsApp flows (and a placeholder image on the landing-page WhatsApp mock).

**Architecture:** Reuse the `media_assets` upload system for the images. A new nullable flow-node field `media_source ('first_venue'|'second_venue'|'next_venue')` is resolved per booking **in the day-of sweep** (`services/worker/src/app.ts`) to the matched venue's `image_url` and written as a WhatsApp image message — structurally identical to the existing `directions_target` field. The reply-engine leaves it alone (day-of concept, no leg context), exactly as it does for `directions`.

**Tech Stack:** Express + TS API (`services/api`), Postgres via `@novel/db`, TS worker (`services/worker`), React + Vite web (`apps/web`), Zod (`@novel/shared`), vitest + supertest.

## Global Constraints

- Repo root `C:\Users\ThomasCortebeeck\novel-experience-paperclip` is NOT the shell cwd — prefix EVERY Bash command with `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip &&` (cwd resets each call).
- No `psql`. Local Postgres is up: `postgres://novel:novel@localhost:5432/novel`. Apply schema via node/pg (command in Task 1) or the RUN_DB_TESTS integration harness. Unit tests mock `@novel/db`.
- Every commit message ends with the trailer: `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Never stage/commit anything under `paperclip/`.
- Never push to GitHub (the controller handles pushes with the user's per-push approval).
- **No licensed/stock/meme imagery.** Only owned, neutral placeholder images (generated in Task 6). Anything shown to logged-out visitors must be owned/placeholder.
- **`media_source` is the exact structural twin of `directions_target`** — wherever `directions_target` appears (schema, node SELECTs, Zod schema, the sweep resolution, the GameEditor select), add `media_source` right beside it, same enum values `('first_venue','second_venue','next_venue')`.
- Copy rule (repo canon): no em/en dashes and no raw `YYYY-MM-DD` in any customer-facing copy (i18n captions included).
- Branch: `feat/venue-images-in-flows` (already created off develop).

---

### Task 1: Schema — image columns + `media_source` node field

**Files:**
- Modify: `services/api/src/db/schema.sql`

**Interfaces:**
- Produces: `activities.image_asset_id UUID`+`image_url TEXT`, `restaurants.image_asset_id`+`image_url`, `partners.image_asset_id`+`image_url` (all FK → `media_assets(id)`); `whatsapp_flow_nodes.media_source TEXT CHECK IN ('first_venue','second_venue','next_venue')`. Consumed by Tasks 2, 4, 6.

- [ ] **Step 1: Add the DDL**

Append a new section at the END of `services/api/src/db/schema.sql` (mirrors the `themed_experiences` image ALTERs at schema.sql ~1455):

```sql
-- ============ NOVA-315: Venue images as a comm-flow variable ============
-- Admin-uploadable image on the two matched venue types + the partner record,
-- reusing the media_assets library (image_url denormalized for cheap reads at
-- send time, same convention as themed_experiences/categories).
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_url TEXT;

-- Dynamic venue photo in day-of flows: a node whose media is "the matched
-- venue's image", resolved per booking in the sweep (twin of directions_target).
ALTER TABLE whatsapp_flow_nodes
  ADD COLUMN IF NOT EXISTS media_source TEXT
  CHECK (media_source IN ('first_venue','second_venue','next_venue'));
-- ============ end NOVA-315 ============
```

- [ ] **Step 2: Apply to the live DB and verify (twice = idempotent)**

Run:
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip/packages/db && node -e '
const fs=require("fs");const {Client}=require("pg");
const sql=fs.readFileSync("../../services/api/src/db/schema.sql","utf8");
const c=new Client({connectionString:"postgres://novel:novel@localhost:5432/novel"});
(async()=>{await c.connect();await c.query(sql);await c.query(sql);
const q=async(t,col)=>{const r=await c.query("select 1 from information_schema.columns where table_name=$1 and column_name=$2",[t,col]);return r.rowCount;};
console.log("activities.image_url",await q("activities","image_url"),"restaurants.image_asset_id",await q("restaurants","image_asset_id"),"partners.image_url",await q("partners","image_url"),"node.media_source",await q("whatsapp_flow_nodes","media_source"));
await c.end();})().catch(e=>{console.error("APPLY FAIL:",e.message);process.exit(1);});
'
```
Expected: every count prints `1`, no error. If it fails, report BLOCKED with the error (do not improvise psql).

- [ ] **Step 3: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add services/api/src/db/schema.sql && \
  git commit -m "$(printf 'feat(db): venue image columns + node media_source (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 2: API — accept image fields on activity/restaurant/partner CRUD

**Files:**
- Modify: `services/api/src/routes/partners.ts`
- Modify: the Zod schemas these routes parse with (grep for them — likely `packages/shared/src/schemas.ts` or inline in the route; find where `ActivityCreate`/`RestaurantCreate`/partner bodies are defined)
- Test: `services/api/src/__tests__/partners-image.test.ts` (create)

**Interfaces:**
- Consumes: schema columns from Task 1.
- Produces: POST/PATCH `/admin/activities`, `/admin/restaurants`, `/admin/partners` accept optional `imageAssetId` (UUID string | null) + `imageUrl` (string | null) and persist them; GET responses include `imageAssetId`/`imageUrl`.

- [ ] **Step 1: Read the current shapes**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && sed -n '1,60p' services/api/src/routes/partners.ts` and grep the create/update handlers for `INSERT INTO activities` / `UPDATE activities` / restaurants / partners, and grep for the Zod body schemas (`grep -rnE "ActivityCreate|RestaurantCreate|PartnerCreate|activities.*z\.object" packages/shared/src services/api/src/routes/partners.ts`). Follow the EXACT existing pattern for adding a nullable optional field (mirror how an existing optional field like `website`/`description` is parsed + inserted).

- [ ] **Step 2: Write the failing test**

Create `services/api/src/__tests__/partners-image.test.ts`, mocking `@novel/db` like `services/api/src/__tests__/test-mode.test.ts` does. Assert:
- `POST /admin/activities` with `{ …validBody, imageAssetId: "<uuid>", imageUrl: "https://x/y.jpg" }` → 201, and the INSERT (or its params) includes the image asset id + url.
- `POST /admin/restaurants` likewise.
- `POST /admin/partners` likewise.
- Omitting the image fields still succeeds (nullable/optional) — a body with no image → the image columns bind null, no 422.

(Use the existing valid-body fixtures already present in sibling partner tests if any — grep `admin/activities` in `services/api/src/__tests__`. If none, construct a minimal valid body from the route's Zod schema.)

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test -- partners-image`
Expected: FAIL (image not persisted / field stripped by Zod).

- [ ] **Step 4: Implement**

In the Zod body schema for each of activities/restaurants/partners, add:
```ts
imageAssetId: z.string().uuid().nullable().optional(),
imageUrl: z.string().url().nullable().optional(),
```
In each create INSERT and update UPDATE in `partners.ts`, add the `image_asset_id` + `image_url` columns/placeholders and bind `d.imageAssetId ?? null`, `d.imageUrl ?? null` (mirror the existing nullable-field binding in the same handler). Add `image_asset_id`/`image_url` to the GET SELECT + JSON projection (camelCase `imageAssetId`/`imageUrl`) for each entity.

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test -- partners-image` → PASS.
Then the full API suite: `pnpm -C services/api test` → PASS (no regressions).

- [ ] **Step 6: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add services/api/src/routes/partners.ts services/api/src/__tests__/partners-image.test.ts packages/shared/src/schemas.ts && \
  git commit -m "$(printf 'feat(api): accept image on activity/restaurant/partner CRUD (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```
(Drop `packages/shared/src/schemas.ts` from the `git add` if the schemas were inline in the route.)

---

### Task 3: Worker — resolve `media_source` to the matched venue's image in the day-of sweep

**Files:**
- Modify: `services/worker/src/app.ts` (the day-of sweep — the node SELECT ~line 2481, the leg SELECT that populates `.address`, and the materialisation block ~lines 2662-2684)
- Modify: `services/worker/src/dayof/flowSequence.ts` (`DayofFlowNode` interface — add `media_source`)
- Test: `services/worker/src/__tests__/dayof.mediaSource.test.ts` (create)

**Interfaces:**
- Consumes: `whatsapp_flow_nodes.media_source` + `activities.image_url`/`restaurants.image_url` from Task 1; `resolveFlowSequence` / `DayofFlowNode` from `flowSequence.ts`; the directions-resolution block in `app.ts`.
- Produces: the sweep writes a `whatsapp_messages` row with `media_url` = the matched venue's `image_url` (and `media_mime='image/jpeg'`) whenever a node's `media_source` is set; empty-image fallback when the venue has no image.

- [ ] **Step 1: Extend the node type + SELECTs (read the current code first)**

Read `services/worker/src/app.ts` lines 2470-2700 and the leg-loading query above it (search for where `orderedLegs`/`leg.address` are built — the SELECT that joins `activities`/`restaurants` for `.address`).

(a) `flowSequence.ts` `DayofFlowNode` (interface at line 28): add beside `directions_target`:
```ts
  /** media_source nodes: which matched venue's image to show (twin of directions_target). */
  media_source?: "first_venue" | "second_venue" | "next_venue" | null;
```
(b) `app.ts` node SELECT (~line 2481-2483): add `n.media_source` to the column list.
(c) `app.ts` leg SELECT (the one that provides `.address`): add the venue `image_url` to the SELECT + to the leg object, e.g. `image_url` alongside `address` (join already hits activities/restaurants). Name the field `imageUrl` on the leg object (or `image_url` — match the leg object's existing casing).

- [ ] **Step 2: Write the failing test**

Create `services/worker/src/__tests__/dayof.mediaSource.test.ts`. Mirror the harness of `services/worker/src/__tests__/dayof.flowSequence.test.ts` (pure) OR, if the resolution lives in `app.ts` (impure), mirror `services/worker/src/__tests__/app.test.ts` (mocked `@novel/db`, drive `handleDayof`). Assert:
- A day-of flow with a node `{ media_source: 'first_venue', segment: '…', content: '' }` and a booking whose first leg's venue has `image_url = 'https://x/a.jpg'` → the materialised `whatsapp_messages` INSERT for that node has `media_url = 'https://x/a.jpg'` and `media_mime = 'image/jpeg'`.
- `media_source: 'next_venue'` resolves to the node's own leg venue image (mirror how directions `next_venue` uses `leg`).
- **Empty-image fallback:** same node but the matched venue has `image_url = null` → the row's `media_url` is null; if the node has body text it's still inserted (text send), if it has neither text nor image the node is skipped (no row). Assert accordingly.

- [ ] **Step 3: Run to verify it fails**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/worker test -- mediaSource`
Expected: FAIL.

- [ ] **Step 4: Implement the resolution (mirror the directions block)**

In `app.ts`, right beside the `if (node.type === "directions")` block (~line 2662-2671), add media_source resolution BEFORE the `mediaUrl`/`mediaMime` assignment (~line 2677):
```ts
// NOVA-315: a media_source node shows the matched venue's image (twin of the
// directions_target resolution above). Resolve the target leg the same way.
let dynamicImageUrl: string | null = null;
if (node.media_source) {
  const targetLeg =
    node.media_source === "first_venue"
      ? orderedLegs[0]
      : node.media_source === "second_venue"
        ? orderedLegs[1]
        : leg;
  dynamicImageUrl = targetLeg?.imageUrl ?? null; // use the leg field name added in Step 1c
}
```
Then change the media assignment so a dynamic image wins over any static node media:
```ts
const mediaUrl = dynamicImageUrl ?? node.media_url ?? null;
const mediaMime = dynamicImageUrl ? "image/jpeg" : (node.media_mime ?? null);
```
Empty-image fallback: after computing `body` and `mediaUrl`, if the node has `media_source` set, `mediaUrl === null`, AND `body` is empty (no content), `continue` (skip — never insert an empty image-only row). If `body` is non-empty, let it insert as a normal text row (mediaUrl null). Insert the row exactly as the existing INSERT at ~line 2682 (media_url, media_mime already bound).

- [ ] **Step 5: Run to verify it passes**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/worker test -- mediaSource` → PASS.
Then full worker suite: `pnpm -C services/worker test` → PASS.

- [ ] **Step 6: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add services/worker/src/app.ts services/worker/src/dayof/flowSequence.ts services/worker/src/__tests__/dayof.mediaSource.test.ts && \
  git commit -m "$(printf 'feat(worker): resolve node media_source to matched venue image in day-of sweep (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 4: API + shared — allow `media_source` on flow-node create/update

**Files:**
- Modify: the flow-node Zod schema + the node CRUD route (grep `directions_target` across `packages/shared/src` and `services/api/src/routes` — add `media_source` everywhere it appears; the node write route is likely in `services/api/src/routes/flows.ts` or the games/flows CRUD)
- Test: extend the nearest existing flow-node CRUD test (grep `directions_target` in `services/api/src/__tests__` / `packages/shared/src/__tests__`)

**Interfaces:**
- Consumes: `whatsapp_flow_nodes.media_source` (Task 1).
- Produces: a flow node can be created/updated with `mediaSource: 'first_venue'|'second_venue'|'next_venue'|null`; it persists to `media_source`.

- [ ] **Step 1: Locate every `directions_target` touchpoint**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && grep -rnE "directions_target|directionsTarget" packages/shared/src services/api/src | grep -v __tests__`
For EACH hit (Zod enum, the node INSERT/UPDATE column list + params, any type), add the parallel `media_source`/`mediaSource` with the same enum `['first_venue','second_venue','next_venue']`, nullable+optional.

- [ ] **Step 2: Write the failing test**

Extend the existing node-CRUD test that covers `directions_target` (found in Step 1): add a case creating/patching a node with `mediaSource: 'first_venue'` and asserting it persists (the INSERT/UPDATE params include `'first_venue'` in the `media_source` position), and that an invalid value (`'foo'`) is rejected 422.

- [ ] **Step 3: Run to verify it fails**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C services/api test -- <that test file>`
Expected: FAIL.

- [ ] **Step 4: Implement** — apply the parallel `media_source` additions from Step 1 (Zod enum field `mediaSource: z.enum([...]).nullable().optional()`, node INSERT/UPDATE column + placeholder + param binding `d.mediaSource ?? null`, GET projection `mediaSource`).

- [ ] **Step 5: Run to verify it passes**

Run: the test file → PASS; then `pnpm -C services/api test` → PASS.

- [ ] **Step 6: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add -A ':!paperclip' && \
  git commit -m "$(printf 'feat(api): flow node media_source create/update (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 5: Web — image upload in the Partner-tab forms

**Files:**
- Modify: `apps/web/src/components/ui/PartnersTab.tsx` (`ActivityForm` ~340-632, `RestaurantForm` ~636-884, `PartnerForm` ~181-336)
- Reference (copy the pattern, do not modify): `apps/web/src/components/ui/TaxonEditForm.tsx` (upload block ~88-101 + preview ~193-198)

**Interfaces:**
- Consumes: `POST /admin/media` (returns `{ asset:{ id, url } }`); the API image fields from Task 2 (`imageAssetId`/`imageUrl`).
- Produces: each form has an image field bound to state (`imageAssetId`, `imageUrl`), submitted in the create/update body; a thumbnail preview.

- [ ] **Step 1: Read `TaxonEditForm.tsx`** (the whole file) to copy its exact upload handler (`api.postRaw<{asset:{id,url}}>("/admin/media", file, file.type)`), state, `<input type="file">`, and preview `<img>`.

- [ ] **Step 2: Add the image field to all three forms** — in `PartnersTab.tsx`, add `imageAssetId`/`imageUrl` to each form's state (initialised from the row being edited), an upload input + preview (copied idiom), and include `imageAssetId`/`imageUrl` in the POST/PATCH body. Use the app's design tokens (mirror surrounding form fields — NO raw Tailwind palette classes; the repo has a palette guard). Show the partner image as a thumbnail on the partner card/list row.

- [ ] **Step 3: Verify**

Run:
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web typecheck && pnpm -C apps/web lint
```
Expected: PASS. (Web has no unit-test harness for these forms; the final gate does a browser check.)

- [ ] **Step 4: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add apps/web/src/components/ui/PartnersTab.tsx && \
  git commit -m "$(printf 'feat(web): image upload on partner/activity/restaurant forms (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 6: Web — `media_source` control in the flow-node editor

**Files:**
- Modify: `apps/web/src/components/ui/GamesTab.tsx` (the `directionsTarget` `<select>` ~141-224 + ~849-900 in `GameEditor`)

**Interfaces:**
- Consumes: the node CRUD `mediaSource` field from Task 4.
- Produces: a "Venue photo" `<select>` (`none | first_venue | second_venue | next_venue`) in `GameEditor`, bound to the node's `mediaSource`, saved via the node-patch call. Shown for day-of custom flows (same condition as `directionsTarget`, `isDayof`).

- [ ] **Step 1: Read the `directionsTarget` select + its state + patch call** in `GamesTab.tsx` (grep `directionsTarget` in that file).

- [ ] **Step 2: Add the parallel `mediaSource` control** — mirror the `directionsTarget` select exactly (label "Venue photo", options none/first venue/second venue/next venue with i18n labels), bind to `node.mediaSource`, include `mediaSource` in the node-patch body. Add i18n keys to both `apps/web/src/i18n/locales/{nl,en}.json` (find the `directionsTarget` label keys and add `mediaSource` siblings).

- [ ] **Step 3: Verify**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web typecheck && pnpm -C apps/web lint && pnpm -C apps/web i18n:check
```
Expected: PASS.

- [ ] **Step 4: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add apps/web/src/components/ui/GamesTab.tsx apps/web/src/i18n/locales/nl.json apps/web/src/i18n/locales/en.json && \
  git commit -m "$(printf 'feat(web): venue-photo (media_source) control in flow editor (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 7: Placeholder images + seed venue-photo step into the 4 templates

**Files:**
- Create: `apps/web/public/placeholders/venue-photo.svg` (owned placeholder) — or a small script; a bundled SVG is simplest.
- Modify: `services/api/src/db/schema.sql` (seed section — the custom-shape templates ~1167-1196; add the missing shapes + a media_source node in each; seed a `media_assets` placeholder row)

**Interfaces:**
- Consumes: `whatsapp_flow_nodes.media_source` + `media_assets` from Task 1.
- Produces: a seeded owned placeholder `media_assets` row; a venue-photo node (`media_source` = the shape's reveal venue) in each of the 4 custom-shape templates.

- [ ] **Step 1: Create an owned placeholder image**

Write `apps/web/public/placeholders/venue-photo.svg` — a neutral branded tile (solid Novel-ink background, centered "Foto volgt" / camera glyph). Pure SVG, owned, zero licensing risk. (This is served by the web app; for the seed `media_assets.url`, use a stable public URL/path — a `/placeholders/venue-photo.svg` relative URL is fine for dev/demo; note it is a placeholder swapped later.)

- [ ] **Step 2: Read the existing custom-template seed** (schema.sql ~1167-1196, the `activity_restaurant` "Custom evening — default" flow + its nodes) to copy the INSERT shape.

- [ ] **Step 3: Seed** — in the schema seed section, idempotently (`ON CONFLICT DO NOTHING`, fixed UUIDs):
  - a `media_assets` placeholder row (fixed UUID, `url='/placeholders/venue-photo.svg'`, `mime='image/svg+xml'`).
  - the three missing custom-shape flows (`activity`, `restaurant`, `restaurant_activity`) if not present, each with one active flow per shape (respecting `uq_one_active_dayof_custom_shape`).
  - one `whatsapp_flow_nodes` row per template with `media_source` set (single-venue shapes → `'first_venue'`; two-venue shapes → the reveal venue, e.g. `'next_venue'`), a short spoiler-safe caption in `content_nl`/`content_en` (respect the no-dash / no-raw-date copy rule), anchored to an appropriate `segment` (e.g. `reveal` or `during_first_leg`).

- [ ] **Step 4: Apply + verify**

Apply schema via the Task-1 node command. Then verify the nodes exist:
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip/packages/db && node -e '
const {Client}=require("pg");const c=new Client({connectionString:"postgres://novel:novel@localhost:5432/novel"});
(async()=>{await c.connect();const r=await c.query("select count(*) from whatsapp_flow_nodes where media_source is not null");console.log("media_source nodes seeded:",r.rows[0].count);await c.end();})().catch(e=>{console.error(e.message);process.exit(1);});
'
```
Expected: count ≥ 4.

- [ ] **Step 5: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add services/api/src/db/schema.sql apps/web/public/placeholders/venue-photo.svg && \
  git commit -m "$(printf 'feat(db): seed venue-photo step + placeholder into the 4 custom templates (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 8: Web — image bubble in the landing `PhoneChat`

**Files:**
- Modify: `apps/web/src/components/PhoneChat.tsx` (the `MESSAGES` array ~22-30 + the bubble render ~125)
- Modify: `apps/web/src/i18n/locales/{nl,en}.json` (`landing.phone.*`)

**Interfaces:**
- Consumes: the placeholder image from Task 7 (`/placeholders/venue-photo.svg`).
- Produces: one image-message bubble in the mock, mystery-safe (no venue name), with an i18n caption.

- [ ] **Step 1: Read `PhoneChat.tsx`** fully to see the `MESSAGES` shape and bubble rendering.

- [ ] **Step 2: Add an image bubble** — extend the message model with an optional `img?: string`; render a message with `img` as a WhatsApp-style image bubble (`<img src={m.img} …>` with `object-cover`, rounded, `max-w`, an i18n caption below, alt=""). Insert ONE such message into the sequence (received bubble) using `/placeholders/venue-photo.svg`. Add the caption i18n key to both locale files (`landing.phone.<key>`), no dashes / no raw date.

- [ ] **Step 3: Verify**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm -C apps/web typecheck && pnpm -C apps/web lint && pnpm -C apps/web i18n:check
```
Expected: PASS.

- [ ] **Step 4: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add apps/web/src/components/PhoneChat.tsx apps/web/src/i18n/locales/nl.json apps/web/src/i18n/locales/en.json && \
  git commit -m "$(printf 'feat(web): venue image bubble in landing PhoneChat mock (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

---

### Task 9: Final gate — full verify, real-DB pass, browser proof, docs

**Files:**
- Modify: `CLAUDE.md` (one concise line under the flows/media section documenting the `media_source` variable + venue image columns)

- [ ] **Step 1: Full workspace verify**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && pnpm verify`
Expected: lint + typecheck + test + i18n all green.

- [ ] **Step 2: Real-DB pass**

Run: `cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && RUN_DB_TESTS=1 pnpm -C services/api test && RUN_DB_TESTS=1 pnpm -C services/worker test`
Expected: green (exercises the real image columns + `media_source` + seed against the live DB — catches column-name typos the mocks can't).

- [ ] **Step 3: Browser proof (admin upload + landing bubble)**

Start the local stack (stub-auth admin per [[novel-local-testing-tricks]]). In the admin Partner tab, upload an image on an activity and confirm it persists + previews. On the landing page (logged out), confirm the PhoneChat image bubble renders. Capture a screenshot each. (If the stack can't be started in this environment, report what was and wasn't verified.)

- [ ] **Step 4: Update CLAUDE.md** — add a concise note: node `media_source` ('first_venue'|'second_venue'|'next_venue') shows the matched venue's `image_url` as a WhatsApp image in day-of flows (twin of `directions_target`, resolved in the sweep, spoiler-gated, empty-image fallback); image columns on activities/restaurants/partners via `media_assets`; landing PhoneChat placeholder bubble.

- [ ] **Step 5: Commit**
```bash
cd /c/Users/ThomasCortebeeck/novel-experience-paperclip && git add CLAUDE.md && \
  git commit -m "$(printf 'docs: venue images in flows (NOVA-315)\n\nCo-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>')"
```

- [ ] **Step 6: STOP — do not push.** Report the branch state and ask the user for a per-push OK, then open a PR targeting `develop` DIRECTLY.

---

## Self-Review

**Spec coverage:**
- Image columns on activities/restaurants/partners → Task 1 ✓
- Admin upload UI (3 forms) + API accept → Tasks 5 + 2 ✓
- Dynamic `media_source` node resolved to matched venue image in the sweep, image message, spoiler gate (reused), empty-image fallback → Task 3 ✓ (reply-engine deliberately unchanged — media_source is day-of only, mirroring `directions` which the reply-engine skips; this refines the spec's "both paths" wording to match the existing precedent)
- `media_source` create/update (API + Zod) → Task 4 ✓
- GameEditor `media_source` select → Task 6 ✓
- Seed venue-photo step into 4 templates + placeholder asset → Task 7 ✓
- Landing PhoneChat image bubble → Task 8 ✓
- Owned placeholder images, no licensed media → Tasks 6/7/8 (placeholder SVG) ✓
- Testing (API image round-trip, worker resolution + fallback, media_source CRUD) → Tasks 2, 3, 4 ✓

**Placeholder scan:** No TBD/TODO. The few "grep for the existing X then mirror it" steps point at concrete, existing, locatable precedents (`directions_target`, `TaxonEditForm`, the custom-template seed) — not vague instructions. Exact new code is given for schema, worker resolution, and the fallback.

**Type consistency:** `media_source` values `('first_venue','second_venue','next_venue')` are identical across schema (T1), `DayofFlowNode` (T3), worker resolution (T3), API/Zod (T4), and the GameEditor select (T6). `imageAssetId`/`imageUrl` (camel, web/API) ↔ `image_asset_id`/`image_url` (snake, DB) are consistent across T1/T2/T5. The sweep field for the dynamic URL is `dynamicImageUrl`, and the leg carries `imageUrl` (T3 Step 1c + Step 4 use the same name).

**Note on spec deviation:** the spec's Testing section says `media_source` resolves in "both send paths"; this plan resolves it in the day-of sweep ONLY and leaves the reply-engine unchanged, matching the existing `directions_target` precedent (the reply-engine has no leg context and already skips `directions`). Flag for the controller: if per-node dynamic images are ever needed in confirmation-time reply flows, that's a follow-up.
