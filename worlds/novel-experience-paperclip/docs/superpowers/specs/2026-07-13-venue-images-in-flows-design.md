# Venue images as a communication-flow variable — Design

**Date:** 2026-07-13
**Status:** Approved (design)
**Ticket:** NOVA-315 (proposed)

## Problem

Admins want to attach a photo to each partner/experience (activity/restaurant) and have
that photo shown **dynamically** in the day-of WhatsApp communication flows — each booking
sees a photo of the venue *it* was matched to — plus a curated example image in the
home-page WhatsApp chat mock shown to logged-out visitors.

## Goal

1. Admins upload an image on activities, restaurants, and partners (admin Partner tab).
2. A flow step can be set to show **the matched venue's photo** (dynamic per booking),
   resolved at send time and delivered as a WhatsApp image message.
3. All four custom-shape day-of templates carry such a step (seeded).
4. The landing-page `PhoneChat` mock shows a (placeholder) venue image bubble.
5. Seed neutral, owned placeholder images now; real licensed photos are swapped in later
   via the same upload UI.

## Non-goals

- No licensed/stock/meme imagery shipped as part of this work — placeholders only (owned,
  zero licensing risk). Real venue photos are admin-supplied later.
- No change to the script-driven `activities.image_urls`/`restaurants.image_urls` WebP
  pipeline (unrelated; stays as-is). This feature uses the `media_assets` upload system.
- No new image token in text bodies (a URL in WhatsApp text renders as a link, not an
  image — the image must go through the media payload).

## Existing building blocks (reused)

- **`media_assets`** table + `POST /admin/media` (`services/api/src/routes/media.ts`,
  admin-gated, sha256-dedupe) + `services/api/src/lib/mediaStorage.ts` (LocalDisk dev /
  Firebase prod). Fully generic — reused unchanged.
- **`themed_experiences.image_asset_id` + `image_url`** (schema.sql ~1455) — the exact
  column pattern to copy onto activities/restaurants/partners.
- **`TaxonEditForm.tsx`** image-upload block (`api.postRaw("/admin/media", file, type)` →
  store `imageAssetId`+`imageUrl` → preview) — the canonical web upload pattern to port.
- **Flow node media send:** `whatsapp_flow_nodes.media_asset_id` +
  `services/worker/src/whatsapp.ts` `buildMediaPayload()` (WhatsApp image message with the
  body as caption; media only sent when the node has no interactive buttons).
- **`directions` node dynamic resolution:** `directions_target IN
  ('first_venue','second_venue','next_venue')` resolved per booking at materialize time —
  the precedent this feature mirrors for the dynamic image.
- **Flow node editor** `GameEditor` (in `apps/web/src/components/ui/GamesTab.tsx`) — hosts
  the media-upload widget and the `directionsTarget` select; reused for all 4 custom
  day-of templates via `FlowsTab.tsx`.
- **Venue join in resolvers:** `services/worker/src/dayof/tokenParams.ts` already joins
  `activities`/`restaurants` for venue name/address; `flowSequence.ts` mirrors the params.

## Architecture

### 1. Data model (schema.sql, idempotent ALTERs)

```sql
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_url TEXT;
```

`image_url` is denormalized (cached from the asset) for cheap reads at send time — same
convention as `themed_experiences`.

### 2. Admin upload UI + API

- **API** (`services/api/src/routes/partners.ts`): the create/update handlers for
  activities, restaurants, and partners accept optional `imageAssetId` (UUID) + `imageUrl`
  (string) and persist them. Validation mirrors the existing body parsing.
- **Web** (`apps/web/src/components/ui/PartnersTab.tsx`): add the `TaxonEditForm`
  image-upload block to `ActivityForm`, `RestaurantForm`, and `PartnerForm` — upload →
  `POST /admin/media` → store `imageAssetId`/`imageUrl` in form state → thumbnail preview →
  submit. The partner card lists the image as a thumbnail.

### 3. Flow node: dynamic venue photo (`media_source`)

- **Schema:** `ALTER TABLE whatsapp_flow_nodes ADD COLUMN IF NOT EXISTS media_source TEXT
  CHECK (media_source IN ('first_venue','second_venue','next_venue'))` (nullable).
