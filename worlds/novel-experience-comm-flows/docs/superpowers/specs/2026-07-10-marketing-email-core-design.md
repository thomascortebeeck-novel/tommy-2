# Marketing email core (Phase 1) — design

- **Date**: 2026-07-10
- **Status**: approved by operator (chat, 2026-07-10) — pending final spec review
- **Scope**: Phase 1 of the marketing automation platform. Later phases (separate specs):
  Phase 2 = UTM attribution + conversions + GTM dataLayer, Phase 3 = web push,
  Phase 4 = marketing dashboard with goal funnels.

## 1. Goal

Give admins a working email marketing platform inside the admin **Marketing** tab:
bilingual templates, ad hoc campaigns against opt-in audiences, trigger-based
automations (payment, signup, booking confirmed), a real send queue with delivery
tracking (Resend webhooks: delivered / bounce / complaint / open / click),
legally required unsubscribe, and a suppression list. Both **marketing** emails
(opt-in gated) and **transactional** emails (always sent) are supported.

## 2. What exists today (build on it, don't duplicate)

- **NOVA-303 tables** (`schema.sql:842-898`): `audiences` (JSONB `filter_expr`),
  `automations` (`kind triggered|adhoc`, `trigger_event`, `channel whatsapp|email`,
  `template_id TEXT`, `status active|paused|archived`), `campaign_runs`
  (append-only run log, hard rail §24.2).
- **`routes/marketing.ts`**: CRUD for audiences + automations, `GET /campaign-runs`,
  `POST /automations/:id/run`. The audience SQL builder supports `language`, `city`,
  `createdAfter`, `createdBefore` and **always forces `marketing_opt_in = true`** —
  this invariant is kept. `renderMarketingTemplate` is a stub (`return null`), so
  runs currently record intent without sending — Phase 1 replaces the stub.
- **`lib/mailer.ts`**: `sendEmail` with transports `resend` (fetch to
  `api.resend.com/emails`) / `capture` (INSERT into `email_outbox`) / none.
  `email_outbox` (`schema.sql:957`) is the append-only capture sink — unchanged.
- **Consent model**: `users.marketing_opt_in(+_at)`, append-only `user_consent_log`
  with `kind IN ('terms','marketing')`.
- **Worker dispatch pattern** (`worker/src/app.ts handleDispatch`): scheduler-invoked
  `POST /tasks/*` guarded by `x-worker-token`, `scheduled_for`/`sent_at`/
  `delivery_status`/`provider_message_id` columns, idempotent
  `UPDATE ... WHERE sent_at IS NULL`.
- **Admin UI**: Marketing tab is a placeholder in `AdminPage.tsx` (~1305 lines);
  sibling tabs (Users/Partners/Games) are component-per-tab under `components/ui/`.
- **Trigger vocabulary**: `OUTBOUND_TRIGGERS` in
  `packages/shared/src/messaging-policy.ts` (`account_created`, `booking_confirmed`,
  ... ). No payment trigger exists yet.

## 3. Data model (appended to `schema.sql`, idempotent DDL, dated block)

### 3.1 `marketing_templates`

