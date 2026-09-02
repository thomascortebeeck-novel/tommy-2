# Counters are EXPRESSION-driven text, not baked art (2026-08-25 ~23:45)

Found via the NL localize error `Character index range is outside of
TextDocument bounds` on RA_3 L6, then confirmed in `ae_inv3_WLCONNECT.json`
(`hasSourceExpr: true`). Eight layers:

- Market Analyzer_1: L5 "Counter 2", L11 "Counter"
- Range Analyzer_2: L6 avg-age, L8 "05.47%", L10 unique-links, L12 + L19 CARPARK
- Range Analyzer_3: L6 CARPARK "246,569,122"

## Consequences

1. **Static text overrides on these layers do nothing.** If the new text length
   differs, the style-run apply THROWS (RA_3 L6, all 3 langs) and — worse —
   kills the whole auto group pass for that comp (`auto_AT+DATA_Range
   Analyzer_3_90` failed → RA_3 L5 label and the counter are NOT size-equalised
   in tonight's NL/DE/IT renders). Same length = silent no-op (RA_2 L8
   "05,47%" in NL/DE renders as "05.47%").
2. **The "ask Wolf motion designer" list shrinks.** The counter NUMBERS
   (13,492,362 / 05.47% / 246,569,122 formats) are fixable in-pipeline by
   editing the layer's sourceText EXPRESSION (swap the thousands/decimal
   separators per language). Only the Illustrator artwork stays with Wolf:
   TIER/YEARS/TOTAL/OTHERS labels.

## TODO (fold into the pill-resize + ES/FR/RU wave, 2026-08-26)

- ae_localize.jsx: detect `sourceText.expression != ''` → skip text+runs apply
  (so group passes survive), and support an `_expr` override that rewrites the
  expression's separator chars per language (DE/NL/IT: `.` thousands, `,`
  decimal; verify each layer's actual expression first with a probe jsx).
- Re-localize + re-render RA_2/RA_3 (and MA_1 if its counters need formats)
  for ALL SIX languages in the follow-up wave.
- Reviewer refs: DE f92445b8 (246.569.122), DE 05,47% asks, NL/IT leading-space
  collision comments (the collision itself is already fixed via maxRightPx on
  the LABEL layers; only the number formats remain).
