# Partner outreach + booking-funnel probe

**Date:** 2026-08-06
**Status:** operator-approved decisions captured, spec for review
**Scope:** `.claude/skills/`, `services/api`, `packages/shared`, `apps/web` admin Discovery tab.

## Problem

Discovery finds venues, but the pipeline stops at "is it bookable online?". Two gaps
follow from that:

1. **Activities almost all funnel into a prepaid "reserve" button.** Novel's model is
   pay-on-location, so that path is unusable. We need to reach the venue by email
   instead — which means knowing *what the venue's booking process actually asks for*
   (date, time, location, experience type, price, party size) so an email can carry it.
2. **Nothing records how a venue's booking actually works**, so every booking re-derives
   it by hand, and there is no way to route a venue to the right booking method.

## What already exists (do not rebuild)

- `POST /admin/bookings/:id/request-availability` already renders `partner_outreach_email`
  and sends it, admin-triggered, through `assertOutboundAllowed`
  (`services/api/src/routes/admin/bookings.ts:661`). **The booking-request email is done.**
- `venue_suggestions` already has `bookable_online`, `upfront_payment`, `booking_channel`
  (`api|web_widget|email|phone|walk_in`), `booking_channel_details` JSONB.
  `partners.email` exists.
- `partner_outreach` is already an allowlisted trigger for email + WhatsApp,
  `audience: "partner"`, `initiator: "admin"`, `category: "transactional"`.

The real gaps: a **funnel probe** (today the channel is guessed from widget presence, not
from walking the funnel), a **reservation email** field, an **outreach lifecycle**, and
**the partnership pitch email**, which has no trigger at all.

## Hard rails this design must respect

- **Autonomous outbound is forbidden.** `partner_outreach` is `initiator: "admin"`.
  Everything up to the send is automated; a human clicks send. (Operator decision
  2026-08-06: auto-draft + admin bulk-dispatch, no governance change.)
- **Template-only.** `messaging-policy.ts:203` — "customer/partner sends are ALWAYS
  template-only". The pitch is a **parameterised template**, never per-venue AI prose.
  Personalisation is parameters only.
- **The probe never submits a booking.** It walks the funnel read-only. A probe that
  submits would spam real reservations into partner systems.

## Decisions (operator, 2026-08-06)

| Decision | Choice |
|---|---|
| Sending | Auto-draft, admin bulk-dispatch |
| Recruitment timing | Partnership-first: publish only once a venue has agreed |
| Widget restaurants | Browser automation, end to end |
| Sending identity | Same domain as customer mail |

Two of these went against the recommendation. Recorded, with mitigations below rather
than re-litigation:

- **Browser automation** is brittle and generally against these platforms' terms; the
  failure mode is a guest arriving at a restaurant with no table. Mitigated by the
  confirmation-parse rule, idempotency, prepay refusal and a kill switch (§5).
- **Same-domain sending** couples cold-outreach complaints to the deliverability of
  booking confirmations. Mitigated by volume caps, a suppression list and
  bounce/complaint monitoring with a Slack alert (§4).

## Design

### 1. Booking-funnel probe — new skill `partner-booking-probe`

A separate skill rather than more of `partner-extraction`, because it runs on its own
cadence (venues change providers, so re-probe periodically), it is needed for **published
partners** and not only suggestions, and `partner-extraction` is already 192 lines.
Extraction invokes it; it is also runnable standalone.

Procedure, per venue:

1. Load the booking page; fingerprint the provider from script/iframe/domain
   (`zenchef`, `thefork`, `resengo`, `formitable`, `tablebooker`, `opentable`,
   `fareharbor`, `bokun`, `eventbrite`, `own`, `none`).
2. **Walk the funnel without submitting.** Pick a plausible future Fri/Sat, party of 2,
   and read what the form actually demands at each step.
3. Detect payment: card fields, Stripe/Mollie/Adyen elements, "deposit"/"voorschot",
   a price at checkout. Capture refundability and cancellation window.
4. Capture the availability surface: is there a readable slot grid, at what granularity,
   how far ahead is it published.
5. Find a contact address: booking page → contact page → imprint/legal → Instagram bio →
   Maps. Record which source it came from.
6. Record `probedAt`, a confidence score, and the URL trail so an admin can audit.

Output → new `venue_suggestions.booking_profile` JSONB, contract in
`packages/shared/src/booking-profile.ts`:

```ts
{
  provider, channel,                       // channel reuses the existing vocabulary
  bookingUrl,
  prepayment: { required, type: "none"|"deposit"|"full", amount, refundable, cancellationWindow },
  requiredFields: ["date","time","partySize","name","email","phone"],  // what it ASKS
  optionalFields: [...],
  partySize: { min, max },
  leadTime: { minHours, maxDays },
  availabilityCheck: { supported, method: "widget"|"none", url },
  contact: { reservationEmail, generalEmail, phone, source },
  languages: ["nl","en"],
  probedAt, confidence
}
```

`requiredFields` is the load-bearing part: it is exactly what the outreach email must
carry, so the venue never has to come back and ask.

### 2. Partnership-first lifecycle

`venue_suggestions` gains `partnership_status`:
`unknown → pitching → agreed | declined | unreachable`.

