# NL ENABLE — items the auto-matcher deliberately does NOT handle

`build_wording_edits.py NL` parses 44 of 50 comments
(19 replace / 17 linebreak / 8 redistribute). The 6 below need hand work.
Same split as FR, where 2 of 38 needed hand work.

## Layout lane (goes through the layout spec, NOT the wording path)
1. **Co-Visits_3** — "Vertically align the copy with the middle of the icon on
   the left" → `recenterY` / icon-pair centring, measured at the comment frame.
2. **Co-Visits_4** — "Align the copy vertically to the middle of the icon on the
   left" → same rule as above.
3. **Technical Services_3** — "Reduce the font size so NEDERLANDS doesn't overlap
   on the icon on the right. Align them to the middle of the icon next to them."
   → **the recurring 2x2 language-checkmark grid.** Needed BOTH fixes in ES and
   FR and will here too: `clearRight` group font-shrink for the horizontal
   collision AND vertical centring against the average of top/bottom icon
   centres. NB from FR: the layer is **LEFT-anchored**, so a shrink only pulls
   the RIGHT edge in — a left-side collision additionally needs an explicit
   rightward `moveXY dx`.

## Manual wording (compound or break-position instructions)
4. **Technical Services_1** — "The two line breaks of the text starting with
   'Ontvang gevalideerde,' should be after 'gevalideerde,' and after
   'aanbevelingen'." Explicit break POSITIONS, not a phrase swap. Note this comp
   also carries 3 parsed redistribute comments — apply them together, then set
   the two breaks by hand.
5. **PTA_1** — "Replace werking with werkzaamheden AND redistribute the first
   paragraphs so it reads as follows: ..." Compound replace+redistribute; the
   matcher bails on any replacement still containing "redistribut" by design.
   FR's PTA_1 was the identical case — apply from the comment's own literal text.
6. **PTA_3** — "The textbox needs to be enlarged in order to fit an extra line.
   'assortimentsontwikkelingen' can be split when adding a dash in the middle."
   Box resize + a manual hyphenation point. Layout + hand edit.

## Watch item found while parsing
`Technical Services_2`'s redistribute target reads **"Neem contact op met Wolf-
specialisten ..."** — a hyphen followed by a SPACE. That is almost certainly the
reviewer's own line break ("Wolf-" / "specialisten"), not literal copy. Do not
paste the stray space; treat it as a requested break point after "Wolf-".
