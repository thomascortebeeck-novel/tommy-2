# Marketing web push (FCM) — Phase 3 design

- **Date**: 2026-07-12
- **Status**: approved in chat 2026-07-12 (2 design forks answered)
- **Builds on**: Phase 1 email + automation core (merged, PR #36/#37 → develop). Branch `feat/marketing-web-push` off `develop`.
- **Independent of**: Phase 2 attribution/GTM (separate PR #39, not required here).

## 1. Goal

Add **free web push notifications** as a third channel (alongside email + WhatsApp) to the admin Marketing platform, running through the SAME templates → automations → enqueue → outbox → worker-dispatch pipeline Phase 1 built. Phase 1 pre-wired this: `marketing_templates.channel` and `automations.channel` already exist with a `-- 'push' arrives in Phase 3` marker.

## 2. Locked decisions (from chat)

1. **Same two lanes as email** (fully compliant with the hard-rail messaging governance): (a) transactional lifecycle triggers on the `AUTOMATED_MESSAGE_ALLOWLIST` (template-only), (b) admin `audience_broadcast` marketing sends gated on `marketing_opt_in`. **NO autonomous / nurture / re-engagement / drip** — that stays forbidden (`packages/shared/src/messaging-policy.ts`).
2. **Triggers = mirror email**: `account_created`, `booking_created`, `booking_confirmed`, `payment_succeeded` each get a `push` allowlist row.
3. **FCM** (Firebase Cloud Messaging), reusing the web app's existing Firebase project (`apps/web/src/lib/firebase.ts` already carries `messagingSenderId`).
4. **Opt-in via the profile-page toggle only** — no load-time permission nag.
5. **Separate `push_messages` outbox** (mirrors `email_messages`), not a unified messages table.

## 3. What exists (build on it)

- `packages/shared/src/messaging-policy.ts` — `MESSAGE_CHANNELS` already includes `push`; `AUTOMATED_MESSAGE_ALLOWLIST` (email rows for account_created/booking_created/booking_confirmed/payment_succeeded); `assertOutboundAllowed` / `assertAudienceSendAllowed`. Adding push rows is a governance change (operator sign-off recorded inline + docs/messaging-governance.md).
- `services/api/src/db/schema.sql` — `marketing_templates` (`channel` CHECK currently `('email')`), `automations` (`channel` CHECK `('whatsapp','email')`), `campaign_runs`, `email_messages` (the email outbox), `user_channel_prefs` (`whatsapp_enabled`).
- `services/api/src/lib/marketing-enqueue.ts` — `runAdhocEmailCampaign`, `enqueueTriggeredEmails`, dedupe keys, per-recipient params. Generalize to push.
- `services/worker/src/app.ts` — `handleDispatchEmail` (`POST /tasks/dispatch-email`, capture/resend), `handleRetention`. Mirror for push.
- `services/api/src/routes/me.ts` — profile/consent setters + `/me/profile` projection (marketingOptIn, whatsappEnabled). Add pushEnabled + push-subscription registration.
- `apps/web/src/lib/firebase.ts` — Firebase app init (auth eager, Firestore lazy). Add lazy messaging.
- `apps/web/src/pages/ProfilePage.tsx` — the communication-preferences section (marketing + whatsapp toggles). Add the push toggle.
- Admin Marketing tab (`apps/web/src/components/admin/marketing/*`) — Emails/Automations/Audiences/Overview panels. Extend with a channel selector.

## 4. Data model (schema.sql, idempotent, new NOVA-313 block)

### 4.1 Channel extensions
- `marketing_templates.channel` CHECK → `('email','push')`. Push semantics of existing columns: `subject_{nl,en}` = notification **title**, `body_md_{nl,en}` = **body** (rendered to plain text, ≤ ~180 chars recommended; markdown stripped, not HTML), `cta_url` = **deep-link** opened on notification click. `kind` (marketing|transactional) and `status` unchanged.
- `automations.channel` CHECK → add `'push'`.

### 4.2 `push_subscriptions` (per-device FCM tokens)
```sql
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(user_id),
  fcm_token    TEXT NOT NULL UNIQUE,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at   TIMESTAMPTZ            -- set when FCM reports the token invalid, or user opts out
);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id) WHERE revoked_at IS NULL;
```
Active = `revoked_at IS NULL`. A user may have several (multi-device). No hard delete (§24.2) — revoke by stamping `revoked_at`.

### 4.3 `push_messages` (outbox, mirrors email_messages)
```sql
CREATE TABLE IF NOT EXISTS push_messages (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             BIGINT REFERENCES users(user_id),
  subscription_id     BIGINT REFERENCES push_subscriptions(id),
  title               TEXT NOT NULL,
  body                TEXT NOT NULL,
  deep_link           TEXT,
  template_key        TEXT,
  kind                TEXT NOT NULL CHECK (kind IN ('marketing','transactional')),
  campaign_run_id     BIGINT REFERENCES campaign_runs(id),
  automation_id       BIGINT REFERENCES automations(id),
  booking_id          BIGINT REFERENCES bookings(booking_id),
  dedupe_key          TEXT UNIQUE,
  scheduled_for       TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at             TIMESTAMPTZ,
  delivery_status     TEXT NOT NULL DEFAULT 'pending'
                        CHECK (delivery_status IN ('pending','sent','failed','suppressed','revoked')),
  provider_message_id TEXT,
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_messages_pending
  ON push_messages(scheduled_for) WHERE sent_at IS NULL AND delivery_status = 'pending';
```
A queue (rows updated on dispatch), one row per (subscription, message) after fan-out. `dedupe_key` idempotent enqueue (`trig:<trigger>:<userId>:<subId>:...`). No `push_events` table — FCM has no rich webhook; `delivery_status` is set from the send response (`sent`/`failed`/`revoked`). Overview counts sent/failed only (no opens/clicks — browsers don't report push opens reliably).

### 4.4 Channel pref
```sql
ALTER TABLE user_channel_prefs ADD COLUMN IF NOT EXISTS push_enabled BOOLEAN NOT NULL DEFAULT FALSE;
```

## 5. FCM + service worker (web)

- `apps/web/public/firebase-messaging-sw.js` — the FCM service worker: `onBackgroundMessage` shows the notification; `notificationclick` opens `deep_link` (focus existing tab or open). Config injected at build (public Firebase values; no secrets).
- `apps/web/src/lib/push.ts`:
  - `isPushSupported()` (Notification + serviceWorker + PushManager present, secure context).
  - `enablePush()`: request permission → `getToken(messaging, { vapidKey: VITE_FIREBASE_VAPID_KEY, serviceWorkerRegistration })` → `POST /me/push-subscriptions { token, userAgent }`. Returns granted/denied/unsupported.
  - `disablePush()`: `deleteToken()` + `DELETE /me/push-subscriptions` (revoke server-side).
  - `onForegroundMessage()` handler (in-app toast).
  - Firebase messaging (`firebase/messaging`) is dynamically imported (kept off first paint, like Firestore).
- `apps/web/index.html` CSP: allow FCM hosts (`https://fcm.googleapis.com`, `https://*.googleapis.com`) in `connect-src` as needed; the SW registers from same-origin.

## 6. Permission & consent (web + API)

- Profile toggle (`ProfilePage`, communication-preferences section) mirrors the marketing/whatsapp toggles. On → `enablePush()`; on grant, `PATCH /me/consent { pushEnabled: true }` (or the push-subscription POST also flips it). On → denied/blocked: show guidance, leave `push_enabled=false`. Off → `disablePush()` + `pushEnabled:false`.
- API `me.ts`:
  - `POST /me/push-subscriptions { token, userAgent? }` — upsert `push_subscriptions` (ON CONFLICT (fcm_token) refresh `last_seen_at`, clear `revoked_at`, re-point `user_id`); set `user_channel_prefs.push_enabled=true`.
  - `DELETE /me/push-subscriptions { token? }` — revoke the token(s); if none remain active, `push_enabled=false`.
  - `pushEnabled` added to `PATCH /me/consent` and the `/me/profile` projection.
- **Consent gating (mirrors email/WhatsApp):** `push_enabled` gates **transactional** lifecycle pushes; **marketing** broadcasts additionally require `marketing_opt_in=true`. Enforced via `assertOutboundAllowed` (trigger rows) and `assertAudienceSendAllowed` (broadcast) — same as email.

## 7. Enqueue + worker dispatch

- **Enqueue** (`marketing-enqueue.ts`, generalized): when `automation.channel='push'`, resolve the recipient's active `push_subscriptions`, render the push template (title/body/deep-link, token substitution reusing `MARKETING_TOKENS`), and insert `push_messages` rows (one per active subscription), guarded by the messaging policy + dedupe. Triggered path (`enqueueTriggeredPush`) fires for the 4 mirrored triggers; adhoc path fans a marketing broadcast to an audience's opted-in users' subscriptions.
- **Worker** `POST /tasks/dispatch-push` (mirrors `dispatch-email`): drains pending `push_messages`, sends via **FCM HTTP v1** (Firebase Admin SDK / service account). Per row: on success → `sent`; on `UNREGISTERED`/invalid-token → mark the `push_subscriptions` row `revoked_at` + message `revoked`; other errors → `failed` + `error_message`. Throttled, idempotent (dedupe_key + sent_at guard).
- **Safety rail — `PUSH_TRANSPORT` (`fcm` | `capture` | `none`), capture is the ONLY guard against real sends** (mirrors `MAIL_TRANSPORT`). `resolvePushTransport` returns `fcm` only when a real FCM credential is set AND `PUSH_TRANSPORT` is unset; dev API+worker pin `PUSH_TRANSPORT=capture` in deploy.yml; only the prod worker sends. E2E forces capture. Capture writes the intended push to a capture sink (like `email_outbox`/capture) and marks the row `sent` without hitting FCM.

## 8. Admin UI

- Extend the Marketing tab: a **channel selector (email | push)** on the template editor and the automation form. A push template shows **title / body / deep-link** fields (no email markdown toolbar); voiceLint still runs. Automations offer the push channel with the same triggered/adhoc + trigger dropdown + audience selection.
- Overview: push rows show sent/failed counts (no open/click columns). The existing `MarketingFilterBar` gains a channel filter.

## 9. Governance + GDPR

- Add 4 `push` rows to `AUTOMATED_MESSAGE_ALLOWLIST` (account_created / booking_created / booking_confirmed / payment_succeeded, `transactional`, `system_event`, `customer`, template ids `user_*_push`) + a note in `docs/messaging-governance.md` with operator sign-off (approved 2026-07-12). The policy unit test guards it.
- GDPR: `push_subscriptions.fcm_token` is a device identifier → the worker retention sweep revokes/nulls tokens for anonymized users (keep the row or null the token; mirror the email/conversions scrub). `push_messages` PII scrub (title/body/deep_link) for anonymized users. Add both to `docs/gdpr-data-map.md` (advertising/measurement section already exists from Phase 2; add a push/notifications purpose with legal basis: transactional = contract, marketing = consent).

## 10. Testing

- **API**: push-subscription upsert/revoke; `pushEnabled` in consent + projection; enqueue (triggered for the 4 mirrored triggers → push_messages rows; adhoc broadcast → opted-in subscriptions only; marketing without opt-in → none); governance allowlist (a non-allowlisted push trigger throws).
- **Worker**: capture-mode dispatch marks `sent` without FCM; invalid-token response → subscription `revoked` + message `revoked`; retention nulls tokens for anonymized users; typecheck (vitest strips types).
- **Web**: `push.ts` enable/disable flow (mock Notification + getToken); profile toggle calls the subscription API + `hydrate`; SW registration guarded by `isPushSupported`. voiceLint + i18n nl+en (dash-free) for all new copy.
- Final: `pnpm verify` green + `RUN_DB_TESTS=1 pnpm -C services/api test` green.

## 11. Config & deploy (admin-owned go-live)

- `VITE_FIREBASE_VAPID_KEY` — the Firebase project's Web Push certificate (public). Web build env.
- Worker FCM credential — a Google **service account** (Firebase Admin) as a Secret Manager secret (`fcm-service-account`), OR reuse an existing Firebase Admin credential if the worker already has one. Only the prod worker sends.
- `PUSH_TRANSPORT=capture` pinned on dev API+worker in deploy.yml; prod worker `fcm`.
- Cloud Scheduler `novel-prod-dispatch-push` (*/5), mirroring dispatch-email.

## 12. Out of scope

- Native mobile push (APNs/Android) — web push only.
- Rich push (images/action buttons) beyond title/body/deep-link — a later iteration.
- Push open/click analytics — not reliably available in browsers.
- Re-engagement / nurture / drip pushes — forbidden by the messaging governance rail.
