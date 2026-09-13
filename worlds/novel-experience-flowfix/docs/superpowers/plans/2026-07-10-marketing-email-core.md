# Marketing Email Core (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Working email marketing platform in the admin Marketing tab: bilingual templates, ad hoc + triggered sends through a real outbox, Resend delivery events, unsubscribe + suppression.

**Architecture:** Enqueue (API) and dispatch (worker `/tasks/dispatch-email`) are separated, mirroring the WhatsApp outbox pattern. Rendering snapshots happen at enqueue. Resend webhook events flow into an append-only `email_events` table. Spec: `docs/superpowers/specs/2026-07-10-marketing-email-core-design.md` — read it first; its §3 DDL is copied verbatim into Task 1.

**Tech Stack:** Express (services/api), pg, zod, vitest; worker task endpoints (services/worker); React + React Query + i18next (apps/web); `marked` (new dep, API only).

## Global Constraints

- Repo root: `C:\Users\ThomasCortebeeck\novel-experience-paperclip`, branch `feat/marketing-email-core`.
- **NEVER send real email.** All local/dev/test runs use `MAIL_TRANSPORT=capture` (or no `RESEND_API_KEY`). Never set `MAIL_TRANSPORT=resend` anywhere. This is a hook-enforced hard rail.
- Never commit `paperclip/*` files. Never push without explicit per-push approval (executor subagents must NOT push at all).
- Customer-facing copy (email templates, unsubscribe pages, seeds): **no em/en dashes (— –), no raw `YYYY-MM-DD` dates**, Novel voice per `docs/brand/VOICE-AND-TONE.md`. Admin-facing UI copy: normal i18n (nl + en), still dash-free by convention.
- Schema changes: append idempotent DDL to `services/api/src/db/schema.sql` (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS), dated block header comment. Apply manually to the local DB (podman container `novel-db`, database `novel`): `podman exec -i novel-db psql -U novel -d novel < services/api/src/db/schema.sql` (safe to re-run; must be idempotent).
- Append-only tables (`campaign_runs`, `email_events`, `email_outbox`, `user_consent_log`): never UPDATE/DELETE rows except columns the schema comments explicitly allow (e.g. `campaign_runs.run_status` transitions).
- Tests: vitest. Run unit tests per package with `pnpm -C services/api test`, `pnpm -C services/worker test`, `pnpm -C apps/web test`. Full gate at the end: `pnpm verify` from repo root.
- Commit after every task (git identity is already configured; end commit messages with the Claude co-author line).

---

### Task 1: Schema DDL

**Files:**
- Modify: `services/api/src/db/schema.sql` (append at end)

**Interfaces:**
- Produces: tables `marketing_templates`, `email_messages`, `email_events`, `email_suppressions` exactly as below — every later task depends on these column names.

- [ ] **Step 1: Append the DDL block** to the end of `schema.sql`, headed `-- ============ NOVA-310: Marketing email core (Phase 1) ============` and a pointer comment to the spec file. Copy the four CREATE TABLE statements **verbatim from spec §3.1–§3.4** (`docs/superpowers/specs/2026-07-10-marketing-email-core-design.md`), including `email_messages.headers JSONB` (per-recipient List-Unsubscribe headers rendered at enqueue), the three indexes on `email_messages`, the index on `email_events`, and the table comments about append-only rules (`email_events` rows are never updated or deleted; `email_messages` is a queue and MAY be updated).

- [ ] **Step 2: Apply twice to prove idempotency**

Run (twice): `podman exec -i novel-db psql -U novel -d novel < services/api/src/db/schema.sql`
Expected: both runs end without error (NOTICEs about existing objects are fine).

- [ ] **Step 3: Verify the tables exist**

Run: `podman exec novel-db psql -U novel -d novel -c "\d email_messages" -c "\d marketing_templates" -c "\d email_events" -c "\d email_suppressions"`
Expected: all four table definitions print with the spec's columns.

- [ ] **Step 4: Commit** — `git add services/api/src/db/schema.sql && git commit -m "feat(db): marketing email core tables (NOVA-310)"`

---

### Task 2: Shared trigger vocabulary

**Files:**
- Modify: `packages/shared/src/messaging-policy.ts` (OUTBOUND_TRIGGERS list ~line 113-177, plus the AllowedOutbound allowlist further down)
- Test: existing messaging-policy tests in `packages/shared` (find with `pnpm -C packages/shared test`; update snapshots/lists if they enumerate triggers)

