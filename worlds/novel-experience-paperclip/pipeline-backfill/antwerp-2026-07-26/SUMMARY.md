# Antwerp backfill — extraction summary (2026-07-26)

41 restaurants pre-researched by the `partner-extraction` skill (one subagent each).
All 41 payload files validated: valid JSON, every venue has a restaurant payload and
5 axis scores with value∈[-1,1] + confidence + rationale. **0 validation problems.**

- **Bookable online, no upfront payment: 26** → ready to queue → review → publish.
- **Not online-bookable: 15** (phone/walk-in/email only) → the admin decides whether to
  include them with their `booking_channel` (contact by phone/email per your rules) or skip.
- Channels detected: `web_widget` 25 · `phone` 10 · `walk_in` 5 · `email` 1.

## Review flags (the skill surfaced these; confirm before publishing)

- **Name/spelling corrections:** Fierra→**Fiera**, Bar Lucca→**Bar Luca**, Glou Gloue→
  **Glou Glou**, Jimmy's Burger→**Jimmyz**, Dancing Chocolat→**Dansing Chocola**,
  Den Arme Duvel legal name differs, Standard→**Standard Pizza** (PAKT).
- **Cuisine/premise mismatches vs the operator's mental label:** Camino (Asian, not
  Spanish tapas), Tango (not Argentinian steak), Schnitzel (Belgian bistronomy, name≠cuisine).
- **New cuisine tokens introduced** (food_types is free-text, but normalize on review):
  `korean, mexican, thai, indian, peruvian, nikkei, middle_eastern, mediterranean,
  burger(s), american, sushi, chinese`. Note `tap-out` used `burgers` (plural) vs
  `burger` elsewhere — pick one.
- **Unconfirmed fields** (each venue's `notes` lists them): several hours, some
  coordinates, a few booking providers, price tiers. Fill/verify at review.

## Venues

| Venue | Bookable | Channel | Food types | Note (truncated) |
|---|---|---|---|---|
| Bai-Wei | false | phone | chinese, asian | not bookable online — no widget |
| Bar Lucca | false | phone | belgian, asian, tapas, middle_eastern, vegetarian | actually 'Bar Luca', Borgerhout |
| Borze Cafe | false | phone | belgian | phone/email only |
| Bourla | true | web_widget | belgian, french, seafood | EasyBooker widget |
| Cafe Service | true | web_widget | french, seafood | RestoTiger widget; no vegan |
| Camino | true | web_widget | asian, vietnamese, korean, vegan | Asian not Spanish tapas; Zenchef |
| Cantine | true | web_widget | tapas, mediterranean | cantine-antwerp.be; TableBooker |
| Caos | true | web_widget | mexican | Zenchef; dinner only |
| Cobra | true | web_widget | french, belgian, seafood, vegetarian | SevenRooms widget |
| Dancing Chocolat | false | phone | belgian, vegetarian | real name 'Dansing Chocola' |
| Den Arme Duvel | false | phone | belgian, french | widget JS-loaded, unconfirmed |
| Fierra | true | web_widget | seafood, fine_dining | actually 'Fiera'; SevenRooms |
| Finch | true | web_widget | asian, middle_eastern, vegetarian | Zenchef; middle_eastern new token |
| Fiskeskur | false | walk_in | seafood | walk-in only |
| Fong Mei | false | phone | chinese, asian | phone-only |
| Glou Gloue | true | web_widget | french, belgian, tapas, seafood | actually 'Glou Glou', Borgerhout |
| Hiro | true | web_widget | japanese, sushi, vegetarian | omakase deposit unconfirmed |
| Hofke | true | web_widget | belgian, french, vegetarian | Tablebooker→Zenchef |
| Hotel Pillar | true | web_widget | belgian, seafood | Zenchef rid380707; tier estimated |
| Jimmy's Burger | false | walk_in | burger, american | real name 'Jimmyz Burgerz' |
| Le John | true | web_widget | french, belgian, italian, mediterranean | TableFever widget |
| Lima | true | web_widget | japanese, peruvian, nikkei, seafood | 'LIMA Nikkei Izakaya'; address check |
| Lunsjes | true | web_widget | asian, chinese, vegetarian | menu rotates 10-weekly |
| Mampoko | false | phone | belgian, vegetarian | Belgian brasserie, Congolese decor |
| Mission Masala | true | web_widget | indian, asian, vegetarian, vegan | Zenchef rid372298 |
| Osaka | false | walk_in | asian, seafood | no reservations, walk-in |
| Particolare | false | phone | italian | phone-only; not wheelchair |
| Peerdestal | true | web_widget | french, belgian, seafood, fine_dining | TableFever widget |
| Péti'do | true | web_widget | italian, pizza, vegetarian | Vlaamsekaai 72; Odoo widget |
| Pizzeria Pugliese | false | phone | italian, pizza | phone/WhatsApp only |
| Riku Ramen | true | web_widget | japanese, ramen, asian, vegetarian, vegan | Wix reserve widget |
| Schnitzel | true | web_widget | belgian | Belgian bistronomy (name≠cuisine) |
| Siam Sally | true | web_widget | thai, asian | Tablebooker→Zenchef |
| Smudged | true | email | seafood, french, belgian, vegetarian | email/phone; no vegan |
| Staff's Kantine | false | phone | belgian, seafood | phone/email only |
| Standard (PAKT) | true | web_widget | italian, pizza, vegetarian | 'Standard Pizza', PAKT; Resengo |
| Tamo | true | web_widget | thai, asian | Moshi widget |
| Tango | true | web_widget | (needs cuisine) | not Argentinian steak; seasonal |
| Tap Out | false | walk_in | burgers, american | no reservations |
| Villegas | true | web_widget | belgian | pop-up booking, provider unconfirmed |
| Wolf Market: Rambo Burger | false | walk_in | burger, american | food-market stall, walk-in |

## Next step (needs the local stack up)

For each `<slug>.json`: `POST /admin/suggestions` (source_type `manual`, status
`approved`) → `PATCH /admin/suggestions/:id` with its `extractedPayload` + `axisScores`
+ `status:"needs_review"` → review + Publish in the Discovery tab. A small loader
script can automate the POST+PATCH once the API is running.
