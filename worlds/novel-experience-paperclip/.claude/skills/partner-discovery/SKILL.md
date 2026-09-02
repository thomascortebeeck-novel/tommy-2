---
name: partner-discovery
description: Use when finding new candidate venues (restaurants and activities) for the Novel catalog in a city — sourcing from food blogs, press listicles, Google Maps "recently opened", and curator/Instagram accounts, filtering to venues bookable online with no upfront payment, deduping against the live catalog, and writing them to the venue_suggestions review queue.
---

# Partner Discovery

## Overview

Find ~N new venues per run (default 10 restaurants + 10 activities) in a city and drop
them into the admin review queue as `suggested`. You surface candidates; the admin
approves. Never extract full details here — that's the `partner-extraction` skill,
gated on approval.

**Core principle:** discover your own sources each run (don't rely on a stale list),
and only queue venues that are **bookable online with no upfront payment**.

## When to use

- Weekly/on-demand catalog growth for a city (default Antwerp).
- NOT for filling one known venue's fields (use `partner-extraction`).
- NOT for the operator's manual list — those enter via the admin "Add by name/URL"
  affordance directly as `approved`.

## Inputs

- `{ city = "Antwerp", restaurantCount = 10, activityCount = 10 }`.
- Runtime config (env): `NOVEL_API_BASE` (default `http://localhost:8080`),
  `NOVEL_ADMIN_TOKEN` (dev: `Bearer e2e-uid:<ADMIN_UID>` when E2E test mode is on).

## Procedure

1. **Load exclusions**: `GET /admin/partners` (live venues) and
   `GET /admin/suggestions` (already queued). Build a dedupe set of normalized names.
2. **Find sources dynamically**: web-search for the best current sources this run —
   e.g. "best new restaurants <city> 2026", local food blogs, Gault&Millau/press,
   Google Maps "recently opened", curator/Instagram accounts. Do NOT hardcode a source
   list; rediscover it each run (sources go stale).
3. **Gather candidates** from those sources — name, why-it's-new, source URL,
   restaurant vs activity.
4. **Per-candidate verification** (delegate to a subagent — see Token efficiency):
   - New? (not in the dedupe set via `suggestionDedupeKey`-style normalization:
     lowercase, strip diacritics, collapse spaces, `+ city`).
   - **Bookable online?** Detect the reservation setup and guess `bookingChannel` +
     provider (TheFork/Zenchef/Resengo/OpenTable widget → `web_widget`/`api`;
     reservation email → `email`; else `phone`). **Prepayment:** prefer no-upfront;
     but if the only booking path prepays (e.g. FareHarbor, webshop), do NOT auto-drop
     for activities — set `upfrontPayment: true` and flag it so the admin decides per
     venue at review (note free-cancellation terms if any). Still drop pure prepaid
     ticketing with no reservation relationship.
   - **Group size — capture min AND max; do NOT reject on it.** Bookings run up to ~10
     people and the booking process only suggests an activity when the booking's party
     size fits the activity's `[min, max]`. So a min of 6/8/10 is NOT a disqualifier —
     it just limits the activity to larger bookings; capture the range accurately. Also
     **check for exceptions**: an advertised group-workshop minimum often coexists with a
     walk-in / individual / open-session path (e.g. a shop you can also just walk into
     alone or as a pair). Record the smallest real option.
   - **Short-notice bookable?** If it needs days/weeks of advance notice (e.g. "book 4
     weeks ahead"), it's operationally impractical — exclude or flag.
   - **Availability known?** Capture how/when it runs (opening hours, fixed weekly
     slots, or a calendar of scheduled sessions + its URL). Availability is essential;
     if a candidate's schedule can't be determined at all, deprioritize it.
5. **Queue** the survivors: `POST /admin/suggestions` (batch array allowed),
   `status: "suggested"`.

## Output — `POST /admin/suggestions` (array)

```json
[
  { "kind": "restaurant", "name": "Bar Lucca", "city": "Antwerp",
    "sourceType": "blog", "sourceUrl": "https://.../best-new-antwerp",
    "bookableOnline": true, "upfrontPayment": false,
    "bookingChannel": "web_widget",
    "bookingChannelDetails": { "provider": "zenchef", "bookingUrl": "https://..." },
    "discoveryNotes": "Opened 2026; featured as a new natural-wine spot." }
]
```

`sourceType` ∈ `instagram | blog | press | maps | curator | manual`. `kind` ∈
`restaurant | activity`. Server dedupes on a computed `dedupe_key` (`ON CONFLICT DO
NOTHING`) and returns `{ created, deduped, suggestions }` — a re-run is safe.

## Token efficiency

Per repo CLAUDE.md: the orchestrator gathers candidate names cheaply, then runs ONE
subagent per candidate (pin `haiku`) for the new?/bookable-online? verification, and
keeps only the structured verdict. Batch the survivors into a single
`POST /admin/suggestions` (array) — one write, not N. Never load full venue details
here.

**If you ARE the single agent running this skill (not an orchestrator), do the
research and verification YOURSELF and write the output file directly — do NOT pretend
to spawn or wait on sub-agents.** The subagent guidance above is only for a caller that
actually has the Agent tool and many candidates to fan out.

## Common mistakes

- Hardcoding sources → misses this month's openings. Search for sources every run.
- Queuing prepay/ticket-only venues → violates the no-upfront-payment rule. Set
  `bookableOnline: false` / `upfrontPayment: true` and drop, or omit.
- Extracting full fields here → that's `partner-extraction`, post-approval. Keep
  discovery light (name + source + booking check).
- Duplicates → always dedupe against BOTH live partners and existing suggestions
  before POSTing (the server also guards, but don't rely on it alone for counts).
- Instagram scraping behind login → use only public posts; lean on blogs/press/Maps.

## Red flags — STOP

- Writing `status` other than `suggested` → discovery only queues `suggested`.
- No booking-channel / no bookable-online verdict on a candidate → incomplete; verify
  before queuing.
- Emitting more than the requested counts without saying so → cap and report.
