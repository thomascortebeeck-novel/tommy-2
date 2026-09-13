# Marketing attribution + GTM (Phase 2) — design

- **Date**: 2026-07-11
- **Status**: approved in chat 2026-07-11 (pending written-spec review)
- **Builds on**: Phase 1 email core (PR #36, branch feat/marketing-email-core). This
  phase branches off that branch (stacked; retarget the PR to develop once #36 merges).
- **Scope**: close the attribution loop email → landing → Stripe purchase, emit GTM
  dataLayer events, add an advertising consent category (cookie + account + DB).
  Phase 3 = web push (separate spec).

## 1. Goal

When a customer clicks a UTM-tagged link in a marketing email, lands, and later pays
via Stripe, the purchase is attributed to that campaign in two independent sinks:

1. a **server-side `conversions` table** (first-party, transaction-tied, always
   recorded) that lets the Phase 1 marketing dashboard show conversions per campaign;
2. a **client-side GTM dataLayer `purchase` event** (container **GTM-PG93XKCC**, gated
   on advertising consent) carrying value, plan/type, and hashed identifiers
   (`user_id` and `email`, each sha256 + md5) for Meta/Google enhanced-conversion
   matching and first-party user keying.

An **advertising** consent category is added end to end (cookie banner + onboarding +
profile + DB) so the hashed-id push and GTM load are lawfully gated.

## 2. What exists today (build on it)

- `analytics.ts` — `track()` no-ops unless `isAnalyticsAllowed()`; pluggable sink.
- `consent.ts` — cookie store with `necessary` (always) + `analytics` (opt-in);
  localStorage `novel-consent`, versioned (`CONSENT_VERSION=1`). `ConsentBanner.tsx`
  Accept-all / Only-essentials / Manage.
- `users.marketing_opt_in(+_at)`; append-only `user_consent_log`
  (`kind IN ('terms','marketing')`, `change_source`, `marketing_opt_in`).
- `me.ts` — onboarding/terms setter (~:302) and `PATCH /me/consent` (~:363) write
  `marketing_opt_in` + a consent-log row; GET `/me` projection (~:205).
- `billing.ts` — `POST /billing/checkout` (:131) creates the Stripe session;
  `billingWebhookHandler` handles `checkout.session.completed` (:59) → `billing_ledger`
  (idempotent on `provider_ref`). Voucher checkout in `vouchers.ts`.
- `BookingStatusPage.tsx` reads `?payment=success`; gift `?payment=success&code=`.
- `index.html` — strict CSP (`connect-src` Firebase + `https:`); NO analytics scripts.

## 3. Data model (schema.sql, idempotent, NOVA-311 block)

### 3.1 `conversions` (append-only)

```sql
CREATE TABLE IF NOT EXISTS conversions (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   BIGINT REFERENCES bookings(booking_id),
  user_id      BIGINT REFERENCES users(user_id),
  goal         TEXT NOT NULL DEFAULT 'purchase',
  amount_eur   NUMERIC(10,2),
  currency     TEXT NOT NULL DEFAULT 'EUR',
  utm_source   TEXT,
  utm_medium   TEXT,
  utm_campaign TEXT,
  provider_ref TEXT UNIQUE,   -- Stripe session id → idempotent (mirrors billing_ledger)
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_conversions_campaign ON conversions(utm_campaign) WHERE utm_campaign IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_conversions_goal ON conversions(goal, occurred_at DESC);
```

Rows never updated/deleted (§24.2). `utm_campaign` is the join key back to
`marketing_templates.utm_campaign` (Phase 1 sets it to the campaign, defaulting to
`template_key`).

### 3.2 Advertising consent columns

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS advertising_opt_in BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS advertising_opt_in_at TIMESTAMPTZ;
-- user_consent_log gains the advertising kind + a value column for it (marketing rows
-- keep using marketing_opt_in; advertising rows use advertising_opt_in, terms rows use
-- terms_*). Mirror the NOVA-3866 pattern.
ALTER TABLE user_consent_log DROP CONSTRAINT IF EXISTS user_consent_log_kind_check;
ALTER TABLE user_consent_log ADD CONSTRAINT user_consent_log_kind_check
  CHECK (kind IN ('terms','marketing','advertising'));
ALTER TABLE user_consent_log ADD COLUMN IF NOT EXISTS advertising_opt_in BOOLEAN;
```

## 4. Attribution flow (server-side conversions)

1. **Capture (web)** — on every page load, `captureAttribution()` reads `utm_source/
   medium/campaign` from `location.search`; if any present, stores
   `{utm_source, utm_medium, utm_campaign, ts}` in localStorage key `novel_attribution`
   (last-touch: overwrite when a new utm-bearing URL arrives). **Gated on analytics
   consent** (device storage for measurement); no analytics consent → no capture.
2. **Attach at checkout** — the client passes `getAttribution()` in the
   `POST /billing/checkout` (and voucher checkout) body as `attribution`. The API
   writes it into the Stripe session `metadata` (`utm_source/medium/campaign`).
3. **Record on payment** — `checkout.session.completed` webhook, right after the
   idempotent `billing_ledger` INSERT, writes a `conversions` row from
   `session.metadata` + amount, `ON CONFLICT (provider_ref) DO NOTHING`. Always
   recorded (first-party, consent-independent); attribution columns are null/`direct`
   when none was captured. Covers both booking and voucher payments (goal `purchase`).
4. **Report** — Phase 1 `GET /admin/marketing/overview` gains per-template
   `conversions` count + `conversion_value` (SUM amount_eur) by joining
   `conversions.utm_campaign = marketing_templates.utm_campaign`. Closes the
   goal-measurement loop the operator asked for.

## 5. GTM dataLayer (client-side)

- **Loader** `lib/gtm.ts` — injects the GTM snippet for `VITE_GTM_ID`
  (`GTM-PG93XKCC`, public, not secret) **only after advertising consent** (consistent
  with the repo's "nothing before opt-in" rule — not hardcoded in index.html; the CSP
  `script-src`/`connect-src`/`img-src` gain the Google Tag Manager + Analytics hosts).
  `pushDataLayer(obj)` pushes to `window.dataLayer` (created lazily); pre-consent it is
  a no-op. Consent Mode v2 is noted as a future refinement; Phase 2 uses load-after-
  consent.
- **`purchase` event** — fired on `BookingStatusPage` when `?payment=success` (and the
  gift page on voucher success), gated on advertising consent:
  ```
  { event: 'purchase',
    transaction_id: <bookingId|voucher code|session id>,
    value: <amount_eur>, currency: 'EUR',
    plan: <booking.type: single|multi|themed | 'voucher'>,
    user_id_sha256, user_id_md5,   // hashed internal user_id (when logged in)
    email_sha256, email_md5 }      // hashed normalized email (lowercased+trimmed)
  ```
  Hashed ids present only when the identifier exists (anonymous voucher → omit).
  Fires at most once per transaction (guard on a per-transaction localStorage flag so a
  page refresh does not double-count).
- **Hashing** `lib/hash.ts` — `sha256Hex(s)` via `crypto.subtle.digest`;
  `md5Hex(s)` via a small vendored MIT md5 (`lib/md5.ts`, Web Crypto has no md5);
  `normalizeEmail(e)` = `trim().toLowerCase()`. The dataLayer keys are documented so the
  operator maps them to Meta/Google enhanced-conversion fields in the GTM UI.

## 6. Advertising consent (cookie + account + DB)

- **Cookie store** (`consent.ts`) — add `advertising: boolean` to `ConsentState`/
  `StoredConsent`; `isAdvertisingAllowed()`; `setConsent(analytics, advertising)`;
  bump `CONSENT_VERSION` to 2 (re-prompts, since the policy materially changed).
  `acceptAll()` opts into both; `rejectNonEssential()` neither.
- **Banner** (`ConsentBanner.tsx`) — the granular "Manage" panel gains a third
  advertising toggle (bilingual, on-voice copy). Accept-all / essentials unchanged.
- **Account** — new `users.advertising_opt_in`; set during **onboarding** (the terms/
  consent step) and editable on the **profile** page, mirroring `marketing_opt_in`:
  `me.ts` onboarding setter + `PATCH /me/consent` accept `advertisingOptIn: boolean`,
  write the column + `advertising_opt_in_at` + a `user_consent_log` row
  (`kind='advertising'`, `advertising_opt_in` value, `change_source`); GET `/me`
  projection adds `advertisingOptIn`.
- **Reconciliation** — for a logged-in user, on load we hydrate the cookie store's
  `advertising` flag from `advertisingOptIn` (account choice governs the device);
  toggling it in onboarding/profile writes the DB AND updates the cookie store. The
  banner remains the device gate for anonymous visitors.

## 7. Testing

- **Web unit**: `hash.ts`/`md5.ts` known-vector tests ("" and "abc" for both algos);
  `attribution.ts` capture (utm present → stored; gated off without analytics consent;
  last-touch overwrite); `consent.ts` advertising gate + version-2 re-prompt +
  account-hydration; `gtm.ts` no push / no script pre-consent, push + inject
  post-consent; the `purchase` payload builder (correct keys, hashed values, once-per-
  transaction guard, hashes omitted when id absent).
- **API**: checkout attaches attribution to session metadata; webhook writes a
  `conversions` row from metadata idempotently (double webhook → 1 row); voucher path
  covered; overview conversions-per-campaign counts (2 conversions on one campaign →
  count 2, value summed).
- **Consent**: `advertisingOptIn` round-trip via onboarding + `PATCH /me/consent`,
  consent-log row appended with `kind='advertising'`.
- No third-party network in tests; GTM loader is injected only under a mocked
  consent-granted state and asserted via the created script element, never a real load.

## 8. Compliance

- GDPR data map + privacy page: add an "advertising / measurement" purpose (legal
  basis: consent via `advertising_opt_in`), Google (GTM/Analytics) + any ad platform as
  recipients of hashed identifiers, and the `conversions` table (first-party, retained
  with the standard anonymization sweep — scrub `user_id` linkage on anonymize; keep
  aggregate campaign counts). Privacy-page edit is deferred like Phase 1's until that
  file lands on develop (tracked).
- Retention: extend the worker sweep to null `conversions.user_id` (and any hashed
  values if stored) for anonymized users; keep the row for aggregate reporting.

## 9. Config & deploy

- New env `VITE_GTM_ID=GTM-PG93XKCC` (web build; public). Documented in `.env.example`.
- No new secrets. No worker changes (this phase is API + web only).
- Schema appended to schema.sql (idempotent), applied manually to local DB.

## 10. Out of scope (Phase 3 / later)

- Web push (Phase 3, separate spec).
- Server-side Meta CAPI / Google Ads API forwarding (this phase stops at the
  dataLayer/GTM boundary; the operator wires tags in GTM).
- Consent Mode v2 signal integration (load-after-consent is used now).
- Multi-touch / first-touch attribution models (last-touch only).