- **Resolution (worker):** where the node is loaded for sending (day-of sweep
  `flowSequence.ts` and reply-engine `flowEngine.ts`/`tokenParams.ts`), when
  `media_source` is set, resolve it to the matched venue's `image_url` (extend the existing
  activity/restaurant join to also SELECT `image_url`) and build a WhatsApp **image
  message** via `buildMediaPayload` using that URL. Precedence: `media_source` (dynamic)
  takes priority over a node's static `media_asset_id` if both are somehow set.
- **WhatsApp constraint:** an image and an interactive button cannot share one message
  (`whatsapp.ts` sends media only when there are no buttons). A `media_source` node is
  therefore its own image message; the `directions` step (Maps button) remains a separate,
  adjacent step. The admin composes them as two steps.
- **Spoiler safety:** reuse the existing `media_spoiler_safe` + reveal-step gating so a
  venue photo is not sent before the booking's reveal step (a venue photo is a spoiler).
  A `media_source` node defaults to spoiler-gated unless flagged safe, matching current
  media behaviour.
- **Empty-image fallback:** if the matched venue has no `image_url` (admin never uploaded
  one), the node sends **no image** and, if it has body text, sends that as a normal text
  message; if it has neither text nor a resolvable image, the node is skipped (logged).
  Never send a broken/empty media payload.
- **Admin control (web):** a "Venue photo" `<select>` in `GameEditor`
  (`none | first_venue | second_venue | next_venue`), mirroring the `directionsTarget`
  control, shown for day-of custom flows.

### 4. The 4 custom-shape templates + seeds

The four `whatsapp_flows.custom_shape` templates are `activity`, `restaurant`,
`activity_restaurant`, `restaurant_activity`. Only `activity_restaurant` is seeded today.
Seed the missing three and add a **venue-photo step** to all four (shape-appropriate
`media_source`: single-venue shapes → `first_venue`; two-venue shapes → the reveal-time
venue). The photo step references a seeded placeholder `media_assets` row so it renders
before any real venue photo exists.

### 5. Home-page WhatsApp example (`PhoneChat.tsx`)

Add an image-bubble variant (a message whose content is an `<img>` styled as a WhatsApp
image message + an i18n caption) to the hardcoded `MESSAGES` sequence. It shows a **curated
placeholder** image (a seeded asset URL or a bundled placeholder), mystery-safe (no venue
name). i18n keys under `landing.phone.*` for the caption, added to both `nl.json` and
`en.json`.

### 6. Placeholder images (owned, safe)

Generate a small set of neutral, branded placeholder images (e.g. a gradient block with the
Novel mark / a generic "photo coming soon" tile) as owned assets. Store them as
`media_assets` rows in the seed. Zero licensing risk. Referenced by the template seeds and
the home-page bubble. Real photos replace them later through the upload UI.

## Error handling

| Condition | Behaviour |
|---|---|
| Upload fails (media route error) | Form shows the error; no image saved; rest of the form still submittable. |
| `media_source` set but matched venue has no `image_url` | Send node's text (if any) as a plain message, else skip the node; log; never send empty media. |
| Image not spoiler-safe before reveal | Gated by existing reveal logic — not sent early. |
| Placeholder asset missing at seed time | Seed is idempotent; creates the placeholder asset first, then references it. |

## Testing

- **API:** `image_asset_id`/`image_url` round-trip on activity/restaurant/partner
  create+update; invalid asset id rejected/ignored per existing validation.
- **Worker:** `media_source` resolves to the matched venue's `image_url` and yields an
  image payload in BOTH send paths (sweep + reply-engine); empty-image fallback sends text
  or skips; spoiler gating holds.
- **Web:** upload widget persists image in the 3 partner forms; `GameEditor` `media_source`
  select round-trips; `PhoneChat` renders the image bubble.

## Rollout

Additive: idempotent `ALTER TABLE`s (three entity image pairs + one node column), reused
media system, one new node capability, seed additions, and a landing-page bubble. No data
migration. Ships behind the normal prod deploy. Placeholder images carry no licensing risk;
real photos are admin-supplied post-merge.
