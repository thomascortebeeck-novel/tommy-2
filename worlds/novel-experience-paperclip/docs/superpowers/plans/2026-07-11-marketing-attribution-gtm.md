# Marketing Attribution + GTM (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Attribute Stripe purchases back to marketing-email UTM campaigns in a server-side `conversions` table and a consent-gated GTM `purchase` dataLayer event (hashed user_id + email), with a new advertising consent category across cookie banner, onboarding, profile, and DB.

**Architecture:** Two attribution sinks — (1) server-side `conversions` written by the Stripe `checkout.session.completed` webhook from UTM params the client attached to the session metadata at checkout; (2) client-side GTM dataLayer `purchase` event on the booking/gift success page, gated on advertising consent. Advertising consent is a first-class category (localStorage cookie store + `users.advertising_opt_in` DB column, set in onboarding/profile). Spec: `docs/superpowers/specs/2026-07-11-marketing-attribution-gtm-design.md` — read it first.

**Tech Stack:** Express + pg + zod + vitest (services/api); React + React Query + i18next + Vitest/Testing-Library (apps/web); Web Crypto SubtleCrypto (sha256) + a small vendored md5; Google Tag Manager (container GTM-PG93XKCC).

## Global Constraints

- Repo root `C:\Users\ThomasCortebeeck\novel-experience-paperclip`, branch `feat/marketing-attribution-gtm` (stacked on feat/marketing-email-core / PR #36).
- Never `git push`; never stage/commit `paperclip/*`; commit messages end with `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`. Executor subagents never push.
- Nothing leaves the browser before consent: GTM script loads ONLY after advertising consent; `dataLayer` push is a no-op pre-consent; UTM capture to device storage requires analytics consent. The server-side `conversions` row is first-party and is written regardless of cookie consent.
- Customer-facing copy (banner, onboarding, profile toggles): no em/en dashes (— –), no raw `YYYY-MM-DD`, Novel voice, bilingual nl+en i18n.
- Append-only tables (`conversions`, `user_consent_log`): never UPDATE/DELETE except where schema comments allow.
- Schema changes: append idempotent DDL to `services/api/src/db/schema.sql` (NOVA-311 dated block), apply to local DB with `podman exec -i novel-db psql -U novel -d novel < services/api/src/db/schema.sql` (idempotent, run twice to prove).
- Tests: vitest. Per-package: `pnpm -C services/api test`, `pnpm -C apps/web test`. DB-backed API integration gated by `RUN_DB_TESTS=1` (follow `marketing-templates.integration.test.ts`). Web unit tests follow existing `apps/web/src/**/__tests__` conventions. Final gate: `pnpm verify` from root.
- GTM id `GTM-PG93XKCC` is public (not a secret); env var `VITE_GTM_ID`.
- Commit after every task.

## File Structure

- `services/api/src/db/schema.sql` — append NOVA-311 (conversions table + advertising consent columns/CHECK).
- `apps/web/src/lib/md5.ts` (new) — vendored MIT md5 hex.
- `apps/web/src/lib/hash.ts` (new) — `sha256Hex`, `md5Hex`, `normalizeEmail`.
- `apps/web/src/lib/attribution.ts` (new) — capture/get/clear UTM attribution (analytics-consent-gated storage).
- `apps/web/src/lib/consent.ts` (modify) — add `advertising` category, version bump, account hydration.
- `apps/web/src/lib/gtm.ts` (new) — consent-gated GTM loader + `pushDataLayer`.
- `apps/web/src/lib/purchaseEvent.ts` (new) — build + fire the `purchase` dataLayer event, once-per-transaction.
- `apps/web/src/components/ConsentBanner.tsx` (modify) — advertising toggle in Manage panel.
- `apps/web/src/pages/OnboardingPage.tsx` + `ProfilePage.tsx` (modify) — advertising opt-in toggle.
- `apps/web/src/pages/BookingStatusPage.tsx` + `GiftPage.tsx` (modify) — fire purchase event on success.
- the booking checkout call site (modify) — attach attribution to `POST /billing/checkout`.
- `services/api/src/routes/billing.ts` + `vouchers.ts` (modify) — attribution → session metadata → conversions row.
- `services/api/src/routes/me.ts` (modify) — advertisingOptIn in onboarding setter + `PATCH /me/consent` + GET projection.
- `services/api/src/routes/marketing.ts` (modify) — overview conversions-per-campaign.
- `.env.example`, `index.html` (CSP), i18n locale files (modify).

---

### Task 1: Schema — conversions table + advertising consent columns

**Files:**
- Modify: `services/api/src/db/schema.sql` (append)

**Interfaces:**
- Produces: table `conversions` (id, booking_id, user_id, goal default 'purchase', amount_eur, currency default 'EUR', utm_source, utm_medium, utm_campaign, provider_ref UNIQUE, occurred_at, created_at) + indexes; `users.advertising_opt_in BOOLEAN NOT NULL DEFAULT FALSE` + `advertising_opt_in_at TIMESTAMPTZ`; `user_consent_log` kind CHECK extended to include 'advertising' + new nullable `advertising_opt_in BOOLEAN` column. Copy the DDL verbatim from spec §3.1–§3.2.

- [ ] **Step 1: Append the NOVA-311 block** headed `-- ============ NOVA-311: Marketing attribution + advertising consent (Phase 2) ============` with a spec pointer comment, containing the exact DDL from spec §3.1 (conversions + 2 indexes) and §3.2 (users columns; the `DROP CONSTRAINT IF EXISTS user_consent_log_kind_check` + `ADD CONSTRAINT ... CHECK (kind IN ('terms','marketing','advertising'))`; `ADD COLUMN IF NOT EXISTS advertising_opt_in BOOLEAN`). Add a table comment on `conversions` noting append-only (§24.2) and that `utm_campaign` joins `marketing_templates.utm_campaign`.
- [ ] **Step 2: Apply twice** — `podman exec -i novel-db psql -U novel -d novel < services/api/src/db/schema.sql` (run twice; both exit 0, only "already exists" NOTICEs on the second).
- [ ] **Step 3: Verify** — `podman exec novel-db psql -U novel -d novel -c "\d conversions" -c "\d user_consent_log"` shows the columns + the extended kind CHECK.
- [ ] **Step 4: Commit** — `feat(db): conversions table + advertising consent (NOVA-311)`

---

### Task 2: Web hashing — md5 + hash utils

**Files:**
- Create: `apps/web/src/lib/md5.ts`, `apps/web/src/lib/hash.ts`
- Test: `apps/web/src/lib/__tests__/hash.test.ts` (follow existing web test dir convention — check where a sibling lib test lives, e.g. consent/analytics tests)

**Interfaces:**
- Produces:
```ts
// md5.ts
export function md5Hex(input: string): string;   // lowercase hex
// hash.ts
export async function sha256Hex(input: string): Promise<string>; // lowercase hex, via crypto.subtle
export function normalizeEmail(email: string): string;           // trim().toLowerCase()
export async function hashIdentifier(raw: string): Promise<{ sha256: string; md5: string }>;
```

- [ ] **Step 1: Write failing tests** — md5 known vectors: `md5Hex("")==="d41d8cd98f00b204e9800998ecf8427e"`, `md5Hex("abc")==="900150983cd24fb0d6963f7d28e17f72"`; sha256 known vectors: `sha256Hex("")` = `"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"`, `sha256Hex("abc")` = `"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"`; `normalizeEmail(" Foo@Bar.COM ")==="foo@bar.com"`; `hashIdentifier("foo@bar.com")` returns both hex digests.
- [ ] **Step 2: Run** `pnpm -C apps/web test -- hash` — FAIL (module missing).
- [ ] **Step 3: Implement** — vendor a compact MIT-licensed md5 into `md5.ts` (include the license header + source note); `hash.ts` uses `crypto.subtle.digest("SHA-256", new TextEncoder().encode(input))` → hex. Guard: if `crypto.subtle` is unavailable (insecure context) `sha256Hex` rejects; callers catch.
- [ ] **Step 4: Run** `pnpm -C apps/web test -- hash` — PASS.
- [ ] **Step 5: Commit** — `feat(web): sha256 + md5 hashing utils`

---

### Task 3: Web attribution capture

**Files:**
- Create: `apps/web/src/lib/attribution.ts`
- Test: `apps/web/src/lib/__tests__/attribution.test.ts`

**Interfaces:**
- Consumes: `isAnalyticsAllowed` from `consent.ts`.
- Produces:
```ts
export interface Attribution { utm_source?: string; utm_medium?: string; utm_campaign?: string; ts: string; }
export function captureAttribution(search: string): void; // parse utm_*; store if any present AND analytics consent
export function getAttribution(): Attribution | null;      // read localStorage 'novel_attribution'
export function clearAttribution(): void;
```
localStorage key `novel_attribution`. Last-touch: a new utm-bearing URL overwrites. `captureAttribution` is a no-op when analytics consent is absent OR no utm_* present.

- [ ] **Step 1: Write failing tests** — `captureAttribution("?utm_source=news&utm_campaign=welcome")` with analytics consent on → `getAttribution()` returns those; without analytics consent → null; a second capture with a new campaign overwrites; a URL with no utm params leaves any existing value untouched; malformed/no storage degrades gracefully (no throw). Use the consent test seam (`__resetConsentForTests` / `setConsent`) to toggle consent.
- [ ] **Step 2: Run** `pnpm -C apps/web test -- attribution` — FAIL.
- [ ] **Step 3: Implement** — parse with `URLSearchParams`; only persist keys that are present; JSON in localStorage; wrap storage in try/catch (mirror consent.ts error handling, `notifyCritical` on failure).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(web): UTM attribution capture (analytics-consent-gated)`

---

### Task 4: Advertising consent category

**Files:**
- Modify: `apps/web/src/lib/consent.ts`, `apps/web/src/components/ConsentBanner.tsx`
- Modify: i18n locale files (find via searching an existing ConsentBanner key)
- Test: extend `apps/web/src/lib/__tests__/consent.test.ts` (or create if absent) + the ConsentBanner test if one exists

**Interfaces:**
- Produces on `consent.ts`: `ConsentState` gains `advertising: boolean`; `StoredConsent` gains `advertising`; `isAdvertisingAllowed(): boolean`; `setConsent(analytics: boolean, advertising: boolean): void`; `acceptAll()` sets both true; `rejectNonEssential()` both false; `CONSENT_VERSION = 2`; new `hydrateAdvertisingFromAccount(optIn: boolean): void` that sets `advertising` from the account value without flipping `decided` unless already decided (used at login). Keep `isAnalyticsAllowed()`.

- [ ] **Step 1: Write failing tests** — default state has `advertising:false`; `setConsent(true,true)` → both allowed + persisted with `v:2`; a stored `v:1` entry is treated as undecided (re-prompt); `isAdvertisingAllowed()` true only when decided AND advertising; `acceptAll` both true, `rejectNonEssential` both false; `hydrateAdvertisingFromAccount(true)` flips advertising for an already-decided user.
- [ ] **Step 2: Run** `pnpm -C apps/web test -- consent` — FAIL.
- [ ] **Step 3: Implement** — extend the store (add `advertising` through `readStorage`/`persist`/`setConsent`), bump `CONSENT_VERSION` to 2. Keep the single-source observable pattern. In `ConsentBanner.tsx`, add a third toggle in the granular Manage panel labeled from new i18n keys `consent.advertising.*` (nl+en, on-voice); Accept-all opts into it, Only-essentials does not.
- [ ] **Step 4: Run** `pnpm -C apps/web test` — PASS (consent + any banner test).
- [ ] **Step 5: Commit** — `feat(web): advertising consent category (banner + store, v2)`

---

### Task 5: GTM loader + purchase event

**Files:**
- Create: `apps/web/src/lib/gtm.ts`, `apps/web/src/lib/purchaseEvent.ts`
- Modify: `apps/web/index.html` (CSP: allow GTM/GA hosts in script-src/img-src/connect-src), `.env.example` (VITE_GTM_ID)
- Test: `apps/web/src/lib/__tests__/gtm.test.ts`, `apps/web/src/lib/__tests__/purchaseEvent.test.ts`

**Interfaces:**
- Consumes: `isAdvertisingAllowed` (consent.ts), `sha256Hex`/`md5Hex`/`normalizeEmail`/`hashIdentifier` (hash.ts).
- Produces:
```ts
// gtm.ts
export function ensureGtmLoaded(): void;             // inject GTM-<VITE_GTM_ID> script ONCE, only if advertising allowed
export function pushDataLayer(obj: Record<string, unknown>): void; // no-op unless advertising allowed
// purchaseEvent.ts
export interface PurchaseInput { transactionId: string; value?: number; currency?: string; plan: string; userId?: string | number | null; email?: string | null; }
export async function firePurchase(p: PurchaseInput): Promise<boolean>; // builds event, hashes ids, guards once-per-tx, pushes; returns whether pushed
```
`firePurchase` returns false (no-op) when advertising consent absent OR the transaction was already fired (localStorage guard key `novel_purchase_fired:<transactionId>`). Event shape per spec §5: `{event:'purchase', transaction_id, value, currency, plan, user_id_sha256, user_id_md5, email_sha256, email_md5}` — hashed pairs omitted when the source id/email is absent.

- [ ] **Step 1: Write failing tests** — `pushDataLayer` pushes to `window.dataLayer` when advertising allowed, no-ops (and creates no dataLayer) when not; `ensureGtmLoaded` injects exactly one `<script src*="googletagmanager.com/gtm.js?id=GTM-...">` when allowed, none when not, idempotent on a second call; `firePurchase` with consent+ids → returns true, dataLayer last entry has `event:'purchase'` and all four hashed fields with correct hex; a second `firePurchase` for the same `transactionId` → false (guard); `firePurchase` without `userId`/`email` omits those hashed keys; without advertising consent → false and nothing pushed. Mock consent via the test seam; assert on injected script element + `window.dataLayer`.
- [ ] **Step 2: Run** `pnpm -C apps/web test -- gtm purchaseEvent` — FAIL.
- [ ] **Step 3: Implement** gtm.ts (read `import.meta.env.VITE_GTM_ID`; standard GTM snippet built in code; guard double-inject with a module flag) and purchaseEvent.ts (hash via hash.ts, once-per-tx localStorage guard). Add `VITE_GTM_ID=GTM-PG93XKCC` to `.env.example` with a public-not-secret note. Extend index.html CSP to allow `https://www.googletagmanager.com` (script-src), `https://*.google-analytics.com https://*.googletagmanager.com` (connect-src/img-src) — minimal hosts.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(web): consent-gated GTM loader + purchase dataLayer event`

---

### Task 6: API — attribution → Stripe metadata → conversions row

**Files:**
- Modify: `services/api/src/routes/billing.ts` (checkout body accepts `attribution`; webhook writes conversions), `services/api/src/index.ts` (Stripe session metadata wiring if createCheckoutSession is defined there — check), `services/api/src/routes/vouchers.ts` (same for voucher checkout)
- Modify: `packages/shared/src/schemas.ts` if the checkout body schema lives there (attribution optional object: utm_source/medium/campaign each `z.string().max(200).optional()`)
- Test: extend the billing webhook test + a RUN_DB_TESTS conversions integration test

**Interfaces:**
- Consumes: `conversions` table (Task 1).
- Produces: `POST /billing/checkout` (and voucher checkout) accept optional `attribution:{utm_source?,utm_medium?,utm_campaign?}` → written to Stripe session `metadata` (keys `utm_source/utm_medium/utm_campaign`). `checkout.session.completed` handler, after the `billing_ledger` INSERT (and voucher UPDATE), INSERTs a `conversions` row: `{booking_id, user_id, goal:'purchase', amount_eur:<from session amount_total/100 or booking fee>, currency:'EUR', utm_* from metadata, provider_ref:<session id>}` `ON CONFLICT (provider_ref) DO NOTHING`. Non-throwing relative to the webhook ack (wrap; a conversions failure must not 500 the webhook or double-write the ledger).

- [ ] **Step 1: Write failing tests** — (mocked) checkout handler puts `attribution` into the Stripe session metadata arg; (integration, RUN_DB_TESTS) simulate `checkout.session.completed` with metadata utm_* → exactly one `conversions` row with the right columns; a duplicate webhook → still one row (provider_ref conflict); a session with no attribution → a conversions row with null utm; voucher payment → a conversions row too.
- [ ] **Step 2: Run** `pnpm -C services/api test -- billing` (and `RUN_DB_TESTS=1 ... conversions`) — FAIL.
- [ ] **Step 3: Implement** — thread `attribution` through the checkout create (validate with zod), set metadata; in the webhook, read `event.data.object.metadata`, insert the conversions row in the same handler after the ledger write, guarded + wrapped. Reuse amount from the session where available.
- [ ] **Step 4: Run** — PASS (both).
- [ ] **Step 5: Commit** — `feat(api): attribution → Stripe metadata → conversions on payment`

---

### Task 7: API — advertising opt-in (onboarding + profile + projection)

**Files:**
- Modify: `services/api/src/routes/me.ts` (onboarding/terms setter ~:302; `PATCH /me/consent` ~:363; GET `/me` projection ~:205,149)
- Test: extend the me.ts route tests

**Interfaces:**
- Consumes: `users.advertising_opt_in`, `user_consent_log` (Task 1).
- Produces: the onboarding/terms setter and `PATCH /me/consent` accept optional `advertisingOptIn: boolean`; when present, `UPDATE users SET advertising_opt_in=$, advertising_opt_in_at=now()` + INSERT `user_consent_log (user_id, kind, advertising_opt_in, change_source)` VALUES ($, 'advertising', $, <'signup'|'profile'>) — only on an actual change for PATCH (skip the log row when unchanged, matching the marketing pattern). GET `/me` projection returns `advertisingOptIn`.

- [ ] **Step 1: Write failing tests** — onboarding setter with `advertisingOptIn:true` flips the column + appends a `kind='advertising'` consent-log row with `change_source='signup'`; `PATCH /me/consent {advertisingOptIn:true}` flips it + appends `change_source='profile'`; repeat PATCH with the same value → no new advertising log row; GET `/me` returns `advertisingOptIn`. `advertisingOptIn` non-boolean → 422.
- [ ] **Step 2: Run** `pnpm -C services/api test -- me` — FAIL.
- [ ] **Step 3: Implement** — mirror the existing marketingOptIn handling (same validation, same transactional write, same change-only guard) for advertisingOptIn; add to the projection SELECT + response.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(api): advertising opt-in in onboarding, profile, and /me`

---

### Task 8: Web wiring — capture on load, attach at checkout, hydrate consent, fire purchase, toggles

**Files:**
- Modify: `apps/web/src/App.tsx` (call `captureAttribution(window.location.search)` on mount; hydrate advertising consent from `/me` when authed)
- Modify: the booking checkout call site (search the `POST`/`/billing/checkout` caller under apps/web/src — attach `getAttribution()` as `attribution`) and the voucher checkout caller
- Modify: `apps/web/src/pages/BookingStatusPage.tsx` (`?payment=success` → `firePurchase({transactionId: bookingId, value, currency:'EUR', plan: booking.type, userId, email})`), `apps/web/src/pages/GiftPage.tsx` (voucher success → firePurchase with plan `'voucher'`)
- Modify: `apps/web/src/pages/OnboardingPage.tsx` + `ProfilePage.tsx` (advertising opt-in toggle wired to the onboarding setter / `PATCH /me/consent` with `advertisingOptIn`; hydrate the consent store on change)
- Modify: i18n locales (onboarding/profile advertising labels, nl+en)
- Test: extend existing page/component tests where present; at minimum a test that the checkout caller includes `attribution` when present and that the profile toggle calls the mutation with `advertisingOptIn`

**Interfaces:**
- Consumes: everything from Tasks 2–7 (`captureAttribution`/`getAttribution`, `firePurchase`, `isAdvertisingAllowed`/`hydrateAdvertisingFromAccount`, the `/me` advertisingOptIn field, the checkout attribution body).

- [ ] **Step 1: Write failing tests** — the booking checkout mutation body includes `attribution` from `getAttribution()` when set; the profile advertising toggle fires `PATCH /me/consent` with `{advertisingOptIn:<new>}` and calls `hydrateAdvertisingFromAccount`; a `BookingStatusPage` render with `?payment=success` calls `firePurchase` once with the booking's type/id. (Mock `firePurchase`/api client per existing page-test patterns; if pages lack tests, add focused ones for the new wiring only and note it.)
- [ ] **Step 2: Run** `pnpm -C apps/web test` — FAIL on the new assertions.
- [ ] **Step 3: Implement** — the App-mount capture + login hydration (read advertisingOptIn from the `/me` query and call `hydrateAdvertisingFromAccount`); attach attribution at both checkout call sites; fire purchase on both success pages (guarded once-per-tx already in firePurchase); onboarding + profile toggles (mirror the existing marketing/terms toggle UI). All new copy via i18n nl+en, dash-free.
- [ ] **Step 4: Run** `pnpm -C apps/web test` + `pnpm -C apps/web typecheck` + check-i18n — PASS, no missing keys.
- [ ] **Step 5: Commit** — `feat(web): wire attribution capture, purchase event, advertising toggles`

---

### Task 9: Marketing overview — conversions per campaign

**Files:**
- Modify: `services/api/src/routes/marketing.ts` (GET overview query + payload)
- Modify: `apps/web/src/components/admin/marketing/OverviewPanel.tsx` (show conversions + value columns)
- Test: extend the marketing overview integration test + OverviewPanel test

**Interfaces:**
- Consumes: `conversions` (Task 1), the Phase 1 overview.
- Produces: overview `templates[]` rows gain `conversions` (COUNT) and `conversion_value` (SUM amount_eur) via `LEFT JOIN conversions c ON c.utm_campaign = t.utm_campaign AND c.goal='purchase'`, grouped per template. The panel renders the two columns (value formatted as EUR).

- [ ] **Step 1: Write failing tests** — (integration) two conversions rows on `utm_campaign='welcome'` + a template with `utm_campaign='welcome'` → overview row shows `conversions:2`, `conversion_value` = sum; a template with no matching conversions → 0/0. (UI) OverviewPanel renders the conversions column from the payload.
- [ ] **Step 2: Run** `RUN_DB_TESTS=1 pnpm -C services/api test -- marketing` and `pnpm -C apps/web test -- OverviewPanel` — FAIL.
- [ ] **Step 3: Implement** — extend the overview SQL (keep it grouped, no cartesian blow-up: aggregate conversions in a subquery keyed by utm_campaign, LEFT JOIN by template.utm_campaign). Add the columns to the payload type + panel table + i18n headers (nl+en).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** — `feat(marketing): conversions-per-campaign in the overview dashboard`

---

### Task 10: Compliance docs + retention + full verify

**Files:**
- Modify: `docs/gdpr-data-map.md` (advertising/measurement purpose + conversions table + Google/ad recipients of hashed ids)
- Modify: `services/worker/src/app.ts` `handleRetention` (null `conversions.user_id` for anonymized users, keep the row) + extend the retention test
- Test: worker retention test; then full `pnpm verify`

**Interfaces:**
- Consumes: `conversions` (Task 1).

- [ ] **Step 1: Failing worker retention test** — an anonymized user's `conversions.user_id` is nulled, a non-anonymized user's is untouched; the row itself survives (aggregate reporting). Then implement the idempotent UPDATE (guard `user_id IS NOT NULL`), matching the existing anonymize style. Run `pnpm -C services/worker typecheck` AND `pnpm -C services/worker test` (both green — typecheck matters, vitest strips types).
- [ ] **Step 2: GDPR data map** — add the advertising/measurement processing purpose (legal basis consent via `advertising_opt_in`), Google (GTM/Analytics) + ad platforms as recipients of hashed `user_id`/`email`, the `conversions` table (first-party, `user_id` nulled on anonymize, aggregate retained). Privacy-page pairing edit deferred (stranded file — note it). Dash-free where customer-facing.
- [ ] **Step 3: Full gate** — `pnpm verify` from root green (lint+typecheck+test+i18n); `RUN_DB_TESTS=1 pnpm -C services/api test` green.
- [ ] **Step 4: Commit** — `feat(ops): conversions retention scrub + GDPR data map (Phase 2)`. STOP — do not push; report for per-push approval.