```sql
CREATE TABLE IF NOT EXISTS marketing_templates (
  id           BIGSERIAL PRIMARY KEY,
  template_key TEXT NOT NULL UNIQUE,          -- referenced by automations.template_id
  channel      TEXT NOT NULL DEFAULT 'email' CHECK (channel IN ('email')), -- 'push' arrives in Phase 3
  kind         TEXT NOT NULL CHECK (kind IN ('marketing', 'transactional')),
  name         TEXT NOT NULL,
  subject_nl   TEXT NOT NULL,
  subject_en   TEXT NOT NULL,
  body_md_nl   TEXT NOT NULL,                 -- markdown, rendered into branded layout
  body_md_en   TEXT NOT NULL,
  cta_label_nl TEXT,
  cta_label_en TEXT,
  cta_url      TEXT,                          -- UTM params appended at render
  utm_campaign TEXT,                          -- defaults to template_key when NULL
  goal         TEXT,                          -- e.g. 'purchase'; counted in Phase 2
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  created_by   BIGINT REFERENCES users(user_id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

`automations.template_id` stays `TEXT`: for `channel='email'` it now stores a
`marketing_templates.template_key`. Existence is validated at automation
write time (POST/PATCH) — no FK, because the column is shared with WhatsApp
template ids.

### 3.2 `email_messages` — the real outbox (queue)

```sql
CREATE TABLE IF NOT EXISTS email_messages (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             BIGINT REFERENCES users(user_id),
  to_email            TEXT NOT NULL,
  subject             TEXT NOT NULL,
  html                TEXT NOT NULL,          -- snapshot rendered at enqueue
  headers             JSONB NOT NULL DEFAULT '{}'::jsonb, -- e.g. List-Unsubscribe; rendered at
                                              -- enqueue (token is per-user) and passed to the
                                              -- transport verbatim at dispatch
  template_key        TEXT,
  kind                TEXT NOT NULL CHECK (kind IN ('marketing','transactional')),
  campaign_run_id     BIGINT REFERENCES campaign_runs(id),
  automation_id       BIGINT REFERENCES automations(id),
  booking_id          BIGINT REFERENCES bookings(booking_id),
  dedupe_key          TEXT UNIQUE,            -- idempotent enqueue (see below)
  scheduled_for       TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at             TIMESTAMPTZ,
  delivery_status     TEXT NOT NULL DEFAULT 'pending' CHECK (delivery_status IN
                        ('pending','sent','failed','suppressed',
                         'delivered','bounced','complained')),
  provider_message_id TEXT,
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_messages_pending
  ON email_messages(scheduled_for) WHERE sent_at IS NULL AND delivery_status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS idx_email_messages_provider
  ON email_messages(provider_message_id) WHERE provider_message_id IS NOT NULL;
```

- **Render at enqueue** (snapshot): editing a template later never mutates queued
  or sent mail; rows are auditable ("what exactly did we send?").
- **`dedupe_key`** (`ON CONFLICT DO NOTHING`), mirroring the `provider_ref`
  idempotency convention:
  - triggered: `trig:<automation_id>:<trigger_event>:<booking_id|user_id>`
    (a payment or confirmation fires an automation at most once per booking/user);
  - ad hoc: `run:<campaign_run_id>:<user_id>` (a run reaches each recipient once,
    safe against enqueue retries);
  - test send: `test:<template_key>:<admin_user_id>:<client_nonce>` — the
    admin UI generates one nonce per click, so an HTTP retry of the same click
    is deduped but a deliberate second test send goes through.
- `email_outbox` keeps its existing role (capture-transport sink) and its
  append-only rule — it is the *proof of send* in tests, while `email_messages`
  is the *queue*.

### 3.3 `email_events` — provider events (append-only)

```sql
CREATE TABLE IF NOT EXISTS email_events (
  id                  BIGSERIAL PRIMARY KEY,
  provider_event_id   TEXT UNIQUE,            -- svix message id → idempotent ingest
  provider_message_id TEXT NOT NULL,
  event_type          TEXT NOT NULL CHECK (event_type IN
                        ('sent','delivered','delivery_delayed',
                         'bounced','complained','opened','clicked')),
  clicked_url         TEXT,
  payload             JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at         TIMESTAMPTZ NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_events_message ON email_events(provider_message_id);
```

Rows are never updated or deleted (§24.2). Terminal events also denormalize onto
`email_messages.delivery_status` (`delivered`/`bounced`/`complained`) for cheap
list queries; `opened`/`clicked` live only in `email_events`.

### 3.4 `email_suppressions`

```sql
CREATE TABLE IF NOT EXISTS email_suppressions (
  email      TEXT PRIMARY KEY,                -- stored lowercased
  reason     TEXT NOT NULL CHECK (reason IN ('bounce','complaint','manual')),
  detail     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  lifted_at  TIMESTAMPTZ                      -- manual un-suppression, keeps history
);
```

Suppression is **deliverability**, separate from consent (opt-in is
**permission**). Marketing sends exclude all active suppressions; transactional
sends exclude only `reason='bounce'` (hard bounces will never arrive anyway;
complaints must not block e.g. a booking confirmation).

### 3.5 Trigger vocabulary

Add `payment_succeeded` to `OUTBOUND_TRIGGERS` in
`packages/shared/src/messaging-policy.ts` (+ its `AllowedOutbound` allowlist
entry, channel `email`). Phase 1 automation triggers: `account_created`,
`payment_succeeded`, `booking_confirmed`. The automations API validates
`trigger_event` against this list (it already claims to — the comment on
`schema.sql:860` becomes true).

## 4. Send pipeline

### 4.1 Enqueue (API side, `routes/marketing.ts`)

- **Ad hoc** — `POST /automations/:id/run` (exists) becomes real for email:
  1. create `campaign_runs` row (`running`),
  2. resolve the audience (existing builder; `marketing_opt_in=true` stays forced)
     **minus** active suppressions,
  3. render snapshot per recipient in their `users.language`,
  4. bulk-INSERT `email_messages` with `dedupe_key ON CONFLICT DO NOTHING`,
  5. update run → `done` with `recipient_count` + summary (skipped counts).
  An optional `scheduledFor` body field supports scheduled campaigns.
- **Triggered** — small helper `enqueueTriggeredEmails(deps, trigger_event, ctx)`
  called from three sites:
  - `account_created`: user-creation route,
  - `payment_succeeded`: Stripe webhook (`billing.ts`), directly after the
    idempotent ledger INSERT — voucher payments included (ctx carries
    `type: booking|voucher`),
  - `booking_confirmed`: the same transition that calls
    `deliverUserConfirmedEmail` today.
  The helper looks up `automations WHERE kind='triggered' AND status='active'
  AND trigger_event=$1 AND channel='email'`, renders, enqueues. Marketing-kind
  templates check `marketing_opt_in`; transactional-kind skip that check. Both
  honor suppressions per §3.4. Trigger sites never send inline — they only
  INSERT; failures cannot break the webhook/booking path (helper is wrapped,
  logged, non-throwing).
- The **two legacy hardcoded emails** (partner outreach, booking confirmation via
  `user-confirmation.ts`) stay untouched in Phase 1.

### 4.2 Dispatch (worker side)

New `POST /tasks/dispatch-email` in `services/worker` (same `x-worker-token`
guard and `asOf` convention as `/tasks/dispatch`):

1. select up to 50 rows `WHERE sent_at IS NULL AND delivery_status='pending'
   AND scheduled_for <= asOf ORDER BY scheduled_for`;
2. re-check suppression (row may have been enqueued before a bounce arrived) →
   mark `suppressed` instead of sending;
3. send via a worker-local `mailer.ts` (same env contract as the API's:
   `MAIL_TRANSPORT` `resend|capture|none`, `RESEND_API_KEY`, `RESEND_FROM`;
   capture INSERTs into `email_outbox`). The two mailer files carry a
   pairing comment (change together) — accepted duplication (~60 lines) to keep
   all scheduled work behind worker `/tasks/*` and the existing scheduler/IAM
   surface;
4. throttle ~600 ms between real sends (Resend free tier ≈ 2 req/s);
5. idempotent finish: `UPDATE ... SET sent_at, provider_message_id,
   delivery_status='sent'|'failed', error_message WHERE id=$x AND sent_at IS NULL`.

### 4.3 Rendering

New `renderMarketingEmail(template, lang, params)` in
`services/api/src/lib/marketing-email.ts` (shared brand layout extracted from
`email-templates.ts`):

- markdown body via `marked` (raw HTML disabled, `breaks: true`), injected into
  the existing branded HTML shell;
- personalization tokens: `{{first_name}}` (fallback: greeting without a name),
  `{{booking_date}}` (human format, same rules as `formatBookingDate` — never
  raw `YYYY-MM-DD`), `{{cta_url}}`;
- CTA URL gets `utm_source=novel&utm_medium=email&utm_campaign=<utm_campaign ||
  template_key>` appended (Phase 2 consumes these);
- **marketing kind only**: unsubscribe footer link + headers
  `List-Unsubscribe: <https://api.novel-experience.com/unsubscribe?token=...>`
  and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058 — required
  by Gmail/Yahoo bulk-sender rules). Resend transport passes custom headers.
- Voice rules apply to all rendered output: no em/en dashes, no raw ISO dates
  (`docs/brand/VOICE-AND-TONE.md`), enforced by tests (§10).

## 5. Unsubscribe

- **Token**: stateless `u.<user_id>.<hmac>` where
  `hmac = HMAC_SHA256(UNSUBSCRIBE_SECRET, "unsub:" + user_id)` (hex, timing-safe
  compare). New env `UNSUBSCRIBE_SECRET`. No expiry — an unsubscribe link in an
  old email must keep working.
- **Endpoints** (API, unauthenticated):
  - `GET /unsubscribe?token=...` → minimal branded HTML page with a confirm
    button (GET never mutates — mail scanners prefetch links);
  - `POST /unsubscribe` (form post from that page **and** RFC 8058 one-click) →
    validates token, sets `marketing_opt_in=false` + `marketing_opt_in_at=now()`,
    appends `user_consent_log` row (`kind='marketing'`), returns a confirmation
    page. Idempotent — repeat posts are a friendly no-op.
- Copy on both pages is bilingual and on-voice.

## 6. Resend webhook

`POST /webhooks/resend` (API, `routes/webhooks.ts` sibling of the WhatsApp
handler):

- raw-body route registered before `express.json()` (same as WhatsApp/Stripe);
- **Svix signature verification implemented manually** (~20 lines, no new
  dependency, mirroring the repo's hand-rolled HMAC style): check
  `svix-id`/`svix-timestamp`/`svix-signature` headers,
  `HMAC_SHA256(base64decode(secret), "{id}.{timestamp}.{rawBody}")` base64,
  timing-safe compare against any of the space-separated `v1,` signatures,
  reject timestamps older than 5 minutes; secret from new env
  `RESEND_WEBHOOK_SECRET`. Missing secret → silent 200 ack (matches WhatsApp
  handler posture); bad signature → 401.
- Map `email.sent|delivered|delivery_delayed|bounced|complained|opened|clicked`
  → INSERT `email_events` (`provider_event_id` = `svix-id`,
  `ON CONFLICT DO NOTHING`) and denormalize terminal statuses onto
  `email_messages` via `provider_message_id`.
- `bounced` (hard) / `complained` → upsert `email_suppressions`.

## 7. Admin API (all under existing admin auth in `routes/marketing.ts`)

- `GET|POST|PATCH .../templates` on the same marketing router the
  audiences/automations routes live on (+ `status='archived'` instead of
  delete — nothing is deleted).
- `POST /admin/marketing/templates/:id/test-send` — enqueues one immediate row
  **to the authenticated admin's own email only** (no arbitrary recipients),
  bypassing opt-in. In production that is an admin-triggered real send; locally
  it lands in capture.
- `POST /automations/:id/run` — extended per §4.1 (adds optional `scheduledFor`).
- `GET /admin/marketing/overview` — aggregates per template and per campaign run:
  queued/sent/failed/suppressed counts (`email_messages`) + delivered/bounced/
  complained/opened/clicked counts and rates (`email_events`). Open rate is
  labeled "directional" in the UI (Apple Mail privacy inflates it); click rate
  is the primary engagement metric until Phase 2 adds goal conversions.
- Audience filter builder gains one field: `hasBooked: boolean`
  (`EXISTS (SELECT 1 FROM bookings b WHERE b.user_id = u.user_id)`); the JSONB
  filter schema and estimated-size endpoint learn the same field.

## 8. Admin UI

New directory `apps/web/src/components/admin/marketing/`; `AdminPage.tsx`'s
placeholder branch is replaced by one `<MarketingTab/>` import (pattern:
UsersTab/PartnersTab).

- **`MarketingTab.tsx`** — sub-tab nav: Overview | Emails | Audiences | Automations.
- **Overview** — per-template and per-run table: sent, delivered, bounce %,
  open % (badged "directional"), click %; empty state on-voice.
- **Emails** — template list (status chips) + editor: NL/EN field pairs
  (subject, markdown body, CTA label), shared CTA URL, kind, goal picker
  (free-text with `purchase` suggested), status. Live preview pane renders the
  branded layout via `srcdoc` iframe per language. Client-side **voice lint**
  warns inline on em/en dashes and raw `YYYY-MM-DD` (same regexes the worker
  tests enforce) — warn, not block.
- **Audiences** — existing CRUD + `hasBooked` filter + estimated size display.
- **Automations** — create/edit (kind, trigger event or audience, channel —
  Phase 1 UI exposes email only, template picker validated server-side, status
  toggle), run history (campaign_runs), and **Run now** for ad hoc with a
  confirm dialog showing the resolved recipient count before anything is
  enqueued.
- React Query + `lib/api.ts` client; i18n keys under `admin.marketing.*`
  (NL + EN); all customer-visible copy follows VOICE-AND-TONE.

## 9. Configuration & deployment

- **New env**: `RESEND_WEBHOOK_SECRET`, `UNSUBSCRIBE_SECRET` (API);
  `MAIL_TRANSPORT`/`RESEND_API_KEY`/`RESEND_FROM` added to the worker env
  contract. `.env.example` documents all of them.
- **Safety posture mirrors WhatsApp exactly**: local `.env` and the **dev**
  Cloud Run worker pin `MAIL_TRANSPORT=capture` in `deploy.yml`; only the
  **prod** worker gets `resend`. The agent never sends real email under any
  circumstance (hard rail) — real sends are admin-configured and admin-triggered
  in production.
- **Scheduler**: production gets `novel-prod-dispatch-email` (Cloud Scheduler,
  `*/5`, OIDC + `x-worker-token`, same shape as `novel-dev-dispatch`). Created
  imperatively via gcloud at go-live (see terraform drift warning, CLAUDE.md
  §12(k)); not before.
- **Schema**: appended to `schema.sql` (idempotent), applied manually to local DB
  per repo convention.

## 10. Testing

- **Unit (API)**: `renderMarketingEmail` — token substitution, UTM appending,
  unsubscribe footer/headers only on marketing kind, voice rules
  (`/[—–]/` and `/\d{4}-\d{2}-\d{2}/` fail the render tests, mirroring
  `templates.test.ts`); unsubscribe token round-trip + tamper rejection;
  Svix signature verify (valid, invalid, stale timestamp); audience builder
  `hasBooked` + suppression exclusion SQL.
- **Integration**: enqueue (ad hoc + each trigger) → `email_messages` rows with
  correct dedupe behavior on double-fire → worker `dispatch-email` in capture →
  `email_outbox` rows + `sent` status + `captured:<n>` provider id; Resend
  webhook event ingest idempotency (duplicate `svix-id` no-op) + bounce →
  suppression → next dispatch marks `suppressed`.
- **UI**: template editor round-trip + voice lint warning render (existing
  admin-tab test patterns).
- All test/dev sending is capture-only. Nothing in CI or local runs can reach
  Resend (no `RESEND_API_KEY` present + `MAIL_TRANSPORT=capture`).

## 11. Compliance

- **GDPR data map + privacy page change together** (repo rule): add processing
  purpose "marketing communications" (legal basis: consent, `marketing_opt_in`),
  Resend as processor (US — DPA/SCCs), retention note for `email_messages`.
- **Retention**: the existing worker `/tasks/retention` anonymization sweep is
  extended to scrub `email_messages.to_email/html/subject` for users whose
  `anonymized_at` is set (the table is a queue, not an append-only audit log,
  so UPDATE is allowed there; `email_events` carries no PII beyond provider ids).
- **Unsubscribe** is one-click (RFC 8058) and audited in `user_consent_log`.

## 12. Go-live checklist (admin-owned, in order)

1. Resend dashboard: add + verify domain `novel-experience.com` (SPF + DKIM
   records at Namecheap; optional DMARC `p=none` to start). Set `RESEND_FROM`
   to e.g. `novel? <hello@novel-experience.com>`.
2. Resend dashboard: create webhook →
   `https://api.novel-experience.com/webhooks/resend` (needs the pending
   `api.` domain mapping), copy signing secret → Secret Manager
   `resend-webhook-secret`.
3. Secret Manager: `resend-api-key`, `unsubscribe-secret`; wire all three into
   `deploy.yml` (prod real, dev capture).
4. Cloud Scheduler: create `novel-prod-dispatch-email` (`*/5`).
5. Smoke test: template → test-send to own address → check delivery + events
   land → first tiny real campaign.

## 13. Out of scope (Phase 1)

- UTM session capture, `conversions` table, goal funnels, GTM/dataLayer,
  `marketing` cookie-consent category (Phase 2).
- Web push, service worker, PWA manifest (Phase 3).
- Dashboard beyond the Overview counts (Phase 4).
- Migrating the two legacy hardcoded emails into the platform.
- WhatsApp channel in the automations UI (schema supports it; UI ships
  email-only).
- Resend Audiences/Broadcasts product features — audiences stay first-party in
  Postgres (single source of truth, no PII sync to a third party beyond the
  send itself).
