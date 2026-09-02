---
name: partner-booking-probe
description: Use when you need to learn how a venue's reservation actually works — walk its booking funnel read-only, record which fields it demands, whether it takes money up front, whether availability is readable, and where to email them. Produces a BookingProfile for venue_suggestions.booking_profile. Use for a new suggestion, before drafting outreach, or to re-probe a venue whose profile has gone stale.
---

# Partner booking probe

## Overview

Discovery answers "is this venue bookable online?". This answers **"what does its
booking process actually ask for, and can we use it at all?"**

Novel's model is **pay on location**. A venue whose only path is a prepaid "reserve"
button is unusable as-is — we have to reach a human by email instead. To write that
email we need the same facts the venue's own form would have collected: date, time,
party size, what kind of experience, price. This skill walks the funnel and writes
those facts down.

Output → `venue_suggestions.booking_profile`, contract in
`packages/shared/src/booking-profile.ts`.

## ⛔ The one absolute rule

**NEVER SUBMIT A BOOKING.** You step *through* the funnel to read what it demands,
and you stop before the final confirm. A probe that submits creates real
reservations in a partner's system for evenings nobody is attending — that is a
live business relationship burned, at scale, silently.

Concretely: never click the final "Confirm"/"Book"/"Reserveer" on the last step,
never enter card details, never send a contact form. If a funnel gives no way to
see the required fields without submitting, record `confidence: 0.3` and
`notes: "fields not observable without submitting"` and move on.

## When to use

- A suggestion has reached `approved` and needs its profile before extraction.
- Before drafting partner outreach — the draft is built from `requiredFields`.
- A published partner's profile is older than ~90 days (providers change).
- An admin clicks **Re-probe** in the Discovery review drawer.

## Inputs

- `suggestionId` (or `partnerId`) and the venue's website URL.
- Optional: a known booking URL, to skip discovery of it.

## Procedure

### 1. Find the booking surface

From the venue's site, follow "Reserveer" / "Reserveren" / "Book" / "Boek een
tafel" / "Tickets". Note the URL you land on.

### 2. Fingerprint the provider

Identify from the script/iframe/domain, not from the button label:

| Provider | Fingerprint |
|---|---|
| `zenchef` | `zenchef.com`, `bookings.zenchef.com`, `sdk.zenchef` |
| `thefork` | `thefork.com`, `lafourchette.com`, `widget.thefork` |
| `resengo` | `resengo.com` (very common in Belgium) |
| `formitable` | `formitable.com` |
| `tablebooker` | `tablebooker.com` |
| `opentable` | `opentable.` |
| `guestplan` | `guestplan.` |
| `fareharbor` | `fareharbor.com` (activities) |
| `bokun` | `bokun.io` (activities) |
| `eventbrite` | `eventbrite.` (activities) |
| `own` | a self-built form on their own domain |
| `none` | no online booking at all |

Unsure → `unknown` and lower `confidence`.

### 3. Walk the funnel, read-only

Pick a plausible **future Friday or Saturday evening**, party of **2**. Step
forward and record at each step:

- Which inputs are **required** (asterisk, `required`, disabled Next until filled)
  vs optional → `requiredFields` / `optionalFields`.
- Party-size bounds the picker allows → `partySize.min` / `max`.
- How far ahead slots are published, and the slot granularity →
  `availabilityCheck`, `leadTime.maxDays`.
- The earliest bookable slot from now → `leadTime.minHours`.

**Stop before the final confirm.**

### 4. Detect payment — this is the decisive field

Look for: card inputs, Stripe/Mollie/Adyen elements, the words
"deposit"/"voorschot"/"waarborg"/"prepayment"/"vooruitbetaling", a total shown at
checkout, or a no-show fee.

- No money at any step → `prepayment: { required: false, type: "none" }`.
- A deposit or full payment → `required: true`, the `type`, the `amount` in EUR,
  and whether it is refundable plus the `cancellationWindow` as published.

A no-show *guarantee* that only charges if you fail to appear is **not**
prepayment. Record it in `notes` and keep `required: false`.

### 5. Find an address to write to

In order, stopping at the first that is clearly for reservations:
booking page → contact page → imprint/legal → Instagram bio → Google Maps.
Record which one it was in `contact.source` — an admin auditing a bad send needs it.
Prefer a reservations-specific address over a generic `info@`.

### 6. Score your confidence

- `0.9+` — provider identified, funnel fully walked, payment behaviour seen.
- `0.6-0.9` — funnel walked, one or two fields inferred.
- `< 0.6` — anything you could not observe directly. **Below 0.6 the admin must
  review before the venue can be published**, so do not inflate it. Guessing high
  here is how a guest ends up somewhere that wants money at the door.

### 7. Write it back

`PATCH /admin/suggestions/:id` with `{ bookingProfile, reservationEmail }`.

Also set `partnershipStatus`:

- `agreed` — **only** when `isSelfServiceBookable()` is true (widget/api AND no
  prepayment) and confidence ≥ 0.6. There is nothing to negotiate with a venue we
  can just book.
- `unknown` — everything else. It needs the partnership pitch first.
- `unreachable` — no bookable path and no email found anywhere.

Never set `agreed` for a prepaid or email-only venue. That gate is what stops the
pipeline publishing a venue that would ask a guest to pay up front.

## Output shape

```json
{
  "provider": "resengo",
  "channel": "web_widget",
  "bookingUrl": "https://…",
  "prepayment": { "required": false, "type": "none", "cancellationWindow": "free until 24h before" },
  "requiredFields": ["date", "time", "partySize", "name", "email", "phone"],
  "optionalFields": ["notes"],
  "partySize": { "min": 1, "max": 8 },
  "leadTime": { "minHours": 2, "maxDays": 60 },
  "availabilityCheck": { "supported": true, "method": "widget", "url": "https://…" },
  "contact": { "reservationEmail": "reservaties@…", "phone": "+32…", "source": "contact_page" },
  "languages": ["nl", "en"],
  "probedAt": "2026-08-07T09:00:00Z",
  "confidence": 0.9,
  "trail": ["https://…", "https://…"]
}
```

## Token efficiency

One venue per subagent, `model: "haiku"` unless the funnel is genuinely confusing.
Return only the `BookingProfile` — never the page HTML. Main context should see a
one-line result per venue, not the browsing.

## Common traps

- **The button lies.** "Reserveer" often leads to a prepaid ticket shop, and
  "Tickets" sometimes leads to a free reservation. Judge by what step 3 shows.
- **Cookie/consent walls** hide the widget. Accept, then probe.
- **Language matters.** The NL funnel sometimes asks for fields the EN one omits.
  Probe NL for Antwerp venues; note the difference if you see one.
- **Group workshops** often advertise a minimum of 6-8 while quietly accepting 2
  by email. Capture the advertised range and note the exception.
- **A prepaid activity is flagged, not rejected** (operator rule). Set
  `prepayment.required: true` and let the admin decide per venue.
