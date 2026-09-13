# Activities feasibility re-check (2026-07-26)

Re-checked the 20 shortlisted activities against the new criteria: **party of 2 can
book**, **short-notice bookable**, **known availability schedule**. Per-activity data
in `verified/<slug>.json` (groupSize, bookingLeadTime, availability). Result: 10 keep,
5 review, 5 drop.

## ✅ KEEP (10) — couples-bookable, short-notice, availability known

| Activity | Min | Availability | Note |
|---|---|---|---|
| Boulderzaal The Island | 1 | opening_hours | walk-in bouldering, per-person day pass |
| Klimzaal Wallstreet | 1 | opening_hours | drop-in climbing hall, pairs welcome |
| The Playground (board games) | 1 | opening_hours | walk-in café, open 6 days/wk (closed Tue) |
| Bowling Planet Ekeren (glow golf) | 2 | opening_hours | explicit 2-person price, no reservation needed |
| Keys & Clues (axe throwing) | 2 | fixed_timeslots | axe throwing takes 2 (escape rooms min 3 — axe only) |
| Misena Ceramics | 1 | scheduled_sessions | per-person open sessions bookable online |
| Food For Foodies (cooking) | 1 | scheduled_sessions | per-seat booking; min-8 only for private events |
| August Antwerp (spa & sauna) | 2 | opening_hours | private spa for 2; ⚠ confirm no prepay |
| Antwerp by Bike | 2 | scheduled_sessions | public per-person scheduled tour; ⚠ FareHarbor may prepay |
| Dobber SUP & Kajak | 2 | opening_hours (seasonal) | duo kayak/SUP; ⚠ online booking may prepay |

⚠ Three keeps use booking platforms that **may take payment up front** (August spa,
Antwerp by Bike / FareHarbor, Dobber SUP). Confirm the no-upfront-payment rule per
venue during extraction before publishing.

## 🟡 REVIEW (5) — conditionally usable, your call

| Activity | Issue |
|---|---|
| Latin Dance Studio | Partnerwork salsa is term/series enrolment; couples OK only for drop-in intro/solo/open-level workshops (fixed weekly slots Mon–Wed eves). |
| The Little Pottery | Couples can book online, but **earliest slot ~4 weeks out** — lead-time fail. |
| Miraeus Cocktails | Quote-only / on-request booking; **no published minimum**, party-of-2 not confirmed. |
| Tensu Private Tastings | Private tasting **min 6–8**; couples only via public scheduled sessions — and the venue is **Limburg, not Antwerp**. |
| Rijmenants (flower arranging) | **Not Antwerp city**; seasonal, no sessions currently scheduled. |

## ❌ DROP (5) — fail the couples/short-notice test

| Activity | Reason |
|---|---|
| Chocalicious | Min 8; pairs only via one fixed email-booked Sunday/month, next ~7 weeks out. |
| Brasserie Appelmans (cocktail/absinthe) | Min 10 for both workshops, no pair sessions. |
| City Golf Tours | Group teambuilding product, min 10, quote-ahead. |
| Perfume Stories | Min group 4; a pair cannot book. |
| BeVirtual (VR) | Domain dead / repurposed — venue appears closed. |

## Net

**10 clean keeps.** To rebuild a solid 20, ~10 replacements needed — a fresh
`partner-discovery` run now enforces these criteria (couples-bookable + short-notice +
availability) up front, so replacements should pass by construction. The 5 "review"
items can be promoted if you accept their caveats.
