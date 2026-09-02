---
name: partner-booking-agent
description: Drive a restaurant's booking widget end-to-end for a confirmed booking slot, but only when it takes no money up front. Use when a booking needs a table reserved at a venue whose booking_profile says the funnel is free and the provider is recognised. Never for prepaid funnels, and never without parsing an explicit confirmation.
---

# Partner booking agent

## Overview

For venues on Zenchef, TheFork, Resengo, Formitable or Tablebooker whose funnel
takes **no money**, this drives the widget and books the table. Everything else
goes to the email path instead.

Operator decision 2026-08-06: end-to-end automation, over the alternative of an
admin-assisted deep link. The risk that comes with it is stated plainly below,
along with what stops it.

## ⛔ The failure that matters

**A guest arriving at a restaurant that has no table for them.**

That happens when this skill reports success it did not actually achieve: the
widget changed, a step silently failed, a slot was taken between check and
submit. Everything below exists to make that impossible rather than unlikely.

### The four rules

1. **Never book a funnel that asks for money.** Check `isAutoBookable(profile)`
   first (`@novel/shared/booking-profile`). It is false when
   `prepayment.required`, when the provider is not in the known-good set, or when
   probe confidence is below 0.6. If it returns false, stop and hand back
   `refused` with the reason. The guest pays on location by design; entering card
   details is not a thing this product does.

2. **Never report success without parsing an explicit confirmation.** A booking
   counts as made only when you can read one of:
   - a confirmation page containing a reference/booking number, or
   - explicit confirmation text ("Uw reservatie is bevestigd", "Booking
     confirmed") **naming the date and party size you submitted**.

   A spinner that never resolves, a page you cannot parse, a redirect somewhere
   unexpected → return `uncertain`. **Never `booked`.** `uncertain` escalates to
   a human, which is cheap. A false `booked` is a ruined evening.

3. **One attempt per (booking, venue).** Before submitting, check whether an
   attempt is already recorded for this pair. If yes, stop — do not retry. A
   retry after an ambiguous first attempt is how a venue ends up with two tables
   for the same couple, which is worse than none.

4. **Respect the kill switch.** If `PARTNER_AUTOBOOK_ENABLED` is not `1`, do not
   book. Return `refused` with `kill_switch`. In canary mode
   (`PARTNER_AUTOBOOK_CANARY=1`) walk every step and stop **immediately before**
   the final submit, returning `canary_ok` plus what you would have submitted.

## Inputs

- `bookingId`, `slotId`, the venue's `booking_profile`.
- Date, time and party size from the booking.
- The name to reserve under (usually "novel?" — the venue's relationship is with
  us, and the surprise means guest details are not handed over before the day).

## Procedure

1. **Gate.** `isAutoBookable(profile)` false → `refused`. Kill switch off →
   `refused`. Attempt already recorded → `refused` with `already_attempted`.
2. **Check availability first.** Open the widget, select the date, time and party
   size. Not available → return `unavailable` **without submitting anything**, so
   the caller can move to the next ranked candidate. This is also the operator's
   stated process: check first, then commit.
3. **Fill only what the funnel demands** — `profile.requiredFields` tells you
   what that is. Contact details are ours, not the guest's.
4. **Stop if money appears.** If a payment step materialises that the probe did
   not record, abandon and return `refused` with `prepayment_appeared`, and note
   that the profile is stale so it can be re-probed. Funnels change.
5. **Submit once.**
6. **Parse the confirmation** per rule 2. Capture the reference.
7. **Return** one of: `booked` (with reference), `unavailable`, `uncertain`,
   `refused` (with reason), `canary_ok`.

## Output

```json
{
  "outcome": "booked",
  "reference": "ZC-84213",
  "confirmationText": "Uw reservatie op zaterdag 12 september voor 2 personen is bevestigd",
  "submittedAt": "2026-09-01T18:04:00Z",
  "provider": "zenchef"
}
```

## After the run

- `booked` → record the reference on the slot.
- `unavailable` → the caller advances to the next ranked candidate (the existing
  `/tasks/escalate` sweep already does exactly this for the email path).
- `uncertain` → **alert a human immediately** (Slack) with the trail. Do not
  retry, do not mark anything confirmed. A person checks the venue's side.
- `refused` with `prepayment_appeared` → flag the venue's profile for re-probing;
  it has changed since it was last walked.

## Common traps

- **A slot can vanish between check and submit.** That is what rule 2 catches:
  the confirmation must name your date and party size, not just say "thanks".
- **"Confirmed" on screen is not always confirmed.** Some widgets show optimistic
  text before the server responds. Prefer a reference number where one exists.
- **Cookie walls and language switches** can reset the funnel. Re-verify your
  selections on the final step before submitting.
- **Do not "helpfully" adjust.** If 19:30 is gone and 21:00 is free, that is
  `unavailable`, not a booking at a different time. The time is the guest's.
