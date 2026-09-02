# Marketing Web Push (FCM) — Phase 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add web push (FCM) as a third marketing channel on the SAME templates → automations → enqueue → outbox → worker-dispatch pipeline as email, opt-in via a profile toggle, governed by the existing messaging-policy hard rail.

**Architecture:** Reuse Phase 1's marketing model — extend `marketing_templates.channel` / `automations.channel` to `push`, add `push_subscriptions` (per-device FCM tokens) + `push_messages` (outbox mirroring `email_messages`) + `user_channel_prefs.push_enabled`. Web registers FCM tokens via a service worker; the worker drains `push_messages` and sends via FCM HTTP v1, gated by a `PUSH_TRANSPORT=capture` safety rail (the only guard against real sends). Two lanes only: transactional lifecycle triggers (allowlisted) + admin marketing broadcasts (opt-in gated). No autonomous/drip.

**Tech Stack:** Express + pg + zod + vitest (services/api); worker (services/worker) + Firebase Admin FCM HTTP v1; React + React Query + i18next + Vitest/Testing-Library (apps/web) + `firebase/messaging`.

## Global Constraints

- Repo root `C:\Users\ThomasCortebeeck\novel-experience-paperclip`, branch `feat/marketing-web-push` (off `develop`). Spec: `docs/superpowers/specs/2026-07-12-marketing-web-push-design.md` — read it first.
- Never `git push`; never stage/commit `paperclip/*` (stray `ceo.mjs`/`supervise.mjs`); stage only your task's files explicitly. Commit messages end with `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- **Hard rail (messaging governance):** outbound originates ONLY from an `AUTOMATED_MESSAGE_ALLOWLIST` trigger (transactional, template-only) or an admin `audience_broadcast` (marketing, `marketing_opt_in` gated). Enforce via `assertOutboundAllowed` / `assertAudienceSendAllowed`. No nurture/re-engagement/drip.
- **`PUSH_TRANSPORT=capture` is the ONLY guard against real FCM sends** (mirrors `MAIL_TRANSPORT`). `resolvePushTransport` returns `fcm` only when a real credential is set AND `PUSH_TRANSPORT` is unset. Dev pins capture; only prod worker sends. E2E forces capture.
- Customer/admin-facing copy: no em/en dashes (— –), no raw `YYYY-MM-DD`, Novel voice, bilingual nl+en i18n. Run the apps/web i18n check.
- Append-only tables never UPDATE/DELETE except where schema comments allow. Schema changes: append idempotent DDL to `services/api/src/db/schema.sql` (NOVA-313 block), apply to local DB with `podman exec -i novel-db psql -U novel -d novel < services/api/src/db/schema.sql` (run twice to prove idempotent).
- Tests: vitest. `pnpm -C services/api test`, `pnpm -C apps/web test`, `pnpm -C services/worker test`. DB-backed API integration gated by `RUN_DB_TESTS=1`. Final gate: `pnpm verify` from root.
- Commit after every task.

## File Structure

- `services/api/src/db/schema.sql` — NOVA-313 block (channel CHECK extensions + `push_subscriptions` + `push_messages` + `user_channel_prefs.push_enabled`).
- `packages/shared/src/messaging-policy.ts` — 4 `push` allowlist rows + push template ids.
- `packages/shared/src/marketing-tokens.ts` — reused as-is (token catalog).
- `services/api/src/routes/me.ts` — `POST`/`DELETE /me/push-subscriptions`; `pushEnabled` in `PATCH /me/consent` + `/me/profile` projection.
- `services/api/src/lib/marketing-push.ts` (new) — render a push template (title/body/deep-link, token substitution).
- `services/api/src/lib/marketing-enqueue.ts` — `enqueueTriggeredPush` + adhoc push broadcast (generalize).
- `services/worker/src/push-sender.ts` (new) + `services/worker/src/app.ts` — `resolvePushTransport`, `POST /tasks/dispatch-push`, retention token scrub.
- `apps/web/public/firebase-messaging-sw.js` (new) — FCM service worker.
- `apps/web/src/lib/push.ts` (new) — `isPushSupported`/`enablePush`/`disablePush`/`onForegroundMessage`.
- `apps/web/src/pages/ProfilePage.tsx` — push toggle. `apps/web/index.html` — CSP FCM hosts.
- `apps/web/src/components/admin/marketing/*` — channel selector on templates/automations; overview push columns.
- `docs/messaging-governance.md`, `docs/gdpr-data-map.md`, `.github/workflows/deploy.yml`, `.env.example` — governance sign-off, data map, deploy wiring.

---

