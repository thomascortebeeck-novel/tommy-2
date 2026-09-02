# NL CONNECT — copy/redistribution edit plan

7 layer edits derived from the reviewers' own text, 30 already match, 4 could not be pinned to a layer, 5 are baked art, 84 carry no quotable copy.

> The reviewers typed the copy WITH the line breaks they want, so these are deterministic edits, not layout judgement. `sim` is how much of the wording the target layer already shares - a re-break scores high, a genuine rewrite lower.

### API Feed_4 @f76  `L11`  **words_changed**  sim 1.0
- instr: Replace the fist paragraph Plug in op je webshop,
- NB drawing points at L8, text match says L11
- from: `'Integreer de API in je webshop, \rje Point-Of-Sale-tablet of beide.'`
- to:   `'Integreer de API in je webshop,\rje Point-Of-Sale-tablet of beide'`
  - WORDS replace: 'beide.' -> 'beide'

### Market Analyzer_5 @f281  `Market analyzer_Benefits_EN|L18`  **words_changed**  sim 1.0
- instr: Replace the 4th bullet by
- from: `"Verklein de risico's van investeringen\rin krimpende of verzadigde\rproductcategorieën"`
- to:   `'Verklein de risico’s van investeringen\rin krimpende of verzadigde\rproductcategorieën'`
  - WORDS replace: "risico's" -> 'risico’s'

### Range Analyzer_1 @f33  `L6`  **words_changed**  sim 0.879
- instr: Redistribute the copy
- from: `'Ontdek waar je \raanbod aansluit \rop het wagenpark'`
- to:   `'ONTDEK WAAR JE\rAANBOD AANSLUIT\rOP HET WAGENPARK\rEN WAAR NIET'`
  - WORDS replace: 'Ontdek waar je aanbod aansluit op het wagenpark' -> 'ONTDEK WAAR JE AANBOD AANSLUIT OP HET WAGENPARK EN WAAR NIET'

### Range Analyzer_2 @f353  `L11`  **words_changed**  sim 1.0
- instr: Replace Totaal park with Totaal wagenpark and redistribute the copy
- NB drawing points at L18, text match says L11
- from: `'Totaal wagenpark:'`
- to:   `'Totaal\rwagenpark'`
  - WORDS replace: 'wagenpark:' -> 'wagenpark'

### Range Analyzer_4 @f45  `L5`  **words_changed**  sim 0.683
- instr: Both lines should be in all caps
- from: `'hOGERE DEKKING '`
- to:   `'MINDER SKU’S,\rHOGERE DEKKING'`
  - WORDS replace: 'hOGERE' -> 'MINDER SKU’S, HOGERE'

### Range Analyzer_4 @f132  `L8`  **words_changed**  sim 1.0
- instr: Replace the 1st paragraph by 4 lines of copy
- from: `"Identificeer producten die \rkapitaal vasthouden en \rvan welke populaire SKU's \rje meer voorraad nodig hebt."`
- to:   `'Identificeer producten die\rkapitaal vasthouden en\rvan welke populaire SKU’s\rje meer voorraad  nodig hebt.'`
  - WORDS replace: "SKU's" -> 'SKU’s'

### Reco Tool_2 @f52  `L38`  **words_changed**  sim 0.758
- instr: Replace the fist paragraph HET JUISTE PRODUCT VOOR
- NB drawing points at L4, text match says L38
- from: `'het juiste product\rvoor elk voertuig'`
- to:   `'BINNEN ENKELE SECONDEN\rHET JUISTE PRODUCT\rVOOR ELK VOERTUIG'`
  - WORDS replace: 'het juiste product voor elk voertuig' -> 'BINNEN ENKELE SECONDEN HET JUISTE PRODUCT VOOR ELK VOERTUIG'

## Not pinned to a layer — need the frame

- Market Analyzer_4 @f38 best sim 0.58 (L13) <- VERGELEKEN MET
- Range Analyzer_2 @f588 best sim 0.52 (L16) <- Brengt oudere voertuigenen hiaten in kaart and redistribute to the fo
- Reco Tool_1 @f32 best sim 0.54 (L6) <- VOOR ELK VOERTUIGHET JUISTE PRODUCT,ELKE KEEROPNIEUW.Remove any li
- Reco Tool_2 @f356 best sim 0.49 (L13) <- VOOR ALLE VOERTUIGSEGMENTEN and redistribute the copy

## Case-only differences — reported, NOT applied

> These layers carry AE All-Caps styling, so stored case is invisible; and a reviewer's capitalisation inside a sentence is prose, not direction. Applying them would lower-case chips that render in caps.

- API Feed_3 @f325 `L10`: 'Artikelnummers' -> 'artikelnummers'

## Top-left header — totem menu decides, NOT applied here

> The totem menu is the naming authority on this project and these headers currently pass 40/40 against it. Changing one because a comment asks is Thomas's decision, not an inference.

- API Feed_1 @f51: Replace the API-FEED-Integratie in the top left by API-integratie accross all API Feed videos. Distribute copy
- Market Analyzer_1 @f37: Replace MARKET ANALYZER in the top left corner by the Dutch translation Marktanalyse for all Market Analyzer v
- Range Analyzer_1 @f33: Change Range Analyzer in the top left corner underneath connect to Assortimentsanalyse in all Date Analyzer vi

## Baked art — Wolf's side, not fixable here

- Range Analyzer_2 @f636: Replace TIER by CATEGORIE
- Range Analyzer_2 @f656: Replace YEARS by JAAR
- Range Analyzer_3 @f243: Replace TOTAL with TOTAAL
- Range Analyzer_3 @f243: Replace Total 2019 with TOTAAL 2019
- Range Analyzer_4 @f173: Replace OTHERS by OVERIGE

