# Champion delivery timeline — drafted 13 Aug 2026

Basis: measured, not estimated. Sustained render throughput on this machine
is **~25 videos/hour** (median 2.0 min, mean 3.3 min per video, from 368
consecutive renders). The full Champion set is **154 comps × 6 languages =
~924 videos**. A complete regeneration is therefore **~37–45 render-hours**,
i.e. **~2 days of continuous rendering**.

Rendering is the binding constraint and it cannot be parallelised: measured
earlier, two concurrent render processes gain only 16%, and After Effects is
single-occupancy on this machine. Faster than the plan below = a second
render machine, not a software change.

## Why a full regeneration

Wolf's 13 Aug feedback plus our own QC produced four changes that touch
nearly every video, so we regenerate the set rather than patch it:

1. **Outlined ("purple") headings** — rebuilt as real text so they translate,
   keeping the designer's draw-on animation. ~16 comps × 6.
2. **Chapter cards** — one uniform font size per card, replacing per-word
   sizing. All section screens.
3. **RU (and other) overruns** — text may now shrink further so nothing ever
   crosses the frame edge (client explicitly approved reducing size).
4. **Recovered copy** — 56 comps × 267 language versions whose translations
   existed but our importer failed to place.

## ⚠️ The start date is now the client's to set

Toni wrote on 13 Aug: *"we are now adding all 'bold' formatting to the
translation file as well … If we can hold off on rerunning until I can confirm
when they're ready."* Rendering is therefore **held at the client's request**
until that drop arrives. Bold formatting changes the styling of nearly every
text layer, so rendering before it lands would mean rendering everything twice.

Everything that does not depend on those files is being finished meanwhile, so
the drop is followed by an immediate start rather than a fresh round of work.
**The schedule below counts from "decks received" (day 0), not from a fixed
date.** Each day the drop slips, the finish date slips with it.

## Plan

| When | What | Client-visible |
|---|---|---|
| Before day 0 | Fixes built + verified (heading rebuild, chapter font rule, RU fit, QC gate). One full product rendered end-to-end as a dress rehearsal. | — |
| Day 0 | Decks arrive → ingest, verify bold, apply across 6 languages, start the render wave the same day. | — |
| Day 0 – Day 2 | Continuous rendering (~40 h), QC alongside each batch. | First **complete** product decks from day 1 |
| Day 3 | Remaining products finish; statuses set on frame.io. | Majority of products ready |
| Day 4 | Final products delivered; every product deck complete. | **All Champion products available for review** |
| Day 5 – Day 6 | Buffer: reviewer feedback round and corrections. | Corrections re-delivered, flagged for re-review |

**If the decks arrive Fri 14 Aug**, that lands all Champion products on Tue 18
Aug with 19–20 Aug as feedback buffer, comfortably inside the 21 Aug deadline —
the original plan. **Each day later than Fri 14 Aug pushes that day for day**,
and a drop after Mon 17 Aug puts the deadline at risk.

## Commitments this timeline encodes

- **No partial decks.** A product×language is published only when every frame
  of that product is complete and QC-cleared, per Wolf's request. The gate is
  automated, with a report of exactly which frames are outstanding.
- **No English text.** A mechanical census covers every text element in every
  comp and language before rendering, and the delivery gate blocks any video
  whose heading or body did not change against the English master.
- **Statuses on frame.io** so reviewers can tell new/corrected videos from
  already-reviewed ones (feasibility being confirmed against the API).

## Risks, stated plainly

- **Single render machine.** Two days of continuous rendering assumes the
  machine is not needed for anything else. Interruptions push the end date
  day-for-day. A second machine would roughly halve the render window.
- **Heading rebuild.** Proven exact on measurement (identical letter-contour
  and vertex counts; width within 0.4%), but if any heading cannot be matched
  visually we ask the designer for the editable source rather than ship an
  approximation — that would add ~1 day for those comps only.
- **Copy still owed by the client.** COOLANT_5's screen texts are absent from
  every deck, and the Russian COOLANT_8 banner line needs shortening. Those
  videos cannot complete — and therefore their product deck cannot publish —
  until the copy arrives.
