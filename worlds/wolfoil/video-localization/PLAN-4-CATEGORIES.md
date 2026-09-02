# Four categories instead of two

Wolf will also deliver **Wolf products** and **Champion services**, so the
delivery tree goes from two categories per language to four.

> **STATUS 14 Aug — implemented, and it needed no migration.** Items 1, 2 and 5
> below are done and tested. Item 3 turned out to be empty: **zero Champion
> service totems have been delivered**, locally or on frame.io, so the routing
> was fixed before a single file shipped to the wrong folder. No moves, no
> frame.io deletions, nothing to verify-then-delete. Item 4 (completeness) needs
> no code change — `product_completeness.py` already scans the `EN-masters`
> parent, so a new category folder is picked up on arrival.

## The finding that matters

**The fourth quadrant is not new. It is already here and currently misfiled.**

`CLAUDE.md` records it, flagged as unresolved:

> The split is by CONTENT type, not brand: the Wolf 360 Tree project also
> contains the ten Champion `CH_AMF_Service totem_RAS_*` frames, so a `CH_`
> prefix does not mean "Champion product". **Unconfirmed with the client**:
> Champion service totems currently file under `WOLF service`.

So ten Champion service videos are sitting in a Wolf folder today because the
tree has no box for them. Moving to four categories does not just accommodate
new work — it closes an open question we already knew we had, and it removes
the reason those ten were filed wrongly in the first place.

## The model

Two independent axes, which the current tree collapses into one:

|            | **Products**  | **Services**   |
|------------|---------------|----------------|
| **Champion** | `CH product` *(exists)* | `CH service` *(exists, misfiled)* |
| **Wolf**     | `WOLF product` *(new)*  | `WOLF service` *(exists)* |

The trap to design against is that **brand and type must be read from
different evidence**:

- **Type** (product vs service) comes from the project — `PRODUCT_PROJECTS`
  in `make_delivery.py` today.
- **Brand** (Champion vs Wolf) must come from the *comp's own* brand token,
  **not** from the project and **not** from the folder it arrived in.

Today brand is merely implied by type, which is exactly why the Champion
totems inside the Wolf project inherited "WOLF". Deriving the two axes
separately is the whole fix.

## Why this is cheaper than it looks

There is a **single decision point**. `target_folder()` at
[make_delivery.py:101](scripts/make_delivery.py:101) returns the relative path
under `delivery/<LANG>/`, and `frameio_upload.py` *mirrors the local tree*. So
frame.io needs no separate folder logic — get the local path right and the
remote structure follows.

**Keep the two existing folder names exactly as they are.** `CH product` and
`WOLF service` stay spelled the same, so every already-delivered file stays
where it is. The only migration is the ten Champion totems.

## Work items

1. **Model the category explicitly.** Replace the two hardcoded strings with a
   derived `(brand, type)` pair and one function that renders it to a folder
   name. Brand from the comp's brand token, type from project membership.

2. **Update the places that hardcode the two names** — these are the ones that
   will silently misbehave, not error:
   - `make_delivery.py:106,108` — `target_folder()` itself
   - `make_delivery.py:212` — `keep = {"CH product", "WOLF service", ...}`
   - `frameio_prune_old.py:24` — `KEEP = {"CH product", "WOLF service"}`
   - `make_tracker.py:239` — hardcodes `delivery/<LANG>/CH product/...`

   The two `keep`/`KEEP` sets are the dangerous pair: they decide what counts
   as a *current* folder, so a category missing from them reads as legacy
   clutter and becomes a deletion candidate.

3. ~~**Re-file the ten Champion totems.**~~ **Not needed** — none of them have
   been delivered. `find delivery -ipath "*Service totem*" -name "*.mp4"`
   returns nothing and the six language folders hold only `CH product`,
   `WOLF service` and `_projects`. The misrouting existed in the code, never in
   the tree. Had they shipped, the `_old_flat` rule would apply: **verify then
   delete, never the other way round**, because frame.io deletion cannot be
   undone from here.

   One consequence worth keeping: **the pillar level is not invented for
   Champion.** `service_parts()` falls back to `CONNECT` when a comp names no
   pillar, justified by "both 360 Tree projects we hold are the Connect
   pillar" — evidence about *Wolf's* services. A Champion service that names a
   pillar keeps it (`CH service/CONNECT/TecDoc`); one that does not gets none
   (`CH service/Service totem RAS`) rather than being filed under a Wolf pillar
   it has nothing to do with. Revisit when Wolf deliver the Champion service
   set and the real structure is visible.

4. **Re-check product completeness (R9.4).** "Publish only complete decks" is
   computed per product × language against the EN master set. A fourth
   category changes which masters belong to which deck, so
   `product_completeness.py` must be re-derived per category or it will either
   hold complete decks or release incomplete ones.

5. **Extend the EN-master intake.** `packages/EN-masters/` holds exactly one
   category today (`CH_product_display`, 147 masters). Wolf products and
   Champion services need their own sibling folders, and
   `make_reconciliation.py` currently hardcodes `MASTERS` to the Champion path.

## What does not need to change

- **The frame.io share link.** It is a share over the six *language folders*,
  so new subfolders appear at the same URL. No new link, no re-share.
- **The pipeline itself.** Apply, render, QC and gates are all per-comp and
  category-agnostic. This is a delivery-layer and intake change only.

## Two things to confirm with Wolf before building

1. **The folder names.** `CH product` / `WOLF service` are the client's own
   wording from 10 Aug. `CH service` / `WOLF product` are the consistent
   extension, but the brand is theirs to name — and renaming later is a
   migration on live review folders, so it is worth one question now.
2. **Where the Champion service totems belong.** Already flagged unconfirmed.
   The four-category tree gives the obvious answer (`CH service`), but since
   ten already-delivered videos move, confirm rather than assume.

## Scale

Four categories × six languages = 24 folders, up from 12. Nothing in the
counting model changes: deliverable truth is still the EN master file names,
reconciled per category before rendering.
