# Workstream F — Code Quality Review (hotspots)

Repo: `novel-experience-flowfix` · Date: 2026-07-24 · Scope: worker `app.ts` + `matching/*`, api `admin/me/marketing/bookings/billing` routes, web `BookingPage/ProfilePage/PartnersTab`. Read-only. CI already runs lint/tsc, so style is out of scope.

## Executive summary

No clean **P0** (no sweep can double-send under normal operation, no swallowed catch hides a payment failure). Idempotency discipline is genuinely good: day-of, escalate, contingency, essentials, and the three dispatch sweeps all use transactions and/or `dedupe_key`/`NOT EXISTS`/`ON CONFLICT` guards — the H1 pattern held across the codebase. Billing webhook + refund are append-only and idempotent.

The dominant systemic issue is **P1 F1: not a single external call has a timeout.** WhatsApp Graph, FCM (token + send), Resend, Open-Meteo, Slack, and partner-webhook POSTs all call bare `fetch` with no `AbortController`/`AbortSignal.timeout`. The only timeout in the entire `services/` tree is `gcpIdentity.ts:47`. Dispatch sweeps process up to 100 rows sequentially; one hung provider socket blocks the whole sweep indefinitely — exactly the failure the charter called out. Retry loops sleep *between* attempts but each individual `fetch` can still hang forever.

Secondary themes: the three dispatch sweeps are **at-least-once** (send-then-mark; a crash in the send→UPDATE window re-sends — F4); `handleOrchestrate` partner-outreach inserts lack the dedupe guard its sibling inserts have (F5); one N+1 in the email sweep (F6); full-catalog loads in `handleMatch` (F7, fine at current scale); one genuinely unvalidated write path `PATCH /me` including a phone field that bypasses the E.164 check enforced elsewhere (F9); and a silent-failure image upload in `PartnersTab` (F11). `ProfilePage` is exemplary (cleanly decomposed, per-query loading/error); `BookingPage` is a ~1000-line monolith (F12).

Type safety is disciplined: typed `dbQuery<>` generics, zod on almost every route input, external API responses cast with `as` but accessed defensively (optional chaining + defaults) and signature-gated where untrusted — low risk.

| ID | Sev | Category | One-liner |
|----|-----|----------|-----------|
| F1 | **P1** | error-handling | No timeout on any external fetch (WA/FCM/Resend/Maps-weather/Slack/webhook) |
| F2 | P2 | error-handling | `getForecastSafe` "graceful degradation" doesn't cover a hung fetch |
| F3 | P3 | error-handling | `void enqueue…()` inside try/catch — async rejection escapes; inconsistent `.catch` |
| F4 | P2 | idempotency | Dispatch WA/email/push are at-least-once (send-then-mark; crash window re-sends) |
| F5 | P2 | idempotency | `handleOrchestrate` partner-outreach inserts lack NOT-EXISTS/ON-CONFLICT guard |
| F6 | P2 | n+1 | Email sweep runs one suppression SELECT per row (≤50/sweep) |
| F7 | P3 | n+1 | `handleMatch` loads entire catalog tables (no WHERE/LIMIT) per match |
| F8 | P3 | n+1 | `handleMatch` per-candidate single-row INSERT loop |
| F9 | P2 | zod | `PATCH /me` writes 5 profile cols unvalidated; phone bypasses E.164 check |
| F10 | P3 | zod | `/me/restrictions` + `/me/interests` cast array elements `as string[]` blind |
| F11 | P2 | frontend | `PartnersTab` image upload has try/finally, no catch → silent failure |
| F12 | P2 | frontend | `BookingPage` ~1000-line component mixes 2 fetches + 15 useState + submit + render |
| F13 | P3 | frontend | `BookingPage` taxonomy query: `retry:false`, no error state → silent empty theme list |
| F14 | P3 | frontend | `BookingPage` useEffect deps `[taxonomy]` omit `intent`/`themeId` |

---

## Error handling

### F1 — [P1] No timeout on any external service call (systemic)
**Confidence: high.** A grep for `AbortSignal|AbortController|signal:|timeout|setGlobalDispatcher|undici` across `services/` finds exactly one real timeout: `services/api/src/lib/gcpIdentity.ts:47` (`signal: AbortSignal.timeout(2000)`). Every other outbound call is a bare `fetch`:

- `services/worker/src/whatsapp.ts:140` (Graph API send):
```ts
const resp = await fetchImpl(url, {
  method: "POST",
  headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
  body: serialized,
});   // no signal / no timeout
```
- `services/worker/src/push-sender.ts:240` (FCM OAuth token exchange) and `:270` (FCM message send) — both bare `fetchImpl(...)`.
- `services/worker/src/mailer.ts:162` (Resend send) — bare `fetchImpl(...)`.
- `services/worker/src/matching/weather.ts:58` (Open-Meteo) — `const resp = await fetchImpl(url);`.
- `services/worker/src/app.ts:675, 1522, 1873` — Slack failure alert, `notifyPartnerSlack`, and the partner webhook POST — all bare `deps.fetchImpl(...)`.