### Task 1: Schema — channel extensions + push tables (NOVA-313)

**Files:**
- Modify: `services/api/src/db/schema.sql` (append)

**Interfaces:**
- Produces: `marketing_templates.channel` CHECK `('email','push')`; `automations.channel` CHECK `('whatsapp','email','push')`; table `push_subscriptions` (id, user_id, fcm_token UNIQUE, user_agent, created_at, last_seen_at, revoked_at) + partial index on active; table `push_messages` (per spec §4.3) + pending index; `user_channel_prefs.push_enabled BOOLEAN NOT NULL DEFAULT FALSE`.

- [ ] **Step 1: Append the NOVA-313 block** headed `-- ============ NOVA-313: Marketing web push (FCM) — Phase 3 ============` with the exact DDL from spec §4.1–§4.4. The two CHECK swaps use `ALTER TABLE ... DROP CONSTRAINT IF EXISTS <name> ; ADD CONSTRAINT ... CHECK (...)` (idempotent) — read the existing constraint names first (`marketing_templates_channel_check`, `automations_channel_check`).
- [ ] **Step 2: Apply twice** — `podman exec -i novel-db psql -U novel -d novel < services/api/src/db/schema.sql` (both exit 0; second run only "already exists"/"NOTICE").
- [ ] **Step 3: Verify** — `podman exec novel-db psql -U novel -d novel -c "\d push_subscriptions" -c "\d push_messages" -c "\d marketing_templates" -c "\d user_channel_prefs"` shows the tables/columns + the extended channel CHECKs.
- [ ] **Step 4: Commit** — `feat(db): web push tables + channel extensions (NOVA-313)`

---

### Task 2: Shared messaging-policy — push allowlist rows

**Files:**
- Modify: `packages/shared/src/messaging-policy.ts`
- Test: the existing messaging-policy test file (find it under `packages/shared/**/__tests__` or `*.test.ts`)

**Interfaces:**
- Consumes: `AUTOMATED_MESSAGE_ALLOWLIST`, `MessageChannel` (`push` already in `MESSAGE_CHANNELS`).
- Produces: 4 new allowlist rows `{ trigger, channel:'push', category:'transactional', initiator:'system_event', audience:'customer', templateId }` for `account_created`→`user_welcome_push`, `booking_created`→`user_booking_received_push`, `booking_confirmed`→`user_booking_confirmed_push`, `payment_succeeded`→`user_payment_succeeded_push`. `assertOutboundAllowed('booking_confirmed','push')` now returns a row.

