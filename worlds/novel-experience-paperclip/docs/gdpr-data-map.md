# GDPR data map & retention (NOVA-22)

Novel Experience processes personal data of couples booking surprise dates in
Antwerp. This document is the **Article 30 record of processing** for the
booking/quiz data: what we hold, the lawful basis, how long we keep it, and how
data-subject rights are served. It is the source of truth for the export
endpoint and the retention sweep — keep it in sync when either changes.

**Controller:** Novel Experience. **Scope:** booking + quiz subsystem only
(`services/api`, `services/worker`, `packages/db`).

## 1. Data inventory & lawful basis

| Table | Personal data | Category | Lawful basis (GDPR Art. 6) | Retention |
|---|---|---|---|---|
| `users` | `first_name`, `last_name`, `email`, `home_address`, `home_lat/lng`, `phone_verified` | Identity, contact, location | 6(1)(b) contract | Anonymized after window |
| `users.firebase_uid` | Opaque auth identifier | Pseudonymous key | 6(1)(b) contract | Retained as join key (not directly identifying) |
| `user_taste_profile` | Preference axes, category vector, occasion/theme prefs | Preferences | 6(1)(b) contract | Anonymized-by-linkage¹ |
| `user_restrictions` | Dietary/accessibility restrictions | **Possibly Art. 9** (health) | 6(1)(b) + 9(2)(a) explicit consent | Anonymized-by-linkage¹ |
| `user_cuisine_blocklist` | Cuisine dislikes | Preferences | 6(1)(b) contract | Anonymized-by-linkage¹ |
| `user_experience_history` | Past experiences attended | Behavioural | 6(1)(b) contract | Anonymized-by-linkage¹ |
| `bookings` | `notes` (free text), `home_lat/lng`, occasion, accessibility needs | Identity-adjacent, location | 6(1)(b) contract | `notes`/geo scrubbed after window |
| `booking_slots` | Choices per slot | Behavioural | 6(1)(b) contract | Anonymized-by-linkage¹ |
| `whatsapp_messages` | `body` (may embed names/addresses) | Communications | 6(1)(b) contract | `body` scrubbed after window |
| `partner_messages` | `body` (may embed user PII) | Communications | 6(1)(b) contract | `body` scrubbed after window |
| `experience_review` | `comment` (free text) | User-generated | 6(1)(b) contract | `comment` scrubbed after window |
| `billing_ledger` | Charge/refund amounts + `provider_ref` | Financial | **6(1)(c) legal obligation** | **Retained** (see §3) |

¹ *Anonymized-by-linkage*: these tables hold no direct identifiers. Once the
`users` row's direct identifiers are scrubbed (see §2), the data can no longer be
attributed to a natural person, so the whole graph is effectively anonymized
without deleting rows — satisfying the no-row-delete hard rail (§24.2).

## 2. Retention policy & anonymization

Retention window: **`PII_RETENTION_DAYS`** (`packages/shared/src/constants.ts`,
default **730 days ≈ 2 years**). Override per-environment with the
`PII_RETENTION_DAYS` env var on the worker, or per-run with the task's
`retentionDays` field.

We **anonymize, never delete** (hard rail §24.2). The worker sweep
`POST /tasks/retention` (`services/worker/src/app.ts → handleRetention`) runs as
an idempotent UPDATE-only job:

1. **Stale bookings** (`date < now − window`, `anonymized_at IS NULL`): null
   `notes`, `home_lat`, `home_lng`; stamp `anonymized_at`.
2. **Messages & reviews** on those bookings: null `body` / `comment`.
3. **Users** with no booking inside the window: null `first_name`, `last_name`,
   `email`, `home_address`, `home_lat`, `home_lng`; stamp `anonymized_at`.
   `firebase_uid` is retained as the opaque auth/join key.
4. **`email_messages`** (marketing queue, NOVA-310) for users already anonymized
   by step 3: clear `to_email`, `subject`, `html`, `headers`. See §7.