**Interfaces:**
- Produces: `"payment_succeeded"` as a valid `OutboundTrigger`; an `AllowedOutbound` allowlist entry for it with `channel: "email"` and the transactional-style category used by `booking_confirmed`'s email entry (copy that entry's shape exactly, adjusting trigger + description: payment receipt/confirmation email after successful Stripe payment).

- [ ] **Step 1: Write failing test** (extend the existing messaging-policy test file; if none asserts membership, add):

```ts
it("includes payment_succeeded as a valid outbound trigger", () => {
  expect(OUTBOUND_TRIGGERS).toContain("payment_succeeded");
});
```

- [ ] **Step 2: Run** `pnpm -C packages/shared test` — expected: the new test FAILS.
- [ ] **Step 3: Implement** — add `"payment_succeeded"` to `OUTBOUND_TRIGGERS` (after `"booking_confirmed_whatsapp"`, with a doc comment: payment completed via Stripe checkout, fires email automations) and add the matching allowlist entry. Read the file's existing entries first and copy their exact structure.
- [ ] **Step 4: Run** `pnpm -C packages/shared test` — expected: PASS (fix any list-enumerating tests that legitimately now need the new value).
- [ ] **Step 5: Commit** — `feat(shared): payment_succeeded outbound trigger`

---

### Task 3: Email renderer (`renderMarketingEmail`)

**Files:**
- Create: `services/api/src/lib/marketing-email.ts`
- Modify: `services/api/package.json` (add dep: `pnpm -C services/api add marked`)
- Modify: `services/api/src/lib/email-templates.ts` (export the shared branded HTML shell — extract the outer layout wrapper both existing templates use into `export function emailShell(bodyHtml: string, lang: "nl" | "en"): string`; refactor the two existing renderers to use it; do NOT change their output otherwise)
- Test: `services/api/src/lib/__tests__/marketing-email.test.ts` (follow the existing test dir convention in services/api — check where email-templates tests live and colocate)

**Interfaces:**
- Consumes: `emailShell` (above).
- Produces:

```ts
export interface MarketingTemplateRow {
  template_key: string;
  kind: "marketing" | "transactional";
  subject_nl: string; subject_en: string;
  body_md_nl: string; body_md_en: string;
  cta_label_nl: string | null; cta_label_en: string | null;
  cta_url: string | null;
  utm_campaign: string | null;
}
export interface RenderParams {
  first_name?: string | null;
  booking_date?: string | null; // ALREADY humanized by caller, never ISO
  unsubscribe_url?: string | null; // required when kind === "marketing"
}
export interface RenderedEmail {
  subject: string;
  html: string;
  headers: Record<string, string>; // List-Unsubscribe(+Post) for marketing kind, else {}
}
export function renderMarketingEmail(
  tpl: MarketingTemplateRow, lang: "nl" | "en", params: RenderParams
): RenderedEmail;
export function appendUtm(url: string, campaign: string): string;
```

- [ ] **Step 1: Write failing tests** covering:

```ts
// 1. token substitution: body "Hoi {{first_name}}!" + {first_name:"Lena"} → html contains "Hoi Lena!"
// 2. missing first_name → greeting renders without a dangling token (no "{{" in output)
// 3. markdown: "**bold**" → "<strong>bold</strong>"; raw HTML in body ("<script>") is NOT passed through
// 4. CTA: cta_url "https://novel-experience.com/book" + utm_campaign "summer" →
//    html contains href with utm_source=novel&utm_medium=email&utm_campaign=summer
//    (appendUtm must preserve existing query params, use & when ? already present)
// 5. marketing kind + unsubscribe_url → footer link present AND
//    headers["List-Unsubscribe"] === "<https://api.novel-experience.com/unsubscribe?token=abc>" shape
//    AND headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click"
// 6. transactional kind → no unsubscribe footer, headers === {}
// 7. voice rules on FULL rendered html for a realistic template: expect(html).not.toMatch(/[—–]/);
//    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/); (mirror services/worker/src/__tests__/templates.test.ts)
// 8. marketing kind WITHOUT unsubscribe_url → throws (guard against unlawful marketing sends)
```