**Failure scenario:** Meta/FCM/Resend holds the socket open without responding (provider incident, LB black-hole). The dispatch sweep loops `for (const msg of pending)` (`app.ts:597/744/901`, ≤100 rows) and `await deps.sendWhatsApp(...)` on line 644 never resolves. The whole sweep hangs; the Cloud Scheduler HTTP call times out but the worker keeps the promise pending, and no further rows drain. The WhatsApp/mailer retry loops (`whatsapp.ts:138`, `mailer.ts:159`) do not help — they only `sleep()` between attempts; the individual `fetch` inside each attempt has no ceiling. Fix: wrap every provider `fetch` with `AbortSignal.timeout(ms)` (or a global undici dispatcher with `headersTimeout`/`bodyTimeout`).

### F2 — [P2] `getForecastSafe` degradation does not cover a hang
**Confidence: high.** `services/worker/src/matching/weather.ts:156`:
```ts
export async function getForecastSafe(...) {
  try { return await getForecastCached(...); }
  catch (err) { console.warn(...); return null; }   // catches a REJECTION, not a hang
}
```
The underlying `getForecast` fetch (`weather.ts:58`) has no timeout (F1). A `try/catch` only converts a *rejected* promise to `null`; an indefinitely-pending fetch is never caught. **Scenario:** Open-Meteo stalls during the Fri/Sat contingency sweep → `handleContingency` (`app.ts:3341 await getForecastSafe(...)`) blocks on the first at-risk booking and the sweep never completes, despite the code being written to "degrade gracefully." Same exposure in `handleMatch` (`app.ts:1173`). Fix depends on F1.

### F3 — [P3] `void enqueueTriggeredEmails(...)` inside try/catch; inconsistent `.catch`
**Confidence: high.** `services/api/src/routes/billing.ts:135` and `:193`:
```ts
try {
  void enqueueTriggeredEmails(enqueueDepsFromApp(deps), "payment_succeeded", {...});
} catch (triggerErr) {
  console.error("[billing/webhook] payment_succeeded enqueue failed", triggerErr);
}
```
The comment says "Wrapped so it can NEVER break the webhook." It doesn't break the webhook — but only because it isn't awaited; the `try/catch` catches nothing an `await` would (only a synchronous throw from `enqueueDepsFromApp`). A rejection from `enqueueTriggeredEmails` becomes an **unhandled promise rejection** (process-level warning/crash depending on config), not the logged line the author expects. Sibling inconsistency: `webhooks.ts:342` `void handleDinnerGameReply(...)` has no `.catch`, while `webhooks.ts:349` `void routeInboundReply(...).catch(...)` does. Prefer `.catch()` on the fire-and-forget promise over a try/catch that can't see it.

---

## Idempotency / concurrency

**Positive baseline (verified):** `handleDayOf` (`app.ts:2595` txn + `step_key`/`ON CONFLICT` guards), `handleEscalate` (`app.ts:2183/2270/2324` txns, FOR UPDATE, count guard at 2288), `handleContingency` (`app.ts:3381` txn + `ON CONFLICT (booking_id)`), `enqueueEssentials24h` (`app.ts:2977-3042` `ON CONFLICT (dedupe_key)` / `NOT EXISTS` on every insert), and `recordConversion`/refund in `billing.ts` (`ON CONFLICT (provider_ref)`) are all correctly guarded. The two findings below are the gaps.

### F4 — [P2] Dispatch sweeps are at-least-once (send-then-mark)
**Confidence: high.** All three dispatch sweeps send to the provider *before* the guarded UPDATE. `handleDispatch`, `app.ts:644-666`:
```ts
const msgId = await deps.sendWhatsApp(msg.to_phone, body, ...);   // provider send
const status = msgId ? "sent" : "failed";
await dbWithTransaction(async (client) => {
  await client.query(
    `UPDATE whatsapp_messages SET sent_at = NOW(), ... WHERE id = $4 AND sent_at IS NULL`,
    [msgId, status, body, msg.id]);
});
```
Same shape in `handleDispatchEmail` (`app.ts:773 mailer.send` → `779` UPDATE) and `handleDispatchPush` (`app.ts:925 sendPush` → `939` UPDATE). **Scenario:** the process is killed (deploy, OOM, Cloud Run scale-in) after `sendWhatsApp` returns a real provider id but before the UPDATE commits. The row keeps `sent_at IS NULL`, so the next sweep re-selects it (`WHERE wm.sent_at IS NULL`, `app.ts:582`) and re-sends — a duplicate user-facing WhatsApp/email/push. No provider-side idempotency key is used. The `sent_at IS NULL` guard makes the *DB write* idempotent but not the *send*. This is inherent to send-then-mark; it is uniform across the three sweeps, so if accepted it should be accepted consciously (narrow crash window). A provider idempotency key (WA/Resend support one) or a "mark-sending then send then mark-sent" two-phase would close it.