5. **`conversions`** (marketing attribution, NOVA-311) for anonymized users: null
   `user_id` to sever the link to the person while keeping the row, so aggregate
   per-campaign reporting survives. See §8.
6. **`push_subscriptions`** (NOVA-313) for users already anonymized by step 3:
   null `fcm_token` (the device identifier) and stamp `revoked_at` (revoke, the
   row is retained, never deleted). See §9.
7. **`push_messages`** (NOVA-313) for those users: scrub `title`, `body`,
   `deep_link` to empty (the rendered content may embed a first name). See §9.

`anonymized_at` (added idempotently in `schema.sql`) marks scrubbed rows so
re-runs are no-ops. The sweep is deterministic when `asOf` is pinned (tests).

**Schedule:** drive it like the day-of sweep — e.g. a daily/weekly call from the
local scheduler (PRD §17). It is safe to run as often as desired.

## 3. Billing exemption

`billing_ledger` is **append-only** and **excluded from anonymization**.
Financial/invoicing records are retained under a separate legal-obligation basis
(Belgian bookkeeping law typically requires ~7 years). The ledger references a
booking/user id but carries no name, email, or address itself. It is still
included in the data-subject export under Art. 15.

## 4. Data-subject rights

- **Art. 15 access / Art. 20 portability** — `GET /me/export`
  (`services/api/src/routes/me.ts`) returns a single JSON document
  (`format: novel-experience/gdpr-export-v1`) with the caller's user record,
  quiz/taste data, restrictions, cuisine blocklist, experience history, bookings,
  slots, reviews, and billing references. Strictly user-scoped: every query is
  parameterized and keyed by the caller's resolved `user_id`.
- **Art. 17 erasure** — served by **anonymization**, not row deletion, per the
  no-delete hard rail. An on-demand erasure for a single user can reuse the same
  scrub logic; an early-erasure admin path is out of scope for NOVA-22 and is a
  human-triggered operation when needed.

## 5. Consent data (NOVA-3866 + NOVA-3867 + NOVA-3870)

| Table / Column | Personal data | Lawful basis | Retention |
|---|---|---|---|
| `users.terms_accepted_at` | T&C acceptance timestamp | 6(1)(b) contract | Retained (proof of contract formation) |
| `users.terms_version` | T&C version accepted | 6(1)(b) contract | Retained |
| `users.marketing_opt_in` | Marketing consent boolean | 6(1)(a) consent | Retained |
| `users.marketing_opt_in_at` | When marketing preference last changed | 6(1)(a) consent | Retained |
| `users.advertising_opt_in` | Advertising/measurement consent boolean (NOVA-311) | 6(1)(a) consent | Retained |
| `users.advertising_opt_in_at` | When advertising preference last changed | 6(1)(a) consent | Retained |
| `user_consent_log` | Append-only audit trail of every consent event | 6(1)(c) legal obligation (GDPR Art. 7(1)) | **Never anonymized** — consent history must be demonstrable |

### Consent audit invariants

- `user_consent_log` is **append-only** — rows are NEVER updated or deleted (hard rail §24.2). A new row is written at every consent event (signup and every profile toggle).
- `kind = 'terms'` rows record T&C acceptance (`terms_accepted_at`, `terms_version`).
- `kind = 'marketing'` rows record marketing opt-in toggles (`marketing_opt_in` boolean).
- `kind = 'advertising'` rows record advertising/measurement opt-in toggles (`advertising_opt_in` boolean, NOVA-311).
- `NULL kind` rows are legacy combined entries (pre-NOVA-3866); they capture both fields in one row.
- `change_source IN ('signup', 'profile')` records where the consent event originated.
- `marketing_opt_in_at` on the `users` row is a denormalized fast-query field; the append-only `user_consent_log` is the authoritative audit trail for GDPR Art. 7(1) demonstrability.

### Transactional categories — non-opt-out-able