- [ ] **Step 2: Run** `pnpm -C services/api test -- marketing-email` — expected: FAIL (module not found).
- [ ] **Step 3: Implement** `marketing-email.ts`: pick `_nl`/`_en` fields by `lang` (fallback to the other language when empty, matching the worker's `buttonTitle` fallback philosophy); substitute `{{first_name}}` / `{{booking_date}}` (empty string when absent, then collapse `"Hoi !"`-style double spaces via one regex: replace `/\s+([!?.,])/g, "$1"`); render markdown with `marked.parse(body, { async: false, breaks: true })` after escaping raw HTML (`marked` does not sanitize — pre-escape `<` and `>` in the source markdown except nothing else is allowed: run the body through a 3-char HTML-escape before marked); CTA rendered as a branded `<a>` button appended after the body; unsubscribe footer paragraph (bilingual, on-voice: nl "Liever geen mails meer van ons? Schrijf je hier uit." / en "Rather not get these mails? Unsubscribe here." linking the unsubscribe_url); wrap in `emailShell`.
- [ ] **Step 4: Run** `pnpm -C services/api test` — expected: ALL api tests pass (including untouched email-templates tests, proving the shell extraction changed nothing).
- [ ] **Step 5: Commit** — `feat(api): marketing email renderer with UTM + unsubscribe headers`

---

### Task 4: Unsubscribe token + routes

**Files:**
- Create: `services/api/src/lib/unsubscribe.ts`
- Create: `services/api/src/routes/unsubscribe.ts`
- Modify: `services/api/src/index.ts` (env `UNSUBSCRIBE_SECRET` → deps; mount router — find where other routers mount and copy the pattern; this route is UNauthenticated)
- Modify: `.env.example` (document `UNSUBSCRIBE_SECRET`)
- Test: `services/api/src/lib/__tests__/unsubscribe.test.ts` + route tests colocated with existing route tests

**Interfaces:**
- Produces:

```ts
// lib/unsubscribe.ts
export function makeUnsubscribeToken(userId: number, secret: string): string; // "u.<id>.<hex hmac>"
export function verifyUnsubscribeToken(token: string, secret: string): number | null; // userId or null
// hmac = HMAC_SHA256(secret, "unsub:" + userId) hex; compare with crypto.timingSafeEqual
```
- Routes: `GET /unsubscribe?token=` → 200 HTML confirm page (bilingual, one form button POSTing the token; NO state change). `POST /unsubscribe` (accepts both `application/x-www-form-urlencoded` `token` field and `?token=` query, for RFC 8058 one-click) → verify; on success `UPDATE users SET marketing_opt_in=false, marketing_opt_in_at=now() WHERE user_id=$1` + `INSERT INTO user_consent_log (user_id, kind, marketing_opt_in) VALUES ($1,'marketing',false)` (check `user_consent_log` columns in schema.sql first and match them exactly) → 200 HTML confirmation. Invalid/missing token → 400. Repeat POST → 200 (idempotent no-op, same page).

- [ ] **Step 1: Write failing unit tests** — roundtrip (`verify(make(42)) === 42`), tampered id (`u.43.<hmac-for-42>` → null), garbage → null, wrong secret → null.
- [ ] **Step 2: Run** — expected FAIL. **Step 3: Implement lib.** **Step 4: Run** — expected PASS.
- [ ] **Step 5: Write failing route tests** (use the existing supertest/inject pattern from other route tests in services/api): GET returns 200 + contains `<form`; POST with valid token flips a seeded user's `marketing_opt_in` to false and appends exactly one consent-log row; second POST → 200 and still exactly one NEW row appended per POST is acceptable ONLY if the first assertion checks the flag — decide: consent log rows append per successful state CHANGE only (guard: skip INSERT when already false); assert repeat POST adds no second row. Bad token → 400.
- [ ] **Step 6: Run** — FAIL. **Step 7: Implement routes + mount + env.** Page copy on-voice, no dashes. **Step 8: Run** `pnpm -C services/api test` — PASS.
- [ ] **Step 9: Commit** — `feat(api): one-click unsubscribe (RFC 8058) with consent audit`

---

### Task 5: Audience builder — `hasBooked` + suppression exclusion

**Files:**
- Modify: `services/api/src/routes/marketing.ts` (filter builder ~lines 32-47; audience resolution queries ~lines 138, 455)
- Modify: `packages/shared/src/schemas.ts` IF the audience `filter_expr` zod schema lives there (search for `createdAfter`; wherever the filter schema is defined, add `hasBooked: z.boolean().optional()`)
- Test: extend the existing marketing route tests (find them via `pnpm -C services/api test -- marketing`)

**Interfaces:**
- Consumes: `email_suppressions` (Task 1).
- Produces: filter field `hasBooked` (boolean) in `filter_expr`; every marketing audience query additionally excludes suppressed emails: `AND lower(u.email) NOT IN (SELECT email FROM email_suppressions WHERE lifted_at IS NULL)` — put this in the shared builder so BOTH the estimate path and the send path get it. `marketing_opt_in = true` stays forced (do not touch that invariant).

- [ ] **Step 1: Write failing tests**: (a) filter `{hasBooked:true}` produces SQL containing `EXISTS` against `bookings` and matches only the seeded user WITH a booking; (b) `{hasBooked:false}` → `NOT EXISTS`; (c) a user whose email is in `email_suppressions` (reason `bounce`, `lifted_at` NULL) is excluded even with `marketing_opt_in=true`; (d) a `lifted_at IS NOT NULL` suppression does NOT exclude.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** in the builder (parameterized SQL only, matching the existing fields' style). **Step 4: Run** `pnpm -C services/api test` — PASS.
- [ ] **Step 5: Commit** — `feat(api): hasBooked audience filter + suppression exclusion`

---

### Task 6: Enqueue — real ad hoc runs + triggered helper

**Files:**
- Create: `services/api/src/lib/marketing-enqueue.ts`
- Modify: `services/api/src/routes/marketing.ts` (`POST /automations/:id/run` ~line 399: replace the `renderMarketingTemplate` stub path ~lines 519-560)
- Modify: `services/api/src/routes/billing.ts` (call trigger helper after the ledger INSERT in `checkout.session.completed`, and after the voucher UPDATE; wrap in try/catch that logs and never throws)
- Modify: the user-creation route (find it: search `INSERT INTO users` in `services/api/src/routes/`; call helper with `account_created`) and the booking-confirmed transition (the same place `deliverUserConfirmedEmail` is called from the partner-accept path — search `deliverUserConfirmedEmail` callers; call helper with `booking_confirmed`)
- Test: `services/api/src/routes/__tests__/` extend marketing tests + billing webhook test

**Interfaces:**
- Consumes: `renderMarketingEmail`, `makeUnsubscribeToken`, audience builder (Task 5), tables (Task 1).
- Produces:

```ts
// lib/marketing-enqueue.ts
export interface EnqueueDeps { db: Pool; unsubscribeSecret: string; apiBaseUrl: string; }
// Ad hoc: resolves audience, renders per-recipient, bulk INSERT email_messages.
// Returns counts. Creates/updates the campaign_runs row (running → done|failed).
export async function runAdhocEmailCampaign(
  deps: EnqueueDeps, automationId: number, triggeredBy: number | null,
  scheduledFor?: Date
): Promise<{ runId: number; enqueued: number; skipped: number }>;
// Triggered: looks up active triggered email automations for the event, enqueues
// for ONE user. NON-THROWING (catches + logs internally). ctx.bookingId used in dedupe key.
export async function enqueueTriggeredEmails(
  deps: EnqueueDeps, triggerEvent: "account_created" | "payment_succeeded" | "booking_confirmed",
  ctx: { userId: number; bookingId?: number | null; bookingDateIso?: string | null }
): Promise<void>;
```
- Dedupe keys (spec §3.2, exact formats): triggered `trig:<automationId>:<triggerEvent>:<bookingId ?? "u"+userId>`; ad hoc `run:<runId>:<userId>`. INSERT with `ON CONFLICT (dedupe_key) DO NOTHING`.
- Rules inside both paths: skip recipients with no email; `kind` comes from the template row; marketing kind → recipient must pass opt-in + suppression (ad hoc audience already guarantees it; triggered path must check `marketing_opt_in` itself for marketing templates and suppression for ALL kinds except `reason='complaint'` on transactional); unsubscribe token per recipient (`${apiBaseUrl}/unsubscribe?token=...`); `booking_date` param humanized with the same Intl approach as `email-templates.ts`'s local `formatDate` (reuse/export it — never pass ISO).

- [ ] **Step 1: Write failing tests**: ad hoc run with 2 opt-in users → 2 `email_messages` rows (pending, correct subject in each user's language) + campaign_run done with recipient_count 2; re-running the SAME campaign run helper twice → still 2 rows (dedupe); triggered `payment_succeeded` with an active triggered automation → 1 row; firing the same trigger for the same booking twice → 1 row; triggered automation with marketing-kind template + user `marketing_opt_in=false` → 0 rows; Stripe webhook integration test: simulate `checkout.session.completed` (copy the existing billing webhook test setup) with an active `payment_succeeded` automation → ledger row AND email_messages row; helper throwing (e.g. drop the table in a savepoint / pass broken pool) does NOT fail the webhook (200).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** lib + wire the three call sites + replace the stub in `/automations/:id/run` (keep the existing WhatsApp branch behavior untouched; only the email branch becomes real). Accept optional `scheduledFor` in the run body (zod: ISO datetime, must be future ≤ 90 days).
- [ ] **Step 4: Run** `pnpm -C services/api test` — PASS. Also run integration suite if DB-backed tests live there: `pnpm -C services/api test:integration`.
- [ ] **Step 5: Commit** — `feat(api): email enqueue pipeline (adhoc runs + lifecycle triggers)`

---

### Task 7: Worker mailer + `/tasks/dispatch-email`

**Files:**
- Create: `services/worker/src/mailer.ts` (mirror of `services/api/src/lib/mailer.ts` transport contract; add a header comment in BOTH files: "pairing rule: change together with <other path>")
- Modify: `services/worker/src/app.ts` (new task endpoint next to `POST /tasks/dispatch` ~line 375) and `services/worker/src/index.ts` (wire mailer dep like `sendWhatsApp`)
- Modify: `.env.example` + `services/worker/.env` contract docs (`MAIL_TRANSPORT` capture default locally)
- Test: `services/worker/src/__tests__/dispatch-email.test.ts`

**Interfaces:**
- Consumes: `email_messages` (Task 1).
- Produces:

```ts
// worker mailer
export interface WorkerMailer {
  send(msg: { to: string; subject: string; html: string; headers?: Record<string,string> })
    : Promise<{ id: string }>; // resend id | "captured:<n>" | "noop"
}
export function createMailerFromEnv(db: Pool): WorkerMailer; // MAIL_TRANSPORT: resend|capture|none
// app.ts task
// POST /tasks/dispatch-email  body { asOf?: string (UTC Z) }  auth x-worker-token
// → { ok: true, sent: n, failed: n, suppressed: n }
```
- Loop per spec §4.2: select ≤50 pending due rows ordered by `scheduled_for`; per row re-check suppression (`SELECT 1 FROM email_suppressions WHERE email=lower($1) AND lifted_at IS NULL` — and if the message kind is transactional, only `reason='bounce'` suppresses) → mark `delivery_status='suppressed', sent_at=now()`; else `mailer.send` with the row's stored `headers` JSONB (written at enqueue by Task 6 — headers contain the per-user unsubscribe token, so they cannot be regenerated at dispatch); throttle: `await sleep(600)` between REAL transport sends only (skip sleep in capture — keeps tests fast; branch on a `mailer.isReal` boolean exposed by `createMailerFromEnv`); finish with the guarded UPDATE from spec §4.2 (`WHERE id=$x AND sent_at IS NULL`).
- Capture transport INSERTs into `email_outbox (to_email, subject, html, template_id)` exactly like the API's capture (booking_id NULL is fine).

- [ ] **Step 1: Write failing tests** (mirror the style of existing `app.ts` task tests — in-memory pg mock or the repo's test DB helper, whichever existing worker tests use): dispatch with 2 pending rows in capture mode → both `sent` with `provider_message_id` starting `captured:` + 2 `email_outbox` rows; a row whose email is suppressed (bounce) → `suppressed`, no outbox row; transactional row with `complaint` suppression → SENT anyway; `asOf` earlier than `scheduled_for` → row untouched; auth: missing `x-worker-token` → 401.
- [ ] **Step 2: Run** `pnpm -C services/worker test -- dispatch-email` — FAIL.
- [ ] **Step 3: Implement** mailer + endpoint + index wiring.
- [ ] **Step 4: Run** `pnpm -C services/worker test` — full worker suite PASS.
- [ ] **Step 5: Commit** — `feat(worker): email dispatch task with suppression + capture transport`

---

### Task 8: Resend webhook

**Files:**
- Create: `services/api/src/lib/svix-verify.ts`
- Modify: `services/api/src/routes/webhooks.ts` (add `POST /resend` handler; register raw-body BEFORE express.json exactly like the WhatsApp handler — copy the registration mechanics from `whatsappWebhookHandler`, see how it's mounted in `index.ts`)
- Modify: `services/api/src/index.ts` (env `RESEND_WEBHOOK_SECRET` → deps), `.env.example`
- Test: `services/api/src/routes/__tests__/` next to the WhatsApp webhook tests

**Interfaces:**
- Consumes: `email_events`, `email_messages`, `email_suppressions` (Task 1).
- Produces:

```ts
// lib/svix-verify.ts
export function verifySvixSignature(args: {
  secret: string;            // "whsec_<base64>" — strip prefix, base64-decode for the HMAC key
  id: string;                // svix-id header
  timestamp: string;         // svix-timestamp header (unix seconds)
  rawBody: Buffer;
  signatureHeader: string;   // svix-signature: space-separated "v1,<base64sig>" entries
  toleranceSeconds?: number; // default 300
  now?: () => number;        // injectable for tests
}): boolean;
// expected sig = base64(HMAC_SHA256(key, `${id}.${timestamp}.${rawBody}`)); timing-safe compare
// against EACH space-separated v1 candidate; reject |now - timestamp| > tolerance.
```
- Handler behavior (spec §6): missing secret → 200 ack + log warn; bad signature → 401; event types `email.sent|delivered|delivery_delayed|bounced|complained|opened|clicked` → INSERT `email_events` with `provider_event_id = <svix-id header>` `ON CONFLICT (provider_event_id) DO NOTHING`, `provider_message_id = payload.data.email_id`, `occurred_at = payload.created_at`, `clicked_url = payload.data.click?.link ?? null`, full payload into `payload`; terminal denorm: `delivered|bounced|complained` → `UPDATE email_messages SET delivery_status=$1 WHERE provider_message_id=$2` (only overwrite when current status is `sent` or `delivered` — never regress a `bounced`); `bounced|complained` → `INSERT INTO email_suppressions (email, reason, detail) VALUES (lower($1), $2, $3) ON CONFLICT (email) DO NOTHING` with the recipient from `payload.data.to[0]`; unknown event types → 200 ignore.

- [ ] **Step 1: Write failing svix-verify unit tests**: construct a secret + body, compute the signature in the test with node crypto, assert verify true; flipped byte → false; stale timestamp (now − 400s) → false; multiple space-separated sigs where the second matches → true.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement lib.** **Step 4: Run** — PASS.
- [ ] **Step 5: Write failing handler tests** (sign real JSON fixtures for `email.delivered`, `email.bounced`, `email.clicked` — build fixtures from the Resend webhook payload shape: `{ type, created_at, data: { email_id, to: [..], click: { link } } }`): delivered → event row + message status `delivered`; duplicate same svix-id → single event row; bounced → suppression row + status `bounced`; a later `delivered` for a `bounced` message does NOT regress the status; bad signature → 401 + no rows.
- [ ] **Step 6: Run** — FAIL. **Step 7: Implement handler + mount + env.** **Step 8: Run** `pnpm -C services/api test` — PASS.
- [ ] **Step 9: Commit** — `feat(api): resend webhook with svix verification + event ingest`

---

### Task 9: Admin API — templates CRUD, test-send, overview

**Files:**
- Modify: `services/api/src/routes/marketing.ts` (new routes on the same router)
- Modify: `packages/shared/src/schemas.ts` (zod: `MarketingTemplateCreate`/`Patch` — subjects/bodies required non-empty for BOTH languages, `kind` enum, `status` enum, `goal`/`utm_campaign`/`cta_*` optional; `template_key` `^[a-z0-9_]{3,60}$`)
- Test: marketing route tests

**Interfaces:**
- Consumes: Tasks 1, 3, 6.
- Produces routes (admin-auth like the existing marketing routes):
  - `GET /templates` → list (all statuses, newest first)
  - `POST /templates` → create (status defaults `draft`)
  - `PATCH /templates/:id` → partial update incl. status transitions; archived templates are rejected by `POST /automations/:id/run` and by test-send
  - `POST /templates/:id/test-send` body `{ nonce: string }` → enqueues ONE immediate `email_messages` row to the **authenticated admin's own users.email** (look the admin up by their uid; 400 if the admin has no email), dedupe key `test:<template_key>:<adminUserId>:<nonce>`, bypasses opt-in, respects nothing else (it's the admin). Returns `{ enqueued: true }`.
  - `GET /overview` → `{ templates: [{ template_key, name, kind, status, queued, sent, failed, suppressed, delivered, bounced, complained, opened, clicked }], runs: [{ id, automationName, startedAt, recipientCount, runStatus, sent, delivered, bounced, opened, clicked }] }` — counts joined from `email_messages` (by template_key / campaign_run_id) and `email_events` (join through `provider_message_id`; count DISTINCT provider_message_id per event type so 5 opens by one reader count once).
  - Automation POST/PATCH validation: when `channel='email'`, `template_id` must equal an existing NON-archived `marketing_templates.template_key`; when `kind='triggered'`, `trigger_event` must be one of the three Phase 1 triggers.

- [ ] **Step 1: Write failing tests**: CRUD round-trip; invalid template_key → 400; test-send inserts row addressed to the admin's own email with the exact dedupe key (repeat same nonce → still 1 row); test-send on archived template → 400; automation create with unknown template_key → 400; overview returns correct counts for a seeded scenario (2 sent, 1 delivered event, 1 clicked from same message → clicked=1).
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** `pnpm -C services/api test` — PASS.
- [ ] **Step 5: Commit** — `feat(api): marketing template CRUD, test-send, overview metrics`

---

### Task 10: Admin UI — Marketing tab

**Files:**
- Create: `apps/web/src/components/admin/marketing/MarketingTab.tsx` (sub-tab nav + routing state)
- Create: `apps/web/src/components/admin/marketing/OverviewPanel.tsx`
- Create: `apps/web/src/components/admin/marketing/EmailTemplatesPanel.tsx` (list + editor + preview)
- Create: `apps/web/src/components/admin/marketing/AudiencesPanel.tsx`
- Create: `apps/web/src/components/admin/marketing/AutomationsPanel.tsx`
- Create: `apps/web/src/components/admin/marketing/voiceLint.ts` — `export function voiceLint(text: string): string[]` returning i18n keys for warnings: `/[—–]/` → `admin.marketing.lint.dash`, `/\d{4}-\d{2}-\d{2}/` → `admin.marketing.lint.isoDate`
- Modify: `apps/web/src/pages/AdminPage.tsx` (replace the marketing placeholder ~lines 1294-1300 with `<MarketingTab />`; add lazy import mirroring how UsersTab is imported ~line 13)
- Modify: `apps/web/src/locales/*` (find the i18n resource files by searching for `tabComingSoon`; add `admin.marketing.*` keys nl + en)
- Test: `apps/web/src/components/admin/marketing/__tests__/voiceLint.test.ts` + a render test for EmailTemplatesPanel (follow the existing GamesTab/UsersTab test patterns — check what exists under apps/web for component tests; if none exist for tabs, voiceLint unit test + typecheck suffice, note it in the commit body)

**Interfaces:**
- Consumes: Task 9 routes via `lib/api.ts` `api` client (React Query, keys `["admin","marketing","templates"]` etc.).
- UI structure:
  - MarketingTab: local `useState<"overview"|"emails"|"audiences"|"automations">`, secondary nav styled like the primary admin tab bar (reuse its classes).
  - Overview: table per template + table per run with the Task 9 payload; open-rate column header carries a "directional" tooltip/badge (i18n `admin.marketing.openRateHint`).
  - EmailTemplatesPanel: left = list with status chips (draft/active/archived) + "New template"; right = editor form: NL/EN paired fields (subject, body markdown textarea, CTA label), shared cta_url, kind select, goal input (datalist suggestion `purchase`), status select; voiceLint warnings rendered inline under each text field (amber, non-blocking); preview: two `<iframe srcDoc={...}>` (nl/en) fed by a small server endpoint added in this task — `POST .../templates/preview` (admin-auth, on the marketing router) accepting the unsaved template fields + lang and returning `{ subject, html }` rendered by the REAL `renderMarketingEmail` with placeholder params (first_name "Lena", unsubscribe href "#"). One renderer, zero client/server drift; no `marked` dependency in the web app. Add a route test beside Task 9's. The editor calls it debounced (500 ms) per language.
  - "Send test to my email" button (only when saved + not archived) generating a `crypto.randomUUID()` nonce.
  - AudiencesPanel: list + create/edit form for the existing audience CRUD (name, description, filter fields: language select, city input, created before/after date inputs, hasBooked tri-state select any/yes/no), shows `estimated_size` from the API response.
  - AutomationsPanel: list with status toggle (active/paused); create/edit: name, kind radio (triggered/adhoc), trigger_event select (the three triggers) OR audience select, template select (non-archived email templates); Run now button (adhoc only) → confirm dialog fetching/reusing estimated recipient count, on confirm calls `/automations/:id/run`, then links to Overview; run history table (campaign-runs filtered by automation).
- All customer-visible strings in templates are admin-authored; the UI chrome strings go through i18n (nl+en), dash-free.

- [ ] **Step 1: voiceLint TDD** — failing test (dash string → `["admin.marketing.lint.dash"]`, ISO date → isoDate key, clean string → `[]`), run FAIL, implement, run PASS.
- [ ] **Step 2: Build the five components + preview endpoint (+ its route test in services/api).**
- [ ] **Step 3: Wire AdminPage + i18n keys.** Run `pnpm -C apps/web test` and `pnpm -C apps/web typecheck` (or the repo's equivalent script names — check package.json) — PASS, no missing-key warnings.
- [ ] **Step 4: Browser proof** — with the stub-auth pair running (api: `E2E_TEST_MODE=1 API_PORT=8091 ADMIN_UIDS=e2e-user pnpm start`; web: vite `--mode e2e --port 4173`), load `/admin` → Marketing: create a template (watch voice lint fire on an em dash), preview renders both languages, create an adhoc automation on a seeded audience, Run now, then POST the worker dispatch-email task manually and see Overview counts move. Screenshot via the Playwright-createRequire trick (memory: novel-local-testing-tricks).
- [ ] **Step 5: Commit** — `feat(web): admin marketing tab (templates, audiences, automations, overview)`

---

### Task 11: Retention scrub + compliance docs + deploy wiring

**Files:**
- Modify: `services/worker/src/app.ts` (`handleRetention` ~line 42: add `UPDATE email_messages SET to_email='', subject='', html='' WHERE user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL) AND to_email <> ''` — same idempotent style as the existing statements)
- Modify: `docs/gdpr-data-map.md` (new processing purpose: marketing communications, legal basis consent via `marketing_opt_in`; processor: Resend Inc. (US, DPA + SCCs); data: email, first name, language, send/delivery metadata; retention: scrubbed with the standard 730-day anonymization sweep)
- Modify: `apps/web/src/pages/PrivacyPage.tsx` (BOTH nl and en CONTENT blocks: add marketing email section + Resend to the processors list — the file's header comment says it changes together with the data map)
- Modify: `.github/workflows/deploy.yml` — dev API+worker jobs: add `MAIL_TRANSPORT=capture` env (pin, mirroring `WHATSAPP_TRANSPORT`); prod API job: add secrets `RESEND_WEBHOOK_SECRET=resend-webhook-secret:latest`, `UNSUBSCRIBE_SECRET=unsubscribe-secret:latest`, and prod worker: `RESEND_API_KEY=resend-api-key:latest`, `RESEND_FROM` env var, `MAIL_TRANSPORT=resend` **with the same warning comment style the prod WhatsApp block uses** (real sends; secrets must exist in Secret Manager before deploy — see spec §12 checklist)
- Modify: `infra/README.md` (append the go-live checklist from spec §12 verbatim under a "Marketing email go-live" heading)
- Test: worker retention test extension (anonymized user's email_messages row is scrubbed; non-anonymized untouched)

- [ ] **Step 1: Failing retention test → implement → pass** (`pnpm -C services/worker test`).
- [ ] **Step 2: Docs edits** (data map + privacy page nl/en + infra README). `pnpm -C apps/web typecheck` passes.
- [ ] **Step 3: deploy.yml edits** — review the diff carefully against the existing WhatsApp secret wiring; do NOT touch the WhatsApp lines.
- [ ] **Step 4: Commit** — `feat(ops): retention scrub, GDPR docs, deploy wiring for marketing email`

---

### Task 12: Full verify + demo seed

**Files:**
- Create: `services/api/src/db/schema.sql` gets NOTHING new here; instead create scratchpad seed (NOT committed): a welcome template + a `payment_succeeded` transactional receipt template + one adhoc automation, used for the demo below
- Modify: only what failures require

- [ ] **Step 1:** `pnpm verify` from repo root — everything green (lint, typecheck, all unit tests). Fix regressions.
- [ ] **Step 2:** Integration suites where present: `pnpm -C services/api test:integration`, worker equivalent.
- [ ] **Step 3:** End-to-end capture demo against the local stack (worker on :8081, api on :8091): seed templates/automation via the admin API, run adhoc, `POST :8081/tasks/dispatch-email` with `x-worker-token` — verify `email_outbox` rows contain UTM links + unsubscribe link, `email_messages` all `sent`, Overview shows the counts. Simulate a signed Resend `email.bounced` webhook → suppression row → enqueue again → dispatch marks `suppressed`.
- [ ] **Step 4: Commit** any fixes — `test: marketing email full verify fixes`. STOP: do not push; report for per-push approval.