```
suggested → approved → extracting → needs_review
                                        ↓
                              PITCH (email #1, admin-sent)
                                        ↓
                     agreed ───────────────────── declined / silent
                        ↓                                ↓
                    published                         archived
                 (bookable, warm)                  (never shown)
```

A venue whose `booking_profile.prepayment.required === false` **and** channel is
`web_widget`/`api` can skip the pitch and publish directly — there is nothing to
negotiate. Everything else (prepay, email-only) must clear the pitch first. This is what
stops per-booking cold-reply latency inside the 5-day lead window.

### 3. The two emails

| # | Trigger | Template | When |
|---|---|---|---|
| 1 | `partner_pitch` **(new)** | `partner_pitch_email` | Discovery, pre-publish. Who we are, the concept, guests pay on location, may we book without prepaying. |
| 2 | `partner_outreach` *(exists)* | `partner_outreach_email` | Booking time, to an agreed partner, carrying every `requiredField`. |

The new allowlist row mirrors the existing `partner_outreach` shape exactly:
`channel: "email"`, `category: "transactional"`, `initiator: "admin"`,
`audience: "partner"`. **Operator to confirm** that a partnership pitch is acceptable
under `transactional` — it is admin-initiated B2B ops mail, the same class as the
existing row, but it is a categorisation judgement, not mine to make.

Both are parameterised templates, NL + EN, in the brand voice (no em-dashes,
"momenten"/"ervaringen").

### 4. Outreach staging + dispatch

New table `outreach_drafts` — staging only. The **send** goes through the existing
outbound path so it stays logged and allowlist-checked in one place.

```
outreach_id, suggestion_id, partner_id?, kind ('pitch'|'booking_request'),
to_email, template_id, params JSONB,
status ('drafted'|'queued'|'sent'|'bounced'|'replied'|'skipped'),
drafted_at, sent_at, sent_by (admin uid), reply_at, reply_summary, skip_reason
```

- No email found → `skipped`, `skip_reason: 'no_email'`, surfaced to the admin as the one
  thing needing a human.
- **Deliverability mitigations (same-domain decision):** a daily send cap, a permanent
  suppression list for bounces and opt-outs, and a Slack alert if bounce or complaint rate
  crosses a threshold. Cheap, and it contains the blast radius.

### 5. Booking automation — new skill `partner-booking-agent`

Operator chose end-to-end automation. Guardrails, because the failure mode is a guest with
no table:

- **Refuses to run** unless `prepayment.required === false` and `provider` is in a
  known-good set.
- **Must parse an explicit confirmation** (confirmation page text or confirmation email).
  Anything else → status `uncertain` → escalate to admin. It never reports success it did
  not verify.
- **Idempotency key** per `(booking_id, venue_id)` so a retry cannot double-book.
- **Kill switch** env flag, plus a canary mode that stops before final submit.
- Slack alert on every failure and every `uncertain`.
- Falls back to the admin-assisted deep link on refusal.

### 6. Availability-before-outreach

Only meaningful where `booking_profile.availabilityCheck.supported` — an email-only venue
has nothing to check, so that step is skipped rather than blocking.

Flow: rank candidates → check availability where possible → draft the booking request for
the best available → queue for the admin's next dispatch.

**Fallback:** the operator's process is 24h then next-best. Implemented as a sweep that,
after `OUTREACH_TIMEOUT_HOURS` (default 24) with no reply, auto-drafts the next candidate
into the queue. Note the arithmetic: with a 5-day lead, three sequential misses consume
72h. **Recommended refinement (not yet approved):** inside a danger window (booking date
< 72h away), draft the top 2-3 in parallel, first confirmation wins, polite release to the
rest.

### 7. Admin UI (Discovery tab)

- Review drawer gains a **Booking profile** panel: provider, prepay, required fields,
  contact email + where it came from, probe date, confidence, "re-probe" button.
- New **Outreach** column + filter on the queue.
- **Outreach queue** view: drafted items, bulk select, one **Send selected** button.
  Items needing a human (no email) pinned to the top.

## Testing

Lean, per the 2026-08-06 cadence rule — rails and contracts only, not exhaustive coverage:

- `booking-profile` schema validation (shared contract).
- Outreach cannot send without an admin identity; a non-template send is rejected;
  no email → draft is `skipped`, never sent.
- Booking agent refuses when `prepayment.required`; refuses to mark booked without a
  parsed confirmation; idempotency key blocks a double submit.
- Partnership gate: a venue that has not `agreed` cannot reach `published`.
- One e2e: draft → bulk send → status flips.

## Risks

| Risk | Mitigation |
|---|---|
| Probe submits a real booking | Read-only walk; no submit path in the skill; canary |
| Browser automation breaks silently | Confirmation parse required; `uncertain` escalates; Slack |
| Double booking on retry | Idempotency key per (booking, venue) |
| Cold outreach harms deliverability | Caps, suppression list, bounce/complaint alerting |
| Pitch tone wrong at scale | Template-only; admin reviews the first batches before bulk send |
| Catalog growth slows (partnership-first) | Widget + no-prepay venues bypass the pitch |