`user_channel_category_prefs` stores per-category opt-in flags. The categories in
`TRANSACTIONAL_CATEGORY_KEYS` (`booking_confirmation`, `day_of_reminder`, `day_of_reveal`,
`dayof_post_activity`, `dayof_dinner_game_offer`, `dayof_dinner_game`) **must always remain
`opted_in = TRUE`** — they are the service the user contracted for. The only legitimate
opt-out surfaces are the top-level `user_channel_prefs.whatsapp_enabled` channel gate
and the `marketing_opt_in` flag. Enforced at write time by `assertCategoryOptInAllowed()`
in `packages/shared/src/messaging-policy.ts`.

## 6. Invariants (must stay true)

- No `DELETE` / `TRUNCATE` / `DROP` anywhere in export or retention code.
- `billing_ledger` is never UPDATEd or DELETEd by the sweep.
- All export/retention SQL is parameterized and (for export) user-scoped.
- Re-running the retention sweep produces no further changes (idempotent).

## 7. Marketing communications (NOVA-310)

| Table | Personal data | Category | Lawful basis (GDPR Art. 6) | Retention |
|---|---|---|---|---|
| `email_messages` | `to_email`, `subject`, `html` (rendered content — may embed first name), `headers` | Contact, communications | 6(1)(a) consent (`users.marketing_opt_in`) | Scrubbed by the standard anonymization sweep (§2 item 4) |
| `email_events` | Provider message id + delivery/engagement status | Communications metadata | 6(1)(a) consent | No PII beyond provider ids — not scrubbed |

**Processing purpose:** marketing communications — occasion-based and nurture
emails sent to couples who opted in via `users.marketing_opt_in`
(see §5 for the consent audit trail).

**Processor:** Resend Inc. (United States) delivers marketing and
transactional email on our behalf. Data shared with Resend: recipient email,
first name, language, and send/delivery metadata. Transfer safeguard:
Resend's Data Processing Addendum incorporating the EU Standard Contractual
Clauses (SCCs).

**Retention:** email content is scrubbed by the same retention sweep as the
rest of the graph (§2 item 4) — once a user is anonymized, their queued
`email_messages` rows are cleared (`to_email`, `subject`, `html`, `headers`).
Clearing `headers` matters: it holds the rendered `List-Unsubscribe` URL, whose
token is stateless and would otherwise stay a valid per-user link after
anonymization. `email_events` carries no PII beyond provider message ids, so it
is left untouched.

## 8. Advertising & measurement (NOVA-311)

| Table / Column | Personal data | Category | Lawful basis (GDPR Art. 6) | Retention |
|---|---|---|---|---|
| `conversions` | `user_id`/`booking_id` link to a purchase; `amount_eur`, `utm_source/medium/campaign` | Behavioural, marketing attribution | 6(1)(b) contract (first-party purchase record) | `user_id` nulled on anonymize; aggregate row retained (§2 item 5) |
| `users.advertising_opt_in(+_at)` | Advertising/measurement consent state | Consent | 6(1)(a) consent | Retained (see §5) |

**Processing purpose:** advertising and measurement. We attribute Stripe
purchases back to the marketing-email campaign that drove them, and emit a
consent-gated Google Tag Manager `purchase` event so the operator can measure and
optimise ad spend. Two independent sinks:

1. a first-party server-side `conversions` row, written by the Stripe
   `checkout.session.completed` webhook from the UTM params carried in the
   session metadata. Always recorded (first-party, consent-independent);
   `utm_campaign` joins `marketing_templates.utm_campaign` for the per-campaign
   conversion report.
2. a client-side GTM `dataLayer` `purchase` event, loaded and fired ONLY after
   advertising consent (`users.advertising_opt_in` and the device advertising
   cookie). It carries the transaction value, plan, and HASHED identifiers
   (internal `user_id` and the normalised email, each sha256 + md5) for
   enhanced-conversion matching. The raw email and user id never leave the
   browser, only the one-way hashes.

