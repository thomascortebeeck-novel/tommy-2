# Antwerp restaurant backfill — extraction payloads (2026-07-26)

Pre-researched `extracted_payload` + `axis_scores` for the operator's ~41 Antwerp
restaurants, produced by the `partner-extraction` skill (one subagent per venue).
**Not yet in any database.** Once the local stack is up, feed each file into the
pipeline: create the suggestion (`POST /admin/suggestions`, source_type `manual`,
status `approved`), then `PATCH /admin/suggestions/:id` with its `extractedPayload` +
`axisScores` + `status: "needs_review"`, then review + Publish in the Discovery tab.

Each `<slug>.json` has the shape:
```json
{
  "suggestion": { "kind": "restaurant", "name": "...", "city": "Antwerp",
                  "sourceType": "manual", "sourceUrl": "...",
                  "bookableOnline": true, "upfrontPayment": false,
                  "bookingChannel": "web_widget",
                  "bookingChannelDetails": { "provider": "...", "bookingUrl": "..." } },
  "extractedPayload": { ...VenueExtraction... },
  "axisScores": { "active_calm": { "value": 0, "confidence": 0, "rationale": "" }, ... }
}
```

A venue that turns out NOT bookable-online-without-prepayment is still written, with
`suggestion.bookableOnline: false` + a `notes` explanation, so the admin decides.

## Venues (41)

lunsjes, camino, petido, standard-pakt, cafe-service, fierra, bar-lucca, glou-gloue,
bai-wei, fong-mei, lima, hiro, fiskeskur, smudged, tango, schnitzel, osaka, borze-cafe,
caos, hofke, dancing-chocolat, peerdestal, tamo, riku-ramen, mampoko, le-john, cobra,
cantine, staffs-kantine, pizzeria-pugliese, hotel-pillar, den-arme-duvel, bourla,
wolf-rambo-burger, tap-out, jimmys-burger, mission-masala, finch, particolare,
siamsally, villegas
