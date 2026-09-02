# Marketing email UX enhancements — design

- **Date**: 2026-07-11
- **Status**: approved in chat 2026-07-11 (3 design forks answered)
- **Builds on**: Phase 1 email platform (branch feat/marketing-email-core / PR #36).
  This work is on branch `feat/marketing-email-ux` off that line.
- **Not**: Phase 2 attribution/GTM (separate branch, paused at 5/10).

## Goal

Operator feedback on the live Marketing tab. Six improvements to the email platform:

1. **Test-send: recipient input + fix.** Currently `POST /templates/:id/test-send`
   only targets the admin's own `users.email` and returns `admin_has_no_email` (400)
   when that is blank — the "Test send failed" the operator hit. Add an optional
   recipient email field; validate it; default to the admin's own address.
2. **Richer editor (markdown + insert toolbar, NOT WYSIWYG).** A toolbar on the
   template body: upload image (via the existing `media.ts` storage route) → insert
   `![alt](url)`; insert link; insert linked image `[![alt](img)](href)`; insert
   video (a thumbnail image linked to the video URL — email cannot play inline); a
   dynamic-variable picker inserting `{{token}}`.
3. **Expanded dynamic variables.** Grow the render token set beyond
   `{{first_name}}`/`{{booking_date}}` to `{{last_name}}`, `{{city}}`,
   `{{last_booking_date}}` (humanized), plus keep `{{cta_url}}`. The enqueue path
   must supply these per recipient.
4. **Admin-selectable triggers.** The automation form must let admins pick the
   `trigger_event` from the wired lifecycle events (account_created,
   payment_succeeded, booking_confirmed) on both create and edit — currently the
   trigger is not choosable. New event *types* still require code to fire (governance
   allowlist) — the dropdown offers only wired triggers.
5. **Filters / search bar** on the Emails, Automations, and Audiences panels: free-
   text name search + kind/status filters + an "include archived" toggle.
6. **Prune the debris.** Delete the test/demo templates + automations + audiences
   from the local dev DB, keep only five seeds: **welcome**, **payment thank-you**,
   **booking-confirmed** (triggered) + **newsletter**, **new-feature** (adhoc).
   Append-only rows (campaign_runs/email_events/email_messages) that FK-reference a
   debris row are archived, not deleted, per §24.2.

## What exists (build on it)

- `services/api/src/routes/marketing.ts` — `POST /templates/:id/test-send`
  (`admin_has_no_email` at the no-email branch; dedupe `test:<key>:<adminId>:<nonce>`);
  automations CRUD with `trigger_event` validated against the Phase 1 allowlist
  (account_created/payment_succeeded/booking_confirmed) already; templates CRUD.
- `services/api/src/lib/marketing-email.ts` — `substituteTokens` (`{{first_name}}`,
  `{{booking_date}}`, `{{cta_url}}`) + `renderMarketingEmail`.
- `services/api/src/lib/marketing-enqueue.ts` — builds render params per recipient
  (currently first_name + booking_date). Expanding tokens touches this.
- `services/api/src/routes/media.ts` — existing storage/upload route (flows-v2 media);
  reuse for editor image upload.
- `apps/web/src/components/admin/marketing/{EmailTemplatesPanel,AutomationsPanel,AudiencesPanel}.tsx`
  — Phase 1 UI. `voiceLint.ts` lints copy.
- Shared trigger vocabulary: `packages/shared/src/messaging-policy.ts`
  `OUTBOUND_TRIGGERS`; the three email triggers are the Phase 1 subset.

## 1. Test-send recipient (API + UI)

- API: `test-send` body gains optional `to: string` (zod `.email()`). If present, send
  there; else default to the admin's own `users.email`. If neither yields an email →
  `400 no_recipient` with a clear message. Everything else (dedupe key uses the
  resolved recipient, capture-safe, suppression check from Phase 1) unchanged.
- UI (`EmailTemplatesPanel`): an email input beside "Send test to my email"
  (prefilled with the admin's email when known), and the button reads "Send test".
  Surface `{enqueued:false, reason:'suppressed'}` and validation errors inline. Note
  in the UI copy that delivery to an inbox needs real Resend (locally it captures).

## 2 + 3. Rich editor toolbar + expanded tokens

- **Tokens (render + enqueue):**
  - `marketing-email.ts` `substituteTokens` gains `{{last_name}}`, `{{city}}`,
    `{{last_booking_date}}` (humanized, never ISO — reuse `formatDate`); unknown
    `{{tokens}}` render empty and are collapsed (existing whitespace-collapse).
  - `RenderParams` gains `last_name?`, `city?`, `last_booking_date?`.
  - `marketing-enqueue.ts`: the per-recipient SELECT adds `last_name`, `city`, and the
    latest booking date (`MAX(bookings.date)` or `user_experience_history` last
    `done_at`); pass them into the params. Missing values render empty.
  - A single source-of-truth `MARKETING_TOKENS` list (token id + nl/en label) shared
    by the renderer and the UI picker so they never drift.
- **Editor toolbar (`EmailTemplatesPanel`):** a small button row above each body
  textarea (nl + en) that inserts at the caret:
  - Bold / italic / link (markdown), heading, bullet list — plain markdown snippets.
  - Image: opens a file picker → uploads via `media.ts` → inserts `![alt](url)`.
  - Linked image: image upload + a URL prompt → `[![alt](url)](href)`.
  - Video: a URL prompt (+ optional thumbnail upload) → inserts a thumbnail image
    linked to the video URL, or a text link if no thumbnail.
  - Variable: a dropdown from `MARKETING_TOKENS` → inserts `{{token}}`.
  Insertion is a controlled-textarea caret splice; voiceLint still runs. The preview
  (Phase 1 `/templates/preview`) already renders markdown → images/links/linked-images
  work in preview for free once inserted.

## 4. Admin-selectable triggers (UI)

- `AutomationsPanel`: when kind = triggered, render a `trigger_event` `<select>`
  populated from a shared list of the wired email triggers (account_created,
  payment_succeeded, booking_confirmed) with friendly nl/en labels, on BOTH create and
  edit (currently the trigger is fixed/label-only). The API already validates the
  value. A short helper line: new event types need engineering to fire.

## 5. Filters / search (UI)

- A shared `<MarketingFilterBar>` (name search input + selects) atop Emails,
  Automations, Audiences lists. Filters: text (name/template_key contains), kind
  (email panels: marketing/transactional; automations: triggered/adhoc), status
  (draft/active/archived/paused as applicable) + an "include archived" toggle
  (default off → archived hidden). Client-side filtering over the already-fetched
  lists (lists are small); i18n nl+en, dash-free.

## 6. Debris cleanup + essential seeds

- **Seeds (schema.sql):** add an idempotent seed block creating the five canonical
  templates + their automations if absent (`ON CONFLICT (template_key) DO NOTHING`):
  - `welcome` (transactional-or-marketing? → marketing, triggered on account_created),
  - `payment_thank_you` (transactional, triggered on payment_succeeded),
  - `booking_confirmed` (transactional, triggered on booking_confirmed),
  - `newsletter` (marketing, adhoc — example on an audience),
  - `new_feature` (marketing, adhoc — example on an audience).
  On-voice bilingual copy (no dashes, no ISO dates). The three triggered ones get an
  active automation each; the two adhoc ones an automation pointing at a sample
  audience.
- **Local dev DB cleanup (operator-approved):** a one-off, reviewed SQL script
  (scratchpad, not committed) run against podman `novel-db`: archive any
  automations/templates referenced by append-only `campaign_runs`, then delete the
  remaining debris automations, audiences, and templates whose `template_key` is not
  one of the five essentials (and the obvious test patterns: `mk-%`, `wiring-%`,
  `pw_proof%`, `tpl%`, `Playwright%`). Print counts before/after. `email_messages`/
  `email_events`/`campaign_runs` are append-only → left intact (or their debris left
  as historical rows). Deletion is explicitly operator-approved.

## Testing

- API: test-send with `to` → row addressed there; invalid `to` → 422; no `to` + admin
  no email → 400 no_recipient; suppressed recipient surfaced. Token expansion:
  `renderMarketingEmail` substitutes the new tokens + omits unknowns; enqueue supplies
  last_name/city/last_booking_date (integration). Automation trigger validation
  unchanged (already tested).
- Web: toolbar caret-splice inserts the right markdown for each action (unit on the
  splice helper); token picker inserts `{{token}}`; filter bar filters the list by
  name/kind/status/include-archived; trigger select shows the three triggers and
  submits the chosen value. voiceLint still fires.
- Cleanup script is manual (not a unit test); its before/after counts are the evidence.

## Out of scope

- WYSIWYG/block editor (chose markdown + toolbar).
- Admin-defined brand-new event types (governance; only wired triggers are offered).
- Server-side send of the test to arbitrary recipients in prod without Resend
  domain verification (delivery still requires go-live; capture locally).
- Multi-language token values beyond what the user row carries.