**Legal basis:** the GTM load and the hashed-identifier push are gated on
**6(1)(a) consent** via `advertising_opt_in` (the cookie-banner advertising
toggle plus the account opt-in). Nothing loads or is pushed before opt-in. The
server-side `conversions` row is a first-party purchase record under **6(1)(b)
contract** and is recorded regardless of cookie consent (no third party is
involved at write time).

**Recipients / processors:** once the operator maps the dataLayer keys to tags in
GTM, the hashed `user_id` and hashed email are shared with **Google** (Tag
Manager and Google Analytics) and, at the operator's discretion, with **ad
platforms** such as Meta and Google Ads for enhanced-conversion matching. Only
one-way hashes (sha256 + md5) of the identifiers are exposed, never the raw email
or user id. This sharing happens client-side and only under advertising consent.
Server-side CAPI or Ads-API forwarding is out of scope for this phase.

**Retention:** `conversions` is first-party and is never updated or deleted
except by the retention scrub. On anonymization the sweep nulls
`conversions.user_id` (§2 item 5), severing the link to the natural person while
keeping the row so aggregate per-campaign counts and value survive. No hashed
identifiers are stored server-side (they are computed in the browser at fire
time), so there is nothing further to scrub. `advertising_opt_in` state is
retained on the `users` row as consent proof (see §5 and `user_consent_log`).

**Privacy page:** the customer-facing privacy notice needs a matching
"advertising and measurement" purpose entry (consent basis; Google and ad
platforms as recipients of hashed identifiers). That page is not in this repo
yet, so the pairing edit is deferred and tracked, consistent with the Phase 1
marketing deferral (§7).

## 9. Web push notifications (NOVA-313)

| Table | Personal data | Category | Lawful basis (GDPR Art. 6) | Retention |
|---|---|---|---|---|
| `push_subscriptions` | `fcm_token` (per device FCM registration token), `user_agent` | Device identifier | 6(1)(b) contract (transactional) / 6(1)(a) consent (marketing) | `fcm_token` nulled and `revoked_at` stamped on anonymization; row retained |
| `push_messages` | `title`, `body`, `deep_link` (rendered content, may embed a first name) | Communications | 6(1)(b) contract (transactional) / 6(1)(a) consent (marketing) | `title`, `body`, `deep_link` scrubbed on anonymization; row retained |

**Processing purpose:** web push notifications delivered to a couple's browser
or device. Two lanes, mirroring email and WhatsApp:

- **Transactional** (lawful basis 6(1)(b) contract): the four allowlisted
  lifecycle triggers `account_created`, `booking_created`, `booking_confirmed`,
  `payment_succeeded` (see `docs/messaging-governance.md`, Delta 2026-07-12).
  Sent to any device the user registered a token for. Not opt-out-able as a
  category (the service the user contracted for), subject only to the top-level
  channel reachability flag.
- **Marketing** (lawful basis 6(1)(a) consent): admin broadcasts, double-gated
  by the device opt-in `user_channel_prefs.push_enabled` AND marketing consent
  `users.marketing_opt_in`. The `push_enabled` toggle is captured in the profile
  (`PATCH /me/consent`) and every change is written to the append-only
  `user_consent_log` audit trail (see §5).

**Processor:** Google LLC / Firebase Cloud Messaging (United States) delivers the
push over FCM HTTP v1 on our behalf. Data shared with Google: the device FCM
registration token and the notification content (title, body, deep link).
Transfer safeguard: Google's Data Processing Terms incorporating the EU Standard
Contractual Clauses (SCCs).

**Retention:** push data is scrubbed by the same retention sweep as the rest of
the graph (§2 items 6 and 7). Once a user is anonymized:

- their `push_subscriptions` rows have `fcm_token` nulled (the device
  identifier is removed) and `revoked_at` stamped, so the device is no longer
  reachable. The row is retained, never deleted (hard rail §24.2).
- their queued `push_messages` rows have `title`, `body`, and `deep_link`
  scrubbed to empty. The row is retained.

There is no `push_events` table: FCM has no rich delivery webhook, so
`push_messages.delivery_status` is set directly from the send response and
carries no PII beyond a provider message id.