### F5 — [P2] `handleOrchestrate` partner-outreach inserts lack a dedupe guard
**Confidence: medium** (reachability-gated). Inside the orchestrate transaction, the couple-notification and confirm-token inserts are idempotent, but the partner-outreach inserts are not. `app.ts:1760` (WhatsApp) and `app.ts:1775` (email):
```ts
const { rows: waRows } = await client.query<{ id: number }>(
  `INSERT INTO partner_messages (booking_id, slot_id, partner_id, direction, channel, body, template_id)
   VALUES ($1, $2, $3, 'outbound', 'whatsapp', $4, 'partner_outreach_whatsapp')
   RETURNING id`, [bookingId, slotId, partnerId, waBody]);   // no NOT EXISTS / ON CONFLICT
```
Contrast the sibling `booking_approved` insert (`app.ts:1732` `SELECT ... WHERE NOT EXISTS (...)`) and the token insert (`app.ts:1789` `ON CONFLICT (token_hash) DO NOTHING`). Line 1709 explicitly lets orchestrate proceed for `status === "contacting"`, and `pmId`s collected here drive the post-commit partner WhatsApp send (`app.ts:1835-1845`). **Scenario:** orchestrate is invoked twice on a `contacting` booking for the same slot/partner (e.g. an admin re-dispatch, a retry, or a future caller) → a second `partner_messages` row **and** a second partner WhatsApp send for the same candidate. The normal escalation path is protected (escalate's `has_unused_token` EXISTS check at `app.ts:2225` makes the re-point a no-op once a live token exists), which is why this is medium not high — but the insert itself is unguarded.

---

## N+1 / query patterns

### F6 — [P2] Email dispatch runs a suppression SELECT per row
**Confidence: high.** `app.ts:744-751`:
```ts
for (const msg of pending) {              // ≤50 rows
  const { rows: supp } = await dbQuery<{ reason: string }>(
    `SELECT reason FROM email_suppressions WHERE email = lower($1) AND lifted_at IS NULL`,
    [msg.to_email]);
  ...
}
```
Up to 50 round-trips per sweep where one `WHERE lower(email) = ANY($1)` (or a `LEFT JOIN`/`NOT EXISTS` in the outbox SELECT itself) would do. Low absolute cost today but it scales linearly with outbox depth and adds sequential latency on top of the F4 throttle.

### F7 — [P3] `handleMatch` loads whole catalog tables per match
**Confidence: high.** `app.ts:1212` (`SELECT ... FROM activities a JOIN partners p` — no WHERE/LIMIT), `app.ts:1330` (all restaurants), `app.ts:1341` (`SELECT restaurant_id, food_type FROM restaurant_has_food_type` — whole table), `app.ts:1059` (`SELECT ... FROM entity_rating_aggregate` — whole table). The full catalog is pulled into memory and filtered/scored in JS every match. Correct and fine at current catalog size; it will not scale and is worth a pre-filter (distance/price/category in SQL) before the catalog grows.

### F8 — [P3] `handleMatch` per-candidate INSERT loop
**Confidence: high.** `app.ts:1454-1460` inserts each ranked candidate with its own `INSERT ... VALUES` inside the persist transaction. A multi-row insert (or `unnest`) would cut the round-trips; minor given counts (~10-20/booking).

---

## Zod / input validation

**Baseline:** coverage is strong — `bookings`, `flows`, `marketing`, `partners`, `taxa`, `vouchers`, `quiz`, `waitlist`, and most of `admin`/`me` use `safeParse` before use (43 `.safeParse`/`z.object` sites across routes). External untrusted payloads are signature-gated then cast: Meta inbound `JSON.parse(...) as WaPayload` (`webhooks.ts:278`, HMAC-verified at `:268`) and the Stripe webhook object accessed via `Record<string, unknown>` + `typeof` guards (`billing.ts:116-165`). Acceptable.

### F9 — [P2] `PATCH /me` writes 5 profile columns with no validation; phone bypasses E.164
**Confidence: high.** `services/api/src/routes/me.ts:216`:
```ts
const { firstName, lastName, phone, dob, city } = req.body as {
  firstName?: string | null; lastName?: string | null; phone?: string | null;
  dob?: string | null; city?: string | null; };
await query(`UPDATE users SET first_name=$2, last_name=$3, phone=$4,
             dob=NULLIF($5,'')::date, city=$6 WHERE firebase_uid=$1`, [...]);
```
No length caps, no format checks. The dedicated `PATCH /me/phone` route (`me.ts:322`) enforces `^\+?[0-9]{8,15}$`, and `PATCH /me/address` (`me.ts:259-262`) manually validates — but this route lets a client write **any** phone string straight to `users.phone`, which later feeds WhatsApp dispatch (`app.ts:585 u.phone`). **Scenarios:** (a) `phone: "not a number"` → stored raw → dispatch sends to garbage; (b) `dob: "31/02/2026"` → `::date` cast throws → `next(err)` → 500 instead of a 422; (c) unbounded `firstName`/`city` strings. Give this route the same zod/manual validation as its siblings.

### F10 — [P3] `/me/restrictions` and `/me/interests` cast array elements blind
**Confidence: high.** `me.ts:786` (`[userId, restrictions as string[]]` after only `Array.isArray`) and `me.ts:823` (`interests as string[]`). Element types/lengths are unchecked before `unnest($2::text[])` / the `interests` array column. `restrictions: [{}, 123]` passes the `Array.isArray` gate; non-string elements coerce or error at the driver, and there's no cap on array size or element length. Low severity (admin-adjacent data), but validate elements with `z.array(z.string().max(n)).max(m)`.

---

## Frontend (lighter touch)

### F11 — [P2] `PartnersTab` image upload silently fails
**Confidence: high.** `apps/web/src/components/ui/PartnersTab.tsx:240-252`:
```ts
async function handleFile(e) {
  const file = e.target.files?.[0]; if (!file) return;
  setUploading(true);
  try {
    const { asset } = await api.postRaw<...>("/admin/media", file, file.type);
    onUploaded(asset);
  } finally { setUploading(false); }   // no catch
}
```
`try/finally` with no `catch`. **Scenario:** `/admin/media` (a GCS-backed upload) returns 500 or rejects an oversized/blocked file → `api.postRaw` throws → the spinner clears (finally) but no error is shown, `onUploaded` never fires, the image silently isn't attached, and the throw surfaces as an unhandled rejection. The admin re-tries, confused. Add a `catch` that surfaces a `SaveFeedback`-style error. (The main list query at `:1656` correctly handles `isError` via `notifyCritical` at `:1664` — this is the one gap.)

### F12 — [P2] `BookingPage` is a ~1000-line monolith
**Confidence: high.** `apps/web/src/pages/BookingPage.tsx` is a single component mixing two `useQuery` fetches (`taxonomy` `:272`, `profile` `:327`), ~15 `useState` form fields (`:287-323`), the submit/checkout mutation + error mapping (`bookingErrorKey` `:55`), and the full render. Hard to test in isolation and to reason about state interactions. Contrast `ProfilePage.tsx`, which is cleanly decomposed (`ProfileHeader`, `TasteSection`, `RestrictionsSection`, `CommunicationPreferencesSection`, `PurchasesSection`, …), each with its own query and `isLoading`/`isError` handling — a good template to refactor `BookingPage` toward.

### F13 — [P3] `BookingPage` taxonomy query has no error state
**Confidence: high.** `BookingPage.tsx:272` `useQuery({ queryKey:["booking-taxonomy"], ..., retry:false })` — the result is consumed as `presets = taxonomy?.themedExperiences ?? []` with no `isError` branch. If `/browse/taxonomy` fails, theme mode silently shows an empty preset list with no retry and no message.

### F14 — [P3] `BookingPage` useEffect dependency gap
**Confidence: high.** `BookingPage.tsx:349-357`: effect body reads `intent`, `themeId`, `taxonomy` but the dep array is `[taxonomy]` only. Benign in practice (`intent` is a stable `useState` initializer value and `themeId` transitions `null→value` once behind the `themeId !== null` guard), but it's a latent stale-closure hazard and an exhaustive-deps violation.

---

## Notes on things that are fine (so they aren't re-flagged)
- Type safety in `app.ts`: 9 `any`/`as`/`as unknown` sites, mostly internal `as BookingStatus` narrowing — not external-response casts. External responses (WA `whatsapp.ts:150`, FCM `push-sender.ts:280`, Resend `mailer.ts:180`, Open-Meteo `weather.ts:63`) are cast but read with optional chaining + defaults — blind but safe.
- Empty `catch {}` sites in `app.ts` (211-1487 region) are all documented non-fatal degradations (rating nudge, weather, `weather_hint` column, Slack notify) — none hide a payment or critical error.
- Billing webhook double-charge is explicitly prevented (`billing.ts:109-113` ignores `payment_intent.succeeded`, keys off the session event; `ON CONFLICT (provider_ref)`).
