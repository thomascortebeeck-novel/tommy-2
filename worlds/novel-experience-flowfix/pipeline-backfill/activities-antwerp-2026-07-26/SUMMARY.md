# Antwerp activities — discovery shortlist (2026-07-26)

20 curated activity candidates from the `partner-discovery` skill (3 themed agents:
creative / active / social). **All 20 are bookable online without upfront payment** —
reserve online and pay on site, request/email booking, or walk-in. Prepaid-ticket /
deposit-only venues were excluded (e.g. Zero Latency VR, karting packs, boat tours,
Epicurios deposit).

Files: `creative.json` / `active.json` / `social.json` are the raw theme outputs (24
candidates). `activities-shortlist.json` is the curated 20 (suggestion-shaped, ready to
POST as `manual` / `approved`). Deduped Chocalicious; trimmed redundant repeats
(2nd bouldering gym, extra ceramics/creative studios).

Booking channels: `web_widget` 10 · `email` 9 · `walk_in` 1 — activities skew to
email/request booking (few have an API/widget), as expected.

## The 20

| # | Theme | Activity | Channel | Why interesting |
|---|---|---|---|---|
| 1 | creative | Chocalicious | email | Belgian chocolate workshop, central atelier |
| 2 | creative | Misena Ceramics | email | Potter's-wheel workshops |
| 3 | creative | The Little Pottery | web_widget | Pottery studio + open workspace |
| 4 | creative | Food For Foodies | email | Cooking atelier, multicultural North district |
| 5 | creative | Perfume Stories (Intensity Perfumes) | web_widget | Make-your-own-perfume atelier, old centre |
| 6 | creative | Rijmenants Bloemschik Workshop | web_widget | Seasonal flower-arranging workshops |
| 7 | active | Boulderzaal The Island | web_widget | One of Belgium's largest bouldering gyms |
| 8 | active | Klimzaal Wallstreet (KAJOE) | email | Rope-climbing hall + club |
| 9 | active | Bowling Planet Ekeren | web_widget | Blacklight glow mini-golf + bowling/padel |
| 10 | active | City Golf Tours Antwerpen | email | Guided city-golf walking game (2–3h) |
| 11 | active | Keys & Clues | web_widget | Axe throwing + escape rooms |
| 12 | active | Antwerp by Bike | email | Guided cycling tours (highlights/port/beer) |
| 13 | active | Dobber SUP & Kajak | web_widget | SUP + kayak on the docks |
| 14 | social | Brasserie Appelmans — Cocktail & Absinthe | email | Cocktail workshop + absinthe tasting |
| 15 | social | Miraeus Cocktails | email | Mixologist-led cocktail workshops |
| 16 | social | Tensu Private Tastings | email | Guided whisky/gin/rum tastings |
| 17 | social | The Playground — Board Game Cafe | walk_in | 600+ board games, central |
| 18 | social | Latin Dance Studio Antwerp | web_widget | Salsa/reggaeton classes |
| 19 | social | August Antwerp — Spa & Sauna | web_widget | Design-hotel wellness (sauna/hammam) |
| 20 | social | BeVirtual Antwerpen — VR Arcade | web_widget | 8-station VR arcade |

## Next step

These are discovery-stage suggestions (name + source + booking check). To bring them
in: POST each to `/admin/suggestions` (manual/approved) → run `partner-extraction` per
activity (fills geo, duration, price, axis scores, phobia attributes, fun facts) →
review + publish in the Discovery tab. `activities-shortlist.json` is ready to POST.