- [ ] **Step 1: Write failing tests** — `isOutboundAllowed('booking_confirmed','push')===true`; `isOutboundAllowed('payment_succeeded','push')===true`; `assertOutboundAllowed('day_of_reveal','push')` THROWS (day-of is WhatsApp-only, not push-allowlisted); each of the 4 rows is `transactional`. Keep the existing email/whatsapp assertions green.
- [ ] **Step 2: Run** `pnpm -C packages/shared test` (or the repo's shared test command) — FAIL.
- [ ] **Step 3: Implement** — add the 4 rows in the allowlist near their email siblings, each with a `when:` note "(mirrors the email trigger; operator-approved 2026-07-12, web-push Phase 3)".
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(shared): web push allowlist rows (mirror email triggers)`

---

### Task 3: API — push subscriptions + pushEnabled

**Files:**
- Modify: `services/api/src/routes/me.ts` (add `POST`/`DELETE /me/push-subscriptions`; `pushEnabled` in `PATCH /me/consent` + `/me/profile`)
- Test: extend the me.ts route tests (mirror the advertising/marketing opt-in tests)

**Interfaces:**
- Consumes: `push_subscriptions`, `user_channel_prefs.push_enabled` (Task 1).
- Produces:
  - `POST /me/push-subscriptions { token: string, userAgent?: string }` → upsert `push_subscriptions` (`ON CONFLICT (fcm_token)` set `last_seen_at=now()`, `revoked_at=NULL`, `user_id=$`), then `UPDATE user_channel_prefs SET push_enabled=true` (upsert the prefs row). 202/200 `{ ok:true }`.
  - `DELETE /me/push-subscriptions { token?: string }` → stamp `revoked_at=now()` for that token (or all of the user's), then if no active tokens remain set `push_enabled=false`. `{ ok:true }`.
  - `PATCH /me/consent` accepts optional `pushEnabled: boolean` (non-boolean → 422). `/me/profile` projection returns `pushEnabled`.

- [ ] **Step 1: Write failing tests** — POST with a token inserts a subscription + flips `push_enabled` true; POST same token again refreshes (no dupe, `revoked_at` cleared); DELETE with the token revokes it + flips `push_enabled` false when none remain; DELETE with another active token present keeps `push_enabled` true; `/me/profile` returns `pushEnabled`; `pushEnabled` non-boolean on PATCH → 422.
- [ ] **Step 2: Run** `pnpm -C services/api test -- me` — FAIL.
- [ ] **Step 3: Implement** — mirror the marketing/advertising opt-in transactional style (`withTransaction`); token is validated as a non-empty string (`z.string().min(1).max(4096)`).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(api): push subscription register/revoke + pushEnabled in /me`

---

### Task 4: Web — FCM service worker + push lib

**Files:**
- Create: `apps/web/public/firebase-messaging-sw.js`, `apps/web/src/lib/push.ts`
- Modify: `apps/web/index.html` (CSP FCM hosts), `.env.example` (`VITE_FIREBASE_VAPID_KEY`)
- Test: `apps/web/src/lib/__tests__/push.test.ts`

**Interfaces:**
- Consumes: `apps/web/src/lib/firebase.ts` (app), `apps/web/src/lib/api.ts` (`api.post`/`api.delete`).
- Produces:
```ts
export function isPushSupported(): boolean;                 // Notification+serviceWorker+PushManager+secure ctx
export async function enablePush(): Promise<'granted'|'denied'|'unsupported'>;
export async function disablePush(): Promise<void>;
export function onForegroundMessage(cb: (m: { title?: string; body?: string }) => void): () => void;
```
`enablePush`: `isPushSupported()` guard → `Notification.requestPermission()` → on granted, register the SW + `getToken(messaging, { vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY, serviceWorkerRegistration })` → `api.post('/me/push-subscriptions', { token, userAgent: navigator.userAgent })`. `disablePush`: `deleteToken()` + `api.delete('/me/push-subscriptions', { token })`. `firebase/messaging` dynamically imported.

- [ ] **Step 1: Write failing tests** — mock `Notification`, `navigator.serviceWorker`, and the messaging module: `isPushSupported()` false when APIs absent, true when present; `enablePush()` returns `'unsupported'` without APIs; on granted permission it calls `getToken` then posts the token to `/me/push-subscriptions` and resolves `'granted'`; on denied it resolves `'denied'` and posts nothing; `disablePush()` calls `deleteToken` + DELETE.
- [ ] **Step 2: Run** `pnpm -C apps/web test -- push` — FAIL.
- [ ] **Step 3: Implement** `push.ts` (dynamic import of `firebase/messaging`, guards, api calls) + `firebase-messaging-sw.js` (`importScripts` the FCM compat SW libs or use the modular SW pattern already compatible with the app's firebase version; `onBackgroundMessage` → `showNotification(title,{ body, data:{ deep_link } })`; `notificationclick` → focus/open `deep_link`). Add `VITE_FIREBASE_VAPID_KEY` to `.env.example` (public, not secret). Extend index.html CSP `connect-src` with `https://fcm.googleapis.com https://*.googleapis.com`.
- [ ] **Step 4: Run** — PASS + `pnpm -C apps/web typecheck`.
- [ ] **Step 5: Commit** — `feat(web): FCM service worker + push registration lib`

---

### Task 5: Web — profile push toggle

**Files:**
- Modify: `apps/web/src/pages/ProfilePage.tsx` (communication-preferences section), i18n `en.json`/`nl.json`
- Test: extend `ProfilePage` test

**Interfaces:**
- Consumes: `enablePush`/`disablePush`/`isPushSupported` (Task 4), `PATCH /me/consent` (pushEnabled), `/me/profile` `pushEnabled` (Task 3).

- [ ] **Step 1: Write failing tests** — toggling push ON calls `enablePush()` and, on `'granted'`, the pref shows enabled; toggling OFF calls `disablePush()`; when `isPushSupported()` is false the toggle renders disabled with a hint; a `'denied'` result surfaces the blocked-permission hint and leaves the toggle off. Mock `../lib/push`.
- [ ] **Step 2: Run** `pnpm -C apps/web test -- ProfilePage` — FAIL.
- [ ] **Step 3: Implement** — a `ToggleSwitch` mirroring the marketing/whatsapp toggles; `handlePush(v)` → `v ? enablePush() : disablePush()`, reflect the result; hydrate initial state from `/me/profile` `pushEnabled`. New i18n keys `profile.commPrefsPush{Label,Hint,Blocked,Unsupported}` nl+en, dash-free.
- [ ] **Step 4: Run** `pnpm -C apps/web test` + `typecheck` + `i18n:check` — PASS.
- [ ] **Step 5: Commit** — `feat(web): profile web-push opt-in toggle`

---

### Task 6: API — enqueue push (triggered + adhoc)

**Files:**
- Create: `services/api/src/lib/marketing-push.ts` (render title/body/deep-link)
- Modify: `services/api/src/lib/marketing-enqueue.ts`
- Test: extend the marketing-enqueue tests + a RUN_DB_TESTS push-enqueue integration test

**Interfaces:**
- Consumes: `push_subscriptions`, `push_messages` (Task 1); `assertOutboundAllowed`/`assertAudienceSendAllowed` (Task 2); `MARKETING_TOKENS` + substitution (existing); `marketing_templates` push rows.
- Produces:
```ts
// marketing-push.ts
export function renderPush(tpl, params, locale): { title: string; body: string; deepLink?: string };
// marketing-enqueue.ts
export async function enqueueTriggeredPush(deps, trigger, ctx): Promise<{ enqueued: number }>;
```
Triggered: for a `push`-channel active `triggered` automation whose `trigger_event===trigger`, resolve the user's active `push_subscriptions`; `assertOutboundAllowed(trigger,'push')`; insert one `push_messages` row per subscription with `dedupe_key='trig:'+trigger+':'+userId+':'+subId+':'+automationId`. Adhoc: extend the existing adhoc runner so a `push`-channel automation fans the audience (filtered to `marketing_opt_in` for marketing kind — `assertAudienceSendAllowed`) to each recipient's active subscriptions, `dedupe_key='run:'+runId+':'+subId`.

- [ ] **Step 1: Write failing tests** — `renderPush` substitutes `{{first_name}}` into title/body and returns `cta_url` as `deepLink`, strips markdown to plain text; (integration, RUN_DB_TESTS) `enqueueTriggeredPush('booking_confirmed', {userId,bookingId})` with an active push automation + 2 device tokens → 2 `push_messages` rows (right title/body/kind, dedupe distinct per sub); a user with `push_enabled=false`/no active tokens → 0 rows; a duplicate call → no new rows (dedupe); an adhoc marketing push run only enqueues to `marketing_opt_in` users' subscriptions.
- [ ] **Step 2: Run** `pnpm -C services/api test -- enqueue` (+ RUN_DB_TESTS) — FAIL.
- [ ] **Step 3: Implement** — `renderPush` (reuse token substitution + a markdown-to-text strip); generalize enqueue with a channel switch, guarded by the messaging policy; non-throwing on the triggered path (mirror `enqueueTriggeredEmails`).
- [ ] **Step 4: Run** — PASS (both).
- [ ] **Step 5: Commit** — `feat(api): enqueue web push (triggered + adhoc), policy-gated`

---

### Task 7: Worker — dispatch-push + capture rail

**Files:**
- Create: `services/worker/src/push-sender.ts` (`resolvePushTransport`, FCM HTTP v1 send)
- Modify: `services/worker/src/app.ts` (`POST /tasks/dispatch-push`)
- Test: `services/worker/src/__tests__/*` dispatch-push tests

**Interfaces:**
- Consumes: `push_messages`, `push_subscriptions` (Task 1).
- Produces:
```ts
export type PushTransport = 'fcm' | 'capture' | 'none';
export function resolvePushTransport(env): PushTransport;   // 'fcm' only if credential set AND PUSH_TRANSPORT unset; capture/none per env
export async function sendPush(transport, msg, token): Promise<{ ok: boolean; providerId?: string; invalidToken?: boolean; error?: string }>;
// app.ts: POST /tasks/dispatch-push (x-worker-token) drains pending push_messages
```
Dispatch: select pending `push_messages` (join active `push_subscriptions` for the token); per row `sendPush`; success → `sent`+`sent_at`+`provider_message_id`; `invalidToken` → message `revoked` + stamp `push_subscriptions.revoked_at`; other error → `failed`+`error_message`. Throttled + idempotent (`sent_at` guard). Capture: mark `sent` with a capture marker, never call FCM.

- [ ] **Step 1: Write failing tests** — `resolvePushTransport` returns `capture` when `PUSH_TRANSPORT=capture` even if a credential is set; returns `fcm` only when credential set AND unset var; capture-mode dispatch marks a pending row `sent` without calling the FCM sender (inject a spy); an `invalidToken` FCM result marks the message `revoked` AND the subscription `revoked_at`; a transient error → `failed` + `error_message`; a second dispatch does not re-send a `sent` row. Then `pnpm -C services/worker typecheck` must pass.
- [ ] **Step 2: Run** `pnpm -C services/worker test -- push` — FAIL.
- [ ] **Step 3: Implement** — `push-sender.ts` (transport resolver + FCM HTTP v1 via Firebase Admin/service account, injectable sender for tests) + the dispatch handler in app.ts (mirror `handleDispatchEmail`, injectable `sendImpl`/`sleepImpl`).
- [ ] **Step 4: Run** `pnpm -C services/worker test` + `typecheck` — PASS.
- [ ] **Step 5: Commit** — `feat(worker): dispatch-push via FCM + PUSH_TRANSPORT capture rail`

---

### Task 8: Admin UI — channel selector + push composer

**Files:**
- Modify: `apps/web/src/components/admin/marketing/{EmailTemplatesPanel,AutomationsPanel,OverviewPanel,MarketingFilterBar}.tsx` (+ any shared types), i18n `en.json`/`nl.json`
- Modify: `services/api/src/routes/marketing.ts` (templates/automations accept `channel`; validate push against the shared channel list) if not already
- Test: extend the relevant panel tests + a marketing route test for channel validation

**Interfaces:**
- Consumes: `marketing_templates.channel`/`automations.channel` (Task 1); the push allowlist (Task 2).
- Produces: template editor + automation form gain a `channel` selector (`email` | `push`); a push template shows **title / body / deep-link** fields (no email markdown toolbar); overview renders push rows with sent/failed (no open/click); `MarketingFilterBar` gains a channel filter.

- [ ] **Step 1: Write failing tests** — the template editor with channel `push` renders title/body/deep-link (not the email toolbar) and submits `channel:'push'`; the automation form offers `push` and submits it with a trigger; the filter bar filters by channel; the API rejects an automation whose `channel` is not in the shared allowlist (`push`/`email`) with 422; overview shows a push row's sent count.
- [ ] **Step 2: Run** `pnpm -C apps/web test -- marketing` and `pnpm -C services/api test -- marketing` — FAIL.
- [ ] **Step 3: Implement** — the channel selector (default email; switching to push swaps the editor body fields), validation against the shared channel list, overview/filters. i18n nl+en, dash-free.
- [ ] **Step 4: Run** — PASS + typecheck + i18n:check.
- [ ] **Step 5: Commit** — `feat(marketing): admin channel selector + push composer`

---

### Task 9: Governance + retention + GDPR + full verify

**Files:**
- Modify: `docs/messaging-governance.md` (operator sign-off for the 4 push rows), `docs/gdpr-data-map.md` (push subscriptions/messages + notifications purpose)
- Modify: `services/worker/src/app.ts` `handleRetention` (revoke/null `push_subscriptions.fcm_token` + scrub `push_messages` PII for anonymized users) + extend the retention test
- Modify: `.github/workflows/deploy.yml` (`PUSH_TRANSPORT=capture` on dev api+worker; prod worker `fcm`; `fcm-service-account` secret; `VITE_FIREBASE_VAPID_KEY`), `.env.example`
- Test: worker retention test; then full `pnpm verify`

**Interfaces:**
- Consumes: `push_subscriptions`, `push_messages` (Task 1).

- [ ] **Step 1: Failing worker retention test** — an anonymized user's `push_subscriptions.fcm_token` is nulled + `revoked_at` stamped, and `push_messages.title/body/deep_link` scrubbed; a non-anonymized user's are untouched; rows survive. Implement the idempotent UPDATEs (guard on `fcm_token IS NOT NULL` / already-scrubbed), matching the existing anonymize style. Run `pnpm -C services/worker typecheck` AND `test` (both green).
- [ ] **Step 2: Governance + GDPR docs** — record the 4 push allowlist rows in `docs/messaging-governance.md` with operator sign-off (approved 2026-07-12). Add a "push notifications" processing purpose to `docs/gdpr-data-map.md` (transactional = contract, marketing = consent via `push_enabled` + `marketing_opt_in`), the `push_subscriptions`/`push_messages` tables, and their retention scrub. Dash-free where customer-facing.
- [ ] **Step 3: Deploy wiring** — dev api+worker pin `PUSH_TRANSPORT=capture`; prod worker `fcm` + `fcm-service-account` Secret Manager secret; `VITE_FIREBASE_VAPID_KEY` on the web build; Cloud Scheduler `novel-prod-dispatch-push` (*/5). Document env in `.env.example`.
- [ ] **Step 4: Full gate** — `pnpm verify` from root green (lint+typecheck+test+i18n); `RUN_DB_TESTS=1 pnpm -C services/api test` green.
- [ ] **Step 5: Commit** — `feat(ops): push retention scrub + governance + GDPR + deploy wiring (Phase 3)`. STOP — do not push; report for per-push approval.
