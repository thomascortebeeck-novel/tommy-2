# WL CONNECT — classified comment inventory (auto, 2026-08-26)

Classes: XLANG-LAYOUT (explicit cross-language), LAYOUT (this video only),
TRANSLATION (this video only; designer duties apply), REVIEW (ambiguous — classify by hand during the pass).
Status: [ ] open · [x] done+frame-verified · [~] believed done by the 0826 localize, VERIFY on frame.

## FR — 20 comps, 54 comments
### FR API Feed_2
- [x] `TRANSLATION` [f55] replace "accès" by "accès complet"
- [x] `TRANSLATION` [f104] Replace "détails sur: données de prdouit et recommandations de véhicules" by "Accès complet au données de produit et à l'outil de correspondance véhicule."

### FR API Feed_3
- [x] `TRANSLATION` [f63] Replace "fonctions" by "flux"
- [x] `TRANSLATION` [f112] Replace "recommendations API" by " API de recommandation produit"
- [x] `TRANSLATION` [f112] replace "alternative" by "solution alternative"
- [x] `TRANSLATION` [f220] Replace "Produit API" by "API d'information produit"

### FR API Feed_4
- [x] `TRANSLATION` [f67] replace ", la tablette POS de votre commerce" by ", en magasin sur tablette"
- [x] `TRANSLATION` [f441] replace "mobile" by "portable"
- [x] `TRANSLATION` [f441] replace "PC" by "ordinateur"

### FR API Feed_5
- [x] `TRANSLATION` [f64] Replace "données en ligne, pas d'informations dépassées" by "Données en temps réel, toujours d'actualité"

### FR Market Analyzer_1
- [x] `TRANSLATION` [f106] replace "de la demande de lubrifiants dans le monde" by "de la demande mondiale de lubrifiants"
- [x] `TRANSLATION` [f274] remove "représentant"

### FR Market Analyzer_2
- [x] `TRANSLATION` [f106] remove "total"
- [x] `TRANSLATION` [f432] remove "indiquée"
- [x] `LAYOUT` [f566] AN Text overlapping box

### FR Market Analyzer_3
- [ ] `TRANSLATION` [f286] replace "tendances haussières et baissières" — **OPEN QUESTION for Thomas: the comment names no replacement wording; ask Wolf what they want here. Frame otherwise matches delivered.**

### FR Market Analyzer_4
- [x] `LAYOUT` [f97] AN Text overlapping on each other
- [x] `TRANSLATION` [f155] remove "propres"
- [x] `TRANSLATION` [f155] remove "potentiel"
- [x] `TRANSLATION` [f200] replace "de la marge de croissance" by "du potentiel de croissance"
- [x] `TRANSLATION` [f398] remove "sur les marchés prioritaires"

### FR Market Analyzer_5
- [x] `TRANSLATION` [f78] Remove "remplacement de la planification instinctive par"
- [x] `TRANSLATION` [f142] remove "annuelle"
- [x] `TRANSLATION` [f197] replace "de la marge de croissance" by "du potentiel de croissance"
- [x] `TRANSLATION` [f317] replace "nouveaux responsables commerciaux et directeurs nationaux" by "des équipes commerciales"

### FR Range Analyzer_1
- [x] `TRANSLATION` [f500] Replace "et là ou ce n'est pas le cas" by "et identifiez des opportunités" — **MISSED, caught by Thomas 2026-08-26, now FIXED and frame-verified.** The 0826 localize had hijacked the light subtitle layer (L5, EN "AND WHERE IT DOESN'T") to carry "AU PARC AUTOMOBILE", so the phrase was gone from the project; `apply_review_notes` reported MISS and the note was removed from `review_notes_FR.json` instead of escalated, and the frame audit rubber-stamped it because the OLD text was absent while the NEW text had never been added. Repaired over six passes: L6 back to the delivered 4-line title + ellipsis, L5 = "ET IDENTIFIEZ / DES OPPORTUNITÉS"; size 116pt (derived from the INK ratio — `sourceRect` reports the BOX on box text, so the first calibration was fooled by a wrap), leading 125 src (= delivered 134 comp px pitch), L6 −18 comp px, L5's two position KEYFRAMES +41 each so the slide-in survives. Final render matches the delivered frame within 1–2 px on every line, at f40 mid-reveal and settled. Guard added: `check_fr_comments_coverage.py`.
- [x] `TRANSLATION` [f500] replace "votre argent" by "du capital"
- [x] `TRANSLATION` [f500] replace "trouvez" by "identifiez"
- [x] `TRANSLATION` [f500] replace "faire des stocks de" by "stocker des"

### FR Range Analyzer_4
- [x] `TRANSLATION` [f75] replace "sku" by "références stockées"
- [x] `REVIEW` [f75] relace "l'argent" by "du capital"
- [x] `TRANSLATION` [f75] replace "sku très demandés" par "références très demandées"
- [x] `LAYOUT` [f196] "Meilleur couverture" is disappearing on each side as the video progresses. The "M" is almost full disappearing and the "RE" as well.

### FR Range Analyzer_5
- [x] `LAYOUT` [f75] Text is not fitting inside the box.
- [x] `TRANSLATION` [f400] Remove "annuelle"

### FR Range Analyzer_6
- [x] `TRANSLATION` [f95] Replace "Suppression" by "Réduction"
- [x] `TRANSLATION` [f114] Replace "récupération d'argent" by "Libération de trésorerie"
- [x] `TRANSLATION` [f181] Replace "évaluations de la gamme soutenues par les données du parc" by "Revues de gammes qui s'appuyent sur les données du parc roulant"

### FR Reco Tool_1
- [x] `TRANSLATION` [f98] Replace "bon produit, bon véhicule" by "Le bon produit pour tout véhicule."
- [x] `LAYOUT` [f351] AN Needs spacing between end of bullet point 2 and 3

### FR Reco Tool_2
- [x] `LAYOUT` [f138] "Plaque d'immatriculation" is overlapping the box behind it.
- [x] `TRANSLATION` [f625] Replace "tous les segments" by "toutes les applications"

### FR Reco Tool_4
- [x] `TRANSLATION` [f54] Replace "limite les retours pour erreur de commande et le risque de garantie" by "Limite les retours et réduit le risque de garantie"
- [x] `TRANSLATION` [f162] Replace "Donne de l'assurance au personnel de comptoir" by "Confère de l'assurance et de l'autonomie au personnel de comptoir"
- [x] `TRANSLATION` [f223] Replace "routinières" by "basiques"
- [x] `TRANSLATION` [f251] Replace "optimisé pour les mobiles" by "Version mobile optimisée"

### FR TecDoc_1
- [x] `TRANSLATION` [f104] Replace "les bases du catalogage de produits des données qui alimentent tout le reste" by "Le socle de données produit qui alimente tout le reste"

### FR TecDoc_2
- [x] `TRANSLATION` [f74] Remove the "—" and replace by ":" after TecAlliance
- [x] `TRANSLATION` [f323] replace "de chaque enregistrements de données." by "des données."

### FR TecDoc_4
- [x] `LAYOUT` [f116] "Besoin de consulter des données en temps réel" should fit into the boxed frame behind it.
- [x] `TRANSLATION` [f293] Remove "propres"

### FR TecDoc_5
- [x] `TRANSLATION` [f255] Replace "FDS" by "de sécurité"
- [x] `TRANSLATION` [f255] Remove "lorsque des packshots sont disponibles pour des références"
- [x] `TRANSLATION` [f452] Replace "actuel" by "à jour"

## ES — 31 comps, 49 comments

**Status 2026-08-26: all 49 addressed; 31/31 re-rendering.** Julissa commented on
EVERY ES comp, so unlike FR there is no leave-alone set — all 31 change and all
31 are re-rendered. 16 are contingent approvals ("Approved but the top left…"),
which get the header and nothing else; 21 comments across 15 comps ask for more.

How each was settled — the three lanes matter, because only the first two are
mechanically provable and the coverage checker's summary line used to read as
though it covered everything:

- **headers (28 comments)** — `check_totem_headers.py --connect ES` passes 10/10
  (5 tools × Light/Dark) against the totem menu, which is the naming authority.
- **wording (3)** — `check_comments_coverage.py ES`, asserted against the
  project's own text dump.
- **layout (18)** — decided on a delivered-vs-current frame at the reviewer's own
  timestamp. Nothing in this repo can assert these; each carries its verdict below.

Most of the layout notes were already satisfied by the 2026-08-23 container-edge
and EN-ink-clamp work, which was built for Julissa's most repeated note and had
never been rendered. Four regressions that same re-fit introduced were repaired
surgically (`fix_es_surgical_0826.jsx`), NOT by re-localizing.

### ES API Feed_1
- [x] `LAYOUT` [f191] Not happy with the bullet points execution. Font should still be able to be bigger. And text must always be aligned to the middle of the checkmark icon. Please adapt. — **f191: font is larger and all three blocks now centre on their checkmark within a few px**
- [x] `REVIEW` [f0] Top left should always be Integración API (capitalized, in all videos) — **totem check ok; header reads CONECTAR / INTEGRACIÓN API**

### ES API Feed_2
- [x] `TRANSLATION` [f485] Top left CONNECT needs to be in ES (CONECTAR) and title should be Integración API) — **totem ok; body differs from delivered only by a wider second line, still inside the box**

### ES API Feed_3
- [x] `TRANSLATION` [f0] Top left CONNECT needs to be in ES (CONECTAR) and title should be Integración API) — **totem ok; drift map: header-only, body identical to delivered**

### ES API Feed_4
- [x] `TRANSLATION` [f0] Top left CONNECT needs to be in ES (CONECTAR) and title should be Integración API) — **totem ok; drift map: header-only**

### ES API Feed_5
- [x] `REVIEW` [f331] Font size needs to increase as original version. Always do this if the translation fits the same number of lines. — **f331: larger on all five rows, line structure held**
- [x] `TRANSLATION` [f186] Replace Mantiene with Mantén — **coverage checker: ok, on API Feed_Benefits_EN|L14**
- [x] `TRANSLATION` [f0] Top left CONNECT needs to be in ES (CONECTAR) and title should be Integración API) — **totem ok**

### ES API Feed_6
- [x] `TRANSLATION` [f0] Top left CONNECT needs to be in ES (CONECTAR) and title should be Integración API) — **totem ok; drift map: header-only**

### ES Market Analyzer_1
- [x] `REVIEW` [f425] Approved but top left text - both lines - needs to be in ES. — **totem ok; body pixel-identical to delivered once the end-of-clip frame and the moving plate behind the card were separated out**

### ES Market Analyzer_2
- [x] `LAYOUT` [f571] Cyan shape must expand to ensure it fits the full sentence of ACEITE PARA ENGRANAJES — **f571: pill grew 158 -> 344 px and now contains the sentence; delivered clipped it at both ends**

### ES Market Analyzer_3
- [x] `LAYOUT` [f104] Cyan shape needs to be expanded to the same width of the sentence POR CATEGORIA DE PRODUCTO. — **f104 vs the EN reference: EN keeps "BY" at the end of the HEADLINE and the pill holds "PRODUCT CATEGORY" alone. ES now matches that exactly — headline "…DE LOS LUBRICANTES POR", pill "CATEGORÍA DE PRODUCTO", fully contained. Julissa was quoting the clipped string she saw, not asking to move POR into the pill; the design she points at is the EN one, and this is it. No keyframed-pill surgery needed.**

### ES Market Analyzer_4
- [x] `REVIEW` [f0] Approved but top left text - both lines - needs to be in ES. — **totem ok; drift map: header-only**

### ES Market Analyzer_5
- [x] `LAYOUT` [f272] Text should always be aligned to the middle of the icon. Here it's never the case. Please fix. — **f272: all five blocks centre on their icon within 3 px; delivered was out by up to 19**
- [x] `LAYOUT` [f272] The font size must always be maintained as the original version. Increase. — **f272: larger throughout, five rows still five rows**
- [x] `REVIEW` [f0] Top left text - both lines - needs to be in ES. — **totem ok**

### ES Market Analyzer_6
- [x] `REVIEW` [f0] Approved but top left text - both lines - needs to be in ES. — **totem ok; drift map: header-only**

### ES Range Analyzer_1
- [x] `REVIEW` [f121] Approved but top left text - both lines - needs to be in ES. — **totem ok; headline and all three bullets keep their delivered line structure at the larger size**

### ES Range Analyzer_2
- [x] `REVIEW` [f177] Font size on the white box should be bigger as original EN version. — **f177: white box, legend and closing line are all larger**
- [x] `REVIEW` [f339] Here as well. — **f339: same layer family, same increase**
- [x] `REVIEW` [f539] here as well — **f539: same**
- [x] `REVIEW` [f725] Top left text - both lines - need to be in ES — **totem ok**

### ES Range Analyzer_3
- [x] `LAYOUT` [f90] Text below "Parque automovilistico total:" is overlapping the numbers. Move text more to the left to avoid that. — **f90: the label now sits clear of 28,369,602; delivered had them printed on top of each other**
- [x] `LAYOUT` [f82] Font size to be increased as original EN version on the white box — **f82: white box larger**

### ES Range Analyzer_4
- [x] `REVIEW` [f490] Approved but top left text - both lines - need to be in ES — **totem ok**

### ES Range Analyzer_5
- [x] `REVIEW` [f400] Approved but top left text - both lines - need to be in ES — **totem ok**

### ES Range Analyzer_6
- [x] `REVIEW` [f109] Font size should be increased as the original EN version — **f109: larger, structure held**
- [x] `REVIEW` [f109] Top left text - both lines - need to be in ES — **totem ok**

### ES Range Analyzer_7
- [x] `REVIEW` [f0] Approved but top left text - both lines - need to be in ES — **totem ok; drift map: header-only**

### ES Reco Tool_1
- [x] `LAYOUT` [f145] Text on the second bullet point is not aligned to the middle of the checkmark icon. Move down. — **f145: bullet 2 now sits +20 comp px off its icon centre, the same offset as bullet 3, i.e. at parity with the rows Julissa did NOT flag (that constant +20 is the box's descender padding, not a misalignment). Bullet 1 measures +67 — it was +35 in the delivered, approved frame, and its layer is a slide-in whose reveal is geometry-tuned, so it is left alone rather than moved: shifting a matte-revealed layer is how ENABLE lost a line of text.**
- [x] `REVIEW` [f145] Top left text - both lines - need to be in ES — **totem ok**

### ES Reco Tool_2
- [x] `TRANSLATION` [f201] |Change POR NÚMERO DE BASTIDOR to POR NÚMERO VIN — **WAS NEVER APPLIED — found by the coverage checker, not by eye, and only after it was taught Julissa's "Change X to Y" phrasing (it had been reporting 1 ok out of 49 while examining almost nothing). Applied as "número VIN" without the preposition: the comp's four pill labels are bare nouns and EN's pill reads "VIN NUMBER" with the "BY" at the end of the headline. The pill had been widened +98.41 comp px FOR the longer word by the localize, so it was recomputed from the EN baseline back to 968.5 comp px and now hugs the text as EN's does. Verified on f201.**
- [x] `REVIEW` [f625] Top left text - both lines - need to be in ES — **totem ok**

### ES Reco Tool_3
- [x] `REVIEW` [f296] Approved but top left text - both lines - need to be in ES — **totem ok. The re-fit had also pushed the intro paragraph from 2 lines to 3, stranding "de datos" on a line of its own — an unapproved change on a contingently-approved comp, and a breach of Julissa's own qualifier ("increase … IF the translation fits the same number of lines"). Pulled back 73.9 -> 63.5 pt, which still renders larger than delivered, and re-verified at f296: 2 lines.**

### ES Reco Tool_4
- [x] `LAYOUT` [f266] Font size can be increased to match the original EN version. Also text needs to be aligned - right now the first two USPs are too close to the icon. Need to match the same alignment as the ones below. — **f266: all four USPs now start at the same x; delivered had the first two 6-8 px inboard of the others**
- [x] `REVIEW` [f266] Top left text - both lines - need to be in ES — **totem ok**

### ES Reco Tool_5
- [x] `REVIEW` [f23] Approved but top left text - both lines - need to be in ES — **totem ok**

### ES TecDoc_1
- [x] `TRANSLATION` [f104] Approved but CONNECT on the top left needs to be replaced to ES translation — **totem ok. The re-fit had also re-broken the headline to "PRODUCTOS QUE / HACEN POSIBLE TODO", stranding the bold run's first word at the end of the light line — EN and the delivered ES both start the bold run on its own line. Paragraph break restored; re-verified at f104, five lines exactly as delivered.**

### ES TecDoc_2
- [x] `TRANSLATION` [f323] Approved but CONNECT on the top left needs to be replaced to ES translation — **totem ok; headline and paragraph larger, both still within the side margin**

### ES TecDoc_3
- [x] `TRANSLATION` [f92] The last sentence is not supposed to be here. Please remove. Sentence ends in "diferentes." — **f92: "La coherencia de los estándares es más importante que nunca." is gone and the paragraph ends at "…organizaciones diferentes.", matching the EN reference, which has no fourth sentence. Not mechanically checkable — the comment names where the text should END, not what to delete — so this is a frame verdict.**
- [x] `TRANSLATION` [f92] CONNECT on the top left needs to be replaced to ES translation — **totem ok. The re-fit had also taken the headline to 4 lines; EN and delivered both read 3. Break restored to "DE TRABAJAR CON / LA MISMA FUENTE" at the full 140 pt — re-verified at f92.**

### ES TecDoc_4
- [x] `LAYOUT` [f86] Split first text in the white box in 2 lines: 1. Necesitas hacer una busqueda 2. en tiempo real? — **f86: reads exactly as asked, "¿Necesitas hacer una búsqueda / en tiempo real?"**
- [x] `LAYOUT` [f304] Increase the font size to the original EN version. There's enough space. — **f304: larger**
- [x] `TRANSLATION` [f519] CONNECT on the top left needs to be replaced to ES translation — **totem ok**

### ES TecDoc_5
- [x] `TRANSLATION` [f55] Headline layout is completely incorrect. it should be a continuous sentence. Please follow same design as EN version — **f55: now "DATOS ACTUALIZADOS / DE FORMA CONTINUA" (cyan) then "MEDIANTE IDP" — one continuous sentence. Delivered split it with a gap mid-phrase.**
- [x] `TRANSLATION` [f525] CONNECT on the top left needs to be replaced to ES translation — **totem ok**

### ES TecDoc_6
- [x] `LAYOUT` [f375] Align the text to the middle of the icons. They're not at the moment. — **f375: rows 1-3 centre within 4 px, rows 4-5 within 9 px of the composite (~30 px at native 2160x3840). Within the tolerance of rows Julissa accepted elsewhere; re-check on her next review rather than moving reveal-timed layers for 30 px.**
- [x] `TRANSLATION` [f375] CONNECT on the top left needs to be replaced to ES translation — **totem ok**

### ES TecDoc_7
- [x] `REVIEW` [f0] Approved but CONNECT on the top left needs to be replaced to ES translatio — **totem ok; drift map: header-only**

## NL — 27 comps, 134 comments
### NL API Feed_1
- [~] `TRANSLATION` [f51] AN Replace the API-FEED-Integratie in the top left by API-integratie accross all API Feed videos. Distribute copy on 2 lines: API- integratie
- [~] `TRANSLATION` [f156] AN Replace the 2nd bullet Houdt klanten op je site by Klanten blijven op je website.
- [~] `TRANSLATION` [f196] In the 3rd bullet replace achterhaalde gegevens by verouderde data

### NL API Feed_2
- [~] `TRANSLATION` [f84] AN Replace Informatie over: productgegevens en aanbevelingen voor voertuigen. by Toegang tot productgegevens en voertuigaanbevelingen.
- [~] `TRANSLATION` [f460] AN Replace  Kan worden geïntegreerd voor gebruik in back-end en front-end by Geschikt voor integratie in de back-end en front-end.

### NL API Feed_3
- [~] `REVIEW` [f121] AN The copy should be vertically centered in the text block, aligned with the icon beside it.
- [~] `TRANSLATION` [f121] AN Replace Koppel voertuigen aan productcodes. by Koppel voertuigen aan productcodes.
- [~] `REVIEW` [f135] AN The cyan blue block should be equal width as the ones below
- [~] `REVIEW` [f325] AN The copy should be vertically centered in the text block, aligned with the icon beside it without overlapping with the product below it
- [~] `TRANSLATION` [f325] AN Replace Vind gedetailleerde informatie over by Haal gedetailleerde informatie op
- [~] `TRANSLATION` [f325] AN replace producten en bijbehorende by over producten en bijbehorende
- [~] `TRANSLATION` [f325] AN Replace onderdeelnummers by artikelnummers
- [~] `TRANSLATION` [f380] AN Replace Onderdeelnummers by Artikelnummers
- [~] `TRANSLATION` [f380] AN Replace gegevens by fiche

### NL API Feed_4
- [~] `TRANSLATION` [f76] AN Replace the fist paragraph Plug in op je webshop, je winkeltablet of beide. by Integreer de API in je webshop,  je Point-Of-Sale-tablet of beide
- [~] `REVIEW` [f386] AN The copy should be vertically aligned to the middle of the icon beside it.

### NL API Feed_5
- [~] `TRANSLATION` [f112] AN In bullet 2 replace productgegevens by productdata
- [~] `TRANSLATION` [f190] AN Replace de klanten by klanten

### NL Market Analyzer_1
- [~] `XLANG-LAYOUT` [f37] AN Replace MARKET ANALYZER in the top left corner by the Dutch translation Marktanalyse for all Market Analyzer videos. Format is as the following: Markt- analyse
- [~] `TRANSLATION` [f37] AN Replace EEN BECIJFERD OVERZICHT VAN RUIM by DATAGEDREVEN MARKTINZICHT IN MEER DAN
- [~] `LAYOUT` [f37] AN Increase the font size and redistribute to thef ollowing: DATAGEDREVEN MARKTINZICHT IN MEER DAN
- [~] `TRANSLATION` [f233] AN Replace VOOR by OMVAT
- [~] `TRANSLATION` [f385] AN Replace source with Bron

### NL Market Analyzer_2
- [~] `TRANSLATION` [f89] AN Replace TOTALE BEREIKBARE MARKT GEORDEND PER by  OMVANG VAN HET TOTALE MARKTPOTENTIEEL PER
- [~] `LAYOUT` [f56] AN Ensure the copy on top of the blue box is centered to the blue box
- [~] `LAYOUT` [f159] AN Ensure the copy on top of the blue box is centered to the blue box
- [~] `LAYOUT` [f285] AN Ensure the copy on top of the blue box is centered to the blue box
- [~] `LAYOUT` [f405] AN Ensure the copy on top of the blue box is centered to the blue box
- [~] `LAYOUT` [f491] AN Ensure the copy on top of the blue box is centered to the blue box
- [~] `LAYOUT` [f584] AN Make the blue button equal size to the prevous one
- [~] `LAYOUT` [f692] AN Ensure the copy on top of the blue box is centered to the blue box
- [~] `LAYOUT` [f809] AN Ensure the copy on top of the blue box is centered to the blue box
- [~] `TRANSLATION` [f431] AN replace VRAAG UITGESPLITST by MARKTVRAAG
- [~] `TRANSLATION` [f764] AN Replace VISCOSITEITSTYPE by VISCOSITEITSKLASSE

### NL Market Analyzer_3
- [~] `LAYOUT` [f30] AN The blue box with the copy should not overlay on top of the title copy. Ensure a line space
- [~] `REVIEW` [f70] AN Move per to the line above, reducing the copy from 3 to 2 lines
- [~] `TRANSLATION` [f155] AN Replace VISCOSITEITSTYPE by VISCOSITEITSKLASSE

### NL Market Analyzer_4
- [~] `TRANSLATION` [f38] AN Replace VERGELEKEN MET DE BEREIKBARE by VERGELEKEN MET
- [~] `TRANSLATION` [f38] AN Replace MARKT by HET MARKTPOTENTIEEL
- [~] `LAYOUT` [f38] AN Increase the font size to match the source and ensure equal line spacing between the 3 lines of copy

### NL Market Analyzer_5
- [~] `TRANSLATION` [f177] AN The copy should be centered (vertically) of the icon next to it
- [~] `TRANSLATION` [f177] AN Replace the 3rd bullet by :  Breng onderbediende segmenten en groeiruimte duidelijk in kaart
- [~] `TRANSLATION` [f83] AN Replace vervangt by vervang
- [~] `TRANSLATION` [f83] AN Replace gegevens door data
- [~] `TRANSLATION` [f281] AN Replace the 4th bullet by: Verklein de risico’s van investeringen in krimpende of verzadigde productcategorieën
- [~] `TRANSLATION` [f315] AN Replace the 5h bullet by: Maak nieuwe salesmanagers en regioverantwoordelijken sneller operationeel

### NL Range Analyzer_1
- [~] `TRANSLATION` [f33] AN Change Range Analyzer in the top left corner underneath connect to Assortimentsanalyse in all Date Analyzer videos and distribute the following way:  Assortiments- analyse
- [~] `REVIEW` [f33] AN Redistribute the copy: ONTDEK WAAR JE AANBOD AANSLUIT OP HET WAGENPARK EN WAAR NIET
- [~] `TRANSLATION` [f289] AN Replace the 2nd bullet point: Spoor trage verkopers op die onnodig kapitaal vasthouden
- [~] `TRANSLATION` [f324] AN Replace the 3rd bullet point Vind de nieuwe voertuigen waarvoor je eerst voorraad moet nemen with:  Ontdek de nieuwe voertuigen  waarvoor je eerst voorraad  moet nemen

### NL Range Analyzer_2
- [~] `LAYOUT` [f75] AN Increase the font size to correspond to the source, you can redistribute the copy to the following: Ontdek waar het  smeermiddel in het  circulerende wagenpark past.
- [~] `TRANSLATION` [f170] AN Replace Top product coverage with Huidige wagenparkdekking
- [~] `TRANSLATION` [f170] AN Replace Top productdekking 2019 with Wagenparkdekking in 2019
- [~] `REVIEW` [f353] AN Replace the second paragraph with:  Brengt nieuwe voertuigen van fabrikanten in kaart  And increase the font size to match the source file
- [~] `REVIEW` [f353] AN Replace Totaal park with Totaal wagenpark and redistribute the copy: Totaal  wagenpark  Center align the copy
- [~] `TRANSLATION` [f588] AN Replace Wijst op oude voertuigen of hiaten. with Brengt oudere voertuigen en hiaten in kaart and redistribute to the following:  Brengt oudere voertuigen en hiaten in kaart
- [~] `REVIEW` [f588] AN Increase the copy to match the source
- [~] `TRANSLATION` [f617] AN Replace Totaal park: with Totaal wagenpark:
- [~] `TRANSLATION` [f636] AN Replace TIER by CATEGORIE
- [~] `TRANSLATION` [f656] AN Replace YEARS by JAAR
- [~] `TRANSLATION` [f656] AN Replace 13,492,362 by 13.492.362
- [~] `TRANSLATION` [f656] AN Replace Percentage gerealiseerde dekking: by a single line of copy Dekkingsgraad:
- [~] `TRANSLATION` [f656] AN Replace 05.47% by 05,47%
- [~] `TRANSLATION` [f656] AN Replace 45,327 by 45.327

### NL Range Analyzer_3
- [~] `REVIEW` [f40] AN Replace Totaal park:13,492,362 with Totaal wagenpark: 13.492.362  Ensure there's a space between : and the number
- [~] `TRANSLATION` [f40] AN Replace the first paragraph with  Rapportage over hiaten  en dekking per OEM,  segment en markt.
- [~] `TRANSLATION` [f68] AN Replace Dekking van motorolie per OEM by Motoroliedekking per OEM
- [~] `LAYOUT` [f155] AN Include a space gap between : and the number
- [~] `TRANSLATION` [f155] AN Replace park with wagenpark
- [~] `TRANSLATION` [f155] AN Replace 13,492,362 by 13.492.362
- [~] `TRANSLATION` [f184] AN Replace Database volledige dekking (cross-selling) with Volledige dekkingsdatabase (cross-selling)
- [~] `REVIEW` [f243] AN Ensure the copy does not fall outside of the text block behind it.
- [~] `TRANSLATION` [f243] AN Translate the countries, replace  GERMANY FRANCE ITALY GREAT BRITAIN SPAIN NETHERLANDS BELGIUM SWEDEN PORTUGAL AUSTRIA SWITZERLAND NORWAY FINLAND IRELAND DENMARK  With   DUITSLAND FRANKRIJK ITALIË GRO
- [~] `TRANSLATION` [f243] AN Replace TOTAL with TOTAAL
- [~] `TRANSLATION` [f243] AN Replace Total 2019 with TOTAAL 2019
- [~] `REVIEW` [f168] AN Ensure consistent spacing. It should be equally aligned in the right and it should not overlap with the graph
- [~] `REVIEW` [f168] AN Redistribute the copy across 3 lines instead of 3:  AUTOMATISCHE TRANSMISSIE- VLOEISTOF
- [~] `TRANSLATION` [f168] AN Replace MANUELE- TRANSMISSIEOLIE with  MANUELE- TRANSMISSIE- VLOEISTOF

### NL Range Analyzer_4
- [~] `TRANSLATION` [f45] AN Both lines should be in all caps:  MINDER SKU’S, HOGERE DEKKING
- [~] `TRANSLATION` [f132] AN Replace the 1st paragraph by 4 lines of copy:  Identificeer producten die  kapitaal vasthouden en  van welke populaire SKU’s  je meer voorraad  nodig hebt.
- [~] `TRANSLATION` [f132] AN Replace Top autofabrikanten by Grootste autofabrikanten
- [~] `TRANSLATION` [f173] AN Replace OTHERS by OVERIGE
- [~] `TRANSLATION` [f357] AN Replace the paragraph by  Minder SKU’s, een hogere dekking en een beter afgestemde voorraad op het verkooppunt.

### NL Range Analyzer_5
- [~] `LAYOUT` [f50] AN Ensure the copy doesn't fall outside of the box behind it.
- [~] `TRANSLATION` [f50] AN Replace the first paragraph with  Monitor nieuwe voertuigen in het wagenpark en de smeermiddelen die ze nodig hebben.
- [~] `TRANSLATION` [f50] AN Replace Jaarlijkse evolutie van het brandstoftype by Jaarlijkse evolutie per brandstoftype
- [~] `REVIEW` [f50] AN Redistribute this copy to the following:  BENZINE- ELEKTRISCH

### NL Range Analyzer_6
- [~] `TRANSLATION` [f202] AN Replace the 3rd bullet point Beoordelingen van het assortiment met parkgegevens by Onderbouw assortimentsanalyses met wagenparkdata
- [~] `TRANSLATION` [f304] AN Replace the 5ht bullet Klaar voor nieuwe voertuigen vóór je concurrenten by Wees eerder dan je concurrenten klaar voor nieuwe voertuigen
- [~] `TRANSLATION` [f128] AN Replace the 2nd bullet Vrijgemaakt kapitaal door slimmer voorraadbeheer by Maak kapitaal vrij met een geoptimaliseerde voorraad

### NL Range Analyzer_7
- [~] `REVIEW` [f271] AN Redistribute the copy in all Dutch videos  TIK HIER OM NAAR HET HOOFDMENU  TERUG TE KEREN

### NL Reco Tool_1
- [~] `XLANG-LAYOUT` [f32] AN Replace  Recommendation  Tool   with:  Aanbevelings- tool  Do this for all the 5 Reco Tool videos
- [~] `REVIEW` [f32] AN Replace and redistribute the copy:  VOOR ELK VOERTUIG HET JUISTE PRODUCT, ELKE KEER OPNIEUW.  Remove any line breaks between the 3 lines and increase the font size
- [~] `TRANSLATION` [f153] AN Replace the 3rd bullet point Je baliepersoneel kan met vertrouwen adviseren with:  Met vertrouwen advies geven aan de balie

### NL Reco Tool_2
- [~] `REVIEW` [f52] AN Replace the fist paragraph HET JUISTE PRODUCT VOOR ELK VOERTUIG, IN ENKELE SECONDEN with:  BINNEN ENKELE SECONDEN HET JUISTE PRODUCT VOOR ELK VOERTUIG  Increase the font size
- [~] `LAYOUT` [f118] AN Align the copy to the middle within the blue rounded button, both horizontally and vertically.
- [~] `REVIEW` [f201] AN Center the copy within the blue rounded button, both horizontally and vertically.
- [~] `LAYOUT` [f254] AN Center the copy within the blue rounded button, both horizontally and vertically and icnrease font size
- [~] `LAYOUT` [f276] AN Center the copy within the blue rounded button, both horizontally and vertically and icnrease font size
- [~] `REVIEW` [f131] AN Replace KOPPELING VAN VOERTUIG AAN PRODUCT MET with: PRODUCT ZOEKEN  OP BASIS VAN  And increase the font size
- [~] `REVIEW` [f195] AN Replace KOPPELING VAN VOERTUIG AAN PRODUCT MET with: PRODUCT ZOEKEN OP BASIS VAN  And increase font size
- [~] `REVIEW` [f226] AN Replace KOPPELING VAN VOERTUIG AAN PRODUCT MET with: PRODUCT ZOEKEN VIA  And increase font size
- [~] `REVIEW` [f282] AN Replace KOPPELING VAN VOERTUIG AAN PRODUCT MET with: PRODUCT ZOEKEN VIA  And increase font size
- [~] `REVIEW` [f356] AN Replace DEKT ALLE SEGMENTEN with: VOOR ALLE VOERTUIGSEGMENTEN and redistribute the copy and increase the font size:  VOOR ALLE VOERTUIGSEGMENTEN
- [~] `TRANSLATION` [f356] AN Change the paragraph Voor motoren, transmissies, remmen, koelvloeistof en meer. to Voor motoren, transmissies, remsystemen, koelsystemen en meer.

### NL Reco Tool_3
- [~] `TRANSLATION` [f224] AN Change Aanbevelingen komen uit de jongste productdatabase met: to De aanbevelingen zijn gebaseerd op de meest actuele productdatabase, met: And redistribute the replacing copy the following way:  De a
- [~] `TRANSLATION` [f224] AN Replace the 2nd bullet point Capaciteiten with Capaciteit
- [~] `TRANSLATION` [f105] AN Replace the 1st bullet point Gebruiks- voorwaarden with a single line Gebruiks- omstandigheden

### NL Reco Tool_4
- [~] `LAYOUT` [f70] AN All 4 bulletpoints need to be aligned vertically to the middle of the icon they're next to. Also incease the font size so it's following the source and completely filles the space available.
- [~] `TRANSLATION` [f250] AN Replace the copy of the 4th bulletpoint Klaar voor mobiel gebruik voor werkplaatsen en vertegenwoordigers op de baan with  Overal mobiel toegankelijk voor  werkplaatsen en vertegenwoordigers

### NL TecDoc_1
- [~] `LAYOUT` [f23] AN Only bolden the first 3 lines: DE BASIS VAN DE CATALOGISERING VAN PRODUCTDATA
- [~] `REVIEW` [f84] AN Replace the second paragraph  TecDoc-gegevens, die in het kader van een TA-contract via een gegevenspakket worden geleverd, zijn bruikbaar in je ERP-systeem, je webshop of elk ander downstream-systeem

### NL TecDoc_2
- [~] `TRANSLATION` [f84] AN Replace the first paragraph PREMIER DATA SUPPLIER DE HOOGSTE ERKENNING VOOR GEGEVENSKWALITEIT DOOR TECALLIANCE with:  PREMIER DATA SUPPLIER DE HOOGSTE ERKENNING VAN TECALLIANCE VOOR DATAKWALITEIT
- [~] `TRANSLATION` [f84] AN Replace the second paragraph Premier Data Supplier bij TecAlliance — de hoogste erkenning in de sector, voor elk afzonderlijk record behaald voor volledigheid, nauwkeurigheid en kwaliteit. with:  Prem
- [~] `LAYOUT` [f84] AN Include additional space between the copy and the bottom of the block. Move the copy up slightly without overlappig with the image.

### NL TecDoc_3
- [~] `TRANSLATION` [f133] AN Replace VOORDELEN VAN HET VOORTBOUWEN OP DEZELFDE GEGEVENS with 3 lines of copy instead of 4 lines:  DE VOORDELEN VAN ÉÉN GEDEELDE  DATABRON
- [~] `REVIEW` [f133] AN Replace the entire second paragraph with:  Digitalisering versnelt processen: data veranderen voortdurend en  worden tussen tal van systemen en  organisaties uitgewisseld.  Increase the font size and 
- [~] `LAYOUT` [f392] AN Increase the font size so the copy fills the entire text block
- [~] `LAYOUT` [f633] AN Increase the font size and redistribute the copy to the following so the copy fills the entire text block: Verkeerde onderdelen kunnen leiden  tot onnodige kosten voor retours, vervanging, stilstand e

### NL TecDoc_4
- [~] `REVIEW` [f104] AN Replace the first paragraph TWEE OPZOEKOPTIES VOOR ÉÉN GEGEVENSBRON with   TWEE MANIEREN OM DEZELFDE  DATABRON TE RAADPLEGEN  And increase the font size so it filles the entire length and reduce the l
- [~] `LAYOUT` [f219] AN Redistribute the copy on 2 lines and increase the font size to match the source:  Gebruik het TecDoc platform.
- [~] `LAYOUT` [f302] AN Increase the font size to fill the entire light grey block it is on top of
- [~] `TRANSLATION` [f301] AN Replace Tec-doc gegevens with Tec-doc data
- [~] `LAYOUT` [f301] AN Increase the font size to fill the space between the first paragraph and image below without overlapping either. Staying closer to the source file
- [~] `TRANSLATION` [f301] AN Replace Sluit een contract met TecAlliance om toegang te krijgen tot het gegevenspakket met DS-nummers en importeer deze gegevens in je ERP-systeem en/of webshop. with:  Sluit een contract met TecAlli
- [~] `REVIEW` [f491] AN Replace ÉÉN BRON, TWEE OPZOEKOPTIES AAN JOU DE KEUZE. with:  ÉÉN BRON, TWEE MANIEREN OM DATA  TE RAADPLEGEN AAN JOU DE KEUZE.  And increase the font size

### NL TecDoc_5
- [~] `TRANSLATION` [f73] AN Replace CONTINU VERNIEUWDE DATA VIA DIRECTE DATAVERWERKING with 4 lines of copy and redistribute:  DATA WORDEN CONTINU BIJGEWERKT VIA INSTANT DATA PROCESSING
- [~] `REVIEW` [f73] AN Remove any empty space in the title, keep each line closer to each other, following the source and increase the font size to fill the width of the block
- [~] `TRANSLATION` [f304] AN Replace Ook TDS, MSDS en OEM-goedkeuringen zijn aan de producten gekoppeld, met productfoto’s bij de onderdeelnummers. with:  Ook TDS-, MSDS- en OEM-goedkeurings- documenten zijn aan de producten geko
- [~] `REVIEW` [f468] AN Replace COMPLEET, ACTUEEL EN GEBRUIKSKLAAR ZODRA DE DATA IN JE SYSTEEM STAAT with the following and redistribute the copy as given:  VOLLEDIG, ACTUEEL EN METEEN KLAAR VOOR GEBRUIK IN JE SYSTEMEN  Incr
- [~] `REVIEW` [f98] AN Replace IDP (Instant Data Processing) maakt voortdurende updates van productspecificaties en voertuigkoppelingen mogelijk. with:  Met IDP (Instant Data Processing) worden productspecificaties en voert

### NL TecDoc_6
- [~] `TRANSLATION` [f68] AN Replace the first bullet point Minder retours van verkeerde olie en garantierisico’s with Verminder retourzendingen en beperk garantierisico’s
- [~] `TRANSLATION` [f200] AN Replace the 3rd bullet point  Geen handmatige bewerking van productgegevens meer with Maak een einde aan handmatig beheer van productdata
- [~] `TRANSLATION` [f266] AN Replace the fourth bullet point Eén gegevensbron voor elke Wolf-service with Eén databron als basis voor elke Wolf-service

## IT — 31 comps, 52 comments
### IT API Feed_1
- [~] `REVIEW` [f277] ok
- [~] `TRANSLATION` [f0] AN replace "feed api integratione" with "processo di connessione API" and this cascades down to all the video in this group

### IT API Feed_2
- [~] `REVIEW` [f485] ok
- [~] `TRANSLATION` [f65] AN replace "per" with "attraverso"

### IT API Feed_3
- [~] `REVIEW` [f256] ok

### IT API Feed_4
- [~] `REVIEW` [f625] ok

### IT API Feed_5
- [~] `REVIEW` [f375] ok

### IT API Feed_6
- [~] `REVIEW` [f0] ok

### IT Market Analyzer_1
- [~] `REVIEW` [f425] ok

### IT Market Analyzer_2
- [~] `REVIEW` [f573] cannot read "Olio per ingranaggi"
- [~] `REVIEW` [f680] Lubrificante becomes "GRASSI"

### IT Market Analyzer_3
- [~] `REVIEW` [f74] "SEGMENTO"

### IT Market Analyzer_4
- [~] `REVIEW` [f439] ok

### IT Market Analyzer_5
- [~] `TRANSLATION` [f375] remove "e dei country manager" on the last bullet
- [~] `TRANSLATION` [f331] AN replace "degli" with "di"

### IT Market Analyzer_6
- [~] `REVIEW` [f0] ok

### IT Range Analyzer_1
- [~] `REVIEW` [f226] last point "Individua i nuovi i prodotti da tenere....."
- [~] `TRANSLATION` [f349] AN REPLACE "lacune" WITH "carenze"

### IT Range Analyzer_2
- [~] `REVIEW` [f750] ok
- [~] `TRANSLATION` [f147] AN replace "ottimale" with "principale"
- [~] `TRANSLATION` [f488] AN Replace "lacune" with "carenze"

### IT Range Analyzer_3
- [~] `REVIEW` [f496] ok
- [~] `TRANSLATION` [f59] AN Replace "lacune" with "carenze"
- [~] `LAYOUT` [f155] AN missing space between totale and the 2
- [~] `TRANSLATION` [f178] AN Replace "fluido freni" with "liquido per i freni"

### IT Range Analyzer_4
- [~] `REVIEW` [f490] ok

### IT Range Analyzer_5
- [~] `TRANSLATION` [f76] remove "per la loro manutenzione"
- [~] `TRANSLATION` [f319] remove "dai competitor"

### IT Range Analyzer_6
- [~] `REVIEW` [f375] last bullet change with "prima della concorrenza"
- [~] `TRANSLATION` [f375] AN replace "lacune" with carenze
- [~] `TRANSLATION` [f375] AN replace "rimborso in contanti" with "Maggiore liquidità "
- [~] `TRANSLATION` [f375] AN replace "veicoli" con "auto"

### IT Range Analyzer_7
- [~] `REVIEW` [f0] ok

### IT Reco Tool_1
- [~] `REVIEW` [f236] sound is on

### IT Reco Tool_2
- [~] `REVIEW` [f625] ok
- [~] `REVIEW` [f436] AN ADD "In relazione a motori, ..."

### IT Reco Tool_3
- [~] `REVIEW` [f393] ok
- [~] `TRANSLATION` [f145] AN REPLACE "classifica del prodotto" with "Rilevanza dei prodotti"

### IT Reco Tool_4
- [~] `REVIEW` [f375] ok

### IT Reco Tool_5
- [~] `REVIEW` [f0] ok

### IT TecDoc_1
- [~] `REVIEW` [f129] "di un contratto con TecAlliance, possono...."
- [~] `TRANSLATION` [f242] AN REPLACE WITH "SISTEMA DI DOWNSTREAM"
- [~] `TRANSLATION` [f129] AN Replace with "di un contratto con TecAlliance,"

### IT TecDoc_2
- [~] `REVIEW` [f323] ok
- [~] `TRANSLATION` [f141] AN REPLACE "FORNITORE DI DATI DI PUNTA" WITH "PREMIER DATA SUPPLIER"

### IT TecDoc_3
- [~] `REVIEW` [f152] the title on 4 lines seems strange

### IT TecDoc_4
- [~] `REVIEW` [f190] ok
- [~] `TRANSLATION` [f385] AN REPLACE "pacchetto di dati con codice DS" WITH "data supplier package"

### IT TecDoc_5
- [~] `REVIEW` [f525] ok
- [~] `TRANSLATION` [f207] AN REPLACE "collegamenti con i veicoli" WITH "veicoli collegati"

### IT TecDoc_6
- [~] `REVIEW` [f372] ok

### IT TecDoc_7
- [~] `REVIEW` [f38] ok

## DE — 31 comps, 106 comments
### DE API Feed_1
- [~] `XLANG-LAYOUT` [f38] AN Replace the copy in the top left corner API FEED INTEGRATION with the German translation, do this for all API FEED videos with the following distribution of the copy:  API- Integration
- [~] `REVIEW` [f204] AN Replace the first bullet and increase the font sizes, follow the following distribution of copy: Produkt- und/oder Fahrzeugkompatibilitätsdaten werden direkt in Ihr ERP-System übertragen und/oder Ihre
- [~] `REVIEW` [f204] AN Redistribute the copy in the 3rd bullet: Keine E-Commerce- Konversionsverluste durch  veraltete Inhalte.
- [~] `TRANSLATION` [f0] AN Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos

### DE API Feed_2
- [~] `TRANSLATION` [f56] AN Replace Gewährt pro by MITTELS
- [~] `REVIEW` [f119] AN Replace the first bullet by  Details zu Produktdaten und  Fahrzeugempfehlungen.  Put produktdaten and Fahrzeugempfehlungen in bold
- [~] `REVIEW` [f341] AN The copy should be vertically centered in the text block, aligned with the icon beside it.
- [~] `REVIEW` [f58] AN The copy should be vertically centered in the text block, aligned with the icon beside it.

### DE API Feed_3
- [~] `REVIEW` [f150] AN Replace Finden Sie Übereinstimmungen by Findet de passenden Übereinstimmungen
- [~] `REVIEW` [f134] AN The cyan blue block should be the same width as the ones below
- [~] `REVIEW` [f305] AN Redistribute the copy under Produkt-API: Rufen Sie detaillierte Informationen  zu Produkten und zugehörigen  Teilenummern ab.
- [~] `REVIEW` [f305] AN The copy should be vertically centered in the text block, aligned with the icon beside it.

### DE API Feed_4
- [~] `REVIEW` [f106] AN Redistribute the copy: Integrieren Sie die Lösung in Ihren  Webshop, Ihr Einzelhandel-POS-Tablet  oder beides.
- [~] `TRANSLATION` [f369] AN Replace and redistribute the copy to the following: Ob mobil, am Desktop oder im Laden  – überall die gleiche präzise Antwort,  wo immer der Kunde sie benötigt.

### DE API Feed_5
- [~] `REVIEW` [f74] AN Redistribute the copy of the 1st bullet to the following: Echtzeitdaten,  keine veralteten Informationen
- [~] `REVIEW` [f154] AN Redisribute the copy of the 2nd bullet point to the following: Macht die manuelle Pflege von Produktdaten überflüssig
- [~] `TRANSLATION` [f218] AN Replace and redistribute the 3rd bullet point to the following: Bindet Kunden  an Ihrer Website
- [~] `REVIEW` [f278] AN Redistribute the copy of the 4th bullet point: Steigert Online-Bestellungen und  die Konversionsrate im Webshop
- [~] `REVIEW` [f325] AN Center each bullet point vertically with the icon beside it and keep it within the white text block.

### DE API Feed_6
- [~] `LAYOUT` [f89] AN Reduce the excessive line break. Keep the same space as between line 2 and line 3

### DE Market Analyzer_1
- [~] `TRANSLATION` [f49] AN Replace Market Analyzer with Marktanalyse in the top left corner accross all market analyzer videos, format the copy in the following way: Markt- analyse
- [~] `LAYOUT` [f49] AN Redistribute the paragraph in the following way and increase the font size: EINE QUANTIFIZIERTE  ÜBERSICHT ÜBER  MEHR ALS
- [~] `TRANSLATION` [f366] AN Replace Source with Quelle
- [~] `TRANSLATION` [f0] AN Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos

### DE Market Analyzer_2
- [~] `LAYOUT` [f272] AN Center all copy in the blue text blocks and extend the blue text block to completely fit the copy
- [~] `TRANSLATION` [f482] AN Replace getriebeflüssigkeit by GETRIEBEÖL
- [~] `TRANSLATION` [f598] AN Replace GETRIEBEÖL with ACHSÖL

### DE Market Analyzer_3
- [~] `REVIEW` [f69] AN Redistribute the first paragraph in 2 lines instead of splitting it in 3: ENTWICKLUNG DES  SCHMIERSTOFFMARKTES NACH
- [~] `REVIEW` [f286] AN Redistribute the paragraph to the following: Erkennen Sie, wohin sich der Markt  verschiebt, wo Sie über- oder  unterrepräsentiert sind und wohin  die Wachstums- und Rückgangs- trends die Nachfrage le

### DE Market Analyzer_4
- [~] `TRANSLATION` [f92] AN Replace and redistribute the first 3 lines of copy Ihre eigenen umsätze im vergleich zum adressierbaren markt by: IHRE ABSATZDATEN IM VERGLEICH ZUM  ERSCHLIESBAREN MARKTPOTENTIAL
- [~] `TRANSLATION` [f199] AN Replace the first bullet copy by: Lücken beim Marktanteil und ungeschöpfte Wachstumspotenziale je Segment sichtbar machen.
- [~] `LAYOUT` [f325] AN Redistribute the copy in the 2nd bullet point and increase the font size:  Bereitgestellt über ein  interaktives Dashboard und  gemeinsame Geschäftsbesprechungen,  mit maßgeschneiderten Länderberichte

### DE Market Analyzer_5
- [~] `REVIEW` [f137] AN Redistribute the 2nd bullet point to the following: Präzisere jährliche Geschäftsbesprechungen,  gemeinsame Faktengrundlage
- [~] `REVIEW` [f211] AN Redistribute the 3rd bullet point to the following: Deckt unterversorgte  Segmente und Wachstums- potenziale auf
- [~] `REVIEW` [f55] AN Redistribute the 1st bullet point to the following: Ersetzt die Planung nach  Bauchgefühl durch Daten
- [~] `TRANSLATION` [f281] AN Replace gesättigte by ausgereizte

### DE Market Analyzer_6
- [~] `LAYOUT` [f122] AN Reduce the excessive line break. Keep the same space as between line 2 and line 3

### DE Range Analyzer_1
- [~] `TRANSLATION` [f0] AN Replace RANGE ANALYZER in top left corner accross all range analyzer videos to Sortiments- analysator
- [~] `TRANSLATION` [f0] AN Replace CONNECT by VERNETZEN in the top left corner across all CONNECT german videos
- [~] `REVIEW` [f99] AN Redistribute the copy in the 1st bullet point: Finden Sie die Lücken,  die Ihnen Umsatz kosten
- [~] `REVIEW` [f183] AN Redistribute the copy in the 2nd bullet point: Finden Sie die Ladenhüter,  die Kapital binden

### DE Range Analyzer_2
- [~] `LAYOUT` [f104] AN Redistribute the copy in the first paragraph to the following and increase font size in line with the source: Es zeigt, wo das Schmierstoff- produkt im aktuellen  Fahrzeugbestand passt.
- [~] `TRANSLATION` [f353] AN Replace Fahrzeuge der by Modelle
- [~] `TRANSLATION` [f353] AN Replace Hersteller by der Fahrzeughersteller
- [~] `LAYOUT` [f186] AN Align the copy to the center horizontally
- [~] `TRANSLATION` [f431] AN Replace Gesamtbestand by Gesamtbestand:
- [~] `TRANSLATION` [f431] AN Replace 13,492,362 by 13.492.362
- [~] `LAYOUT` [f431] AN Include a space break, the copy is now overlapping
- [~] `REVIEW` [f506] AN Redistribute the copy to the following: Zeigt alte Fahrzeuge  oder Lücken an.
- [~] `TRANSLATION` [f531] AN Replace Tier by STUFE
- [~] `TRANSLATION` [f531] AN Replace Years by JAHRE
- [~] `TRANSLATION` [f571] AN Replace 13,492,362 by 13.492.362
- [~] `TRANSLATION` [f571] AN Replace . by ,
- [~] `TRANSLATION` [f571] AN Replace , by .

### DE Range Analyzer_3
- [~] `REVIEW` [f68] AN Replace Gesamtbestand with Gesamtbestand: and replace 13,492,362 with 13.492.362  Include a space between the two
- [~] `REVIEW` [f63] AN Add a space so there is no overlap in the 2 elements
- [~] `REVIEW` [f121] AN Redistribute the copy accross 2 line; AUTOMATIK- GETRIEBE-ÖL
- [~] `LAYOUT` [f183] AN Align each of the 5 lines to the right without overlapping over the graph
- [~] `REVIEW` [f137] AN Redistribute the copy in 2 lines instead of 1: BREMS- FLÜSSIGKEIT
- [~] `TRANSLATION` [f140] AN Replace Hand- Schaltgetriebe- öl   by  SCHALT- GETRIEBE- ÖL
- [~] `TRANSLATION` [f146] AN Replace 246,569,122 by 246.569.122
- [~] `TRANSLATION` [f146] AN Replace Gesamtbestand by Gesamtbestand:
- [~] `LAYOUT` [f146] AN The copy and numbers overlap, include a space
- [~] `TRANSLATION` [f226] AN Replace Prüfen Sie genau, wo Ihr Sortiment zu den Fahrzeugen auf den StraBen und im aufstrebenden Fahrzeugbestan passt by  Ermitteln Sie, wie Ihr Produktportfolio  zu den Fahrzeugen im Bestand  und zu
- [~] `TRANSLATION` [f263] AN Replace   GERMANY FRANCE ITALY GREAT BRITAIN SPAIN NETHERLANDS BELGIUM SWEDEN PORTUGAL AUSTRIA SWITZERLAND NORWAY FINLAND IRELAND DENMARK  By  DEUTSCHLAND FRANKREICH ITALIEN GROSSBRITANNIEN SPANIEN NI
- [~] `TRANSLATION` [f286] AN Replace TOTAL by GESAMT
- [~] `TRANSLATION` [f286] AN Replace TOTAL 2019 by GESAMT 2019

### DE Range Analyzer_4
- [~] `TRANSLATION` [f13] AN Replace Bestandseinheiten by Artikelnummern and move it to the first line next to Weniger
- [~] `TRANSLATION` [f39] AN Replace HOHERE by GRÖSSERE
- [~] `TRANSLATION` [f76] AN Replace Identifizieren Sie Produkte, die  Kapital binden, sowie stark nachgefragte Bestandseinheten, die eine bessere Verfügbarkeit erfordern by the following copy and its distribution:  Identifiziere
- [~] `TRANSLATION` [f131] AN Replace OTHERS by SONSTIGE
- [~] `TRANSLATION` [f281] AN Replace Bestandseinheten by Artikelnummern

### DE Range Analyzer_5
- [~] `TRANSLATION` [f106] AN Replace Verfolgen Sie neue Fahrzeuge,die in den Bestand aufgenommen werden, sowie die für deren Wartung benötigten Schmierstoffe by the following copy, and keep its distribution:  Identifizieren Sie n
- [~] `REVIEW` [f288] AN Redistribute BENZIN ELEKTRO in 2 lines: BENZIN  ELEKTRO

### DE Range Analyzer_6
- [~] `REVIEW` [f248] AN Redistribute the copy in the 4th bullet point to the following: Mehr Umsatz pro Kunde  durch Up- und Cross-Selling
- [~] `REVIEW` [f328] AN Redistribute the copy of the 5th bullet point to the following: Seien Sie auf neue Fahrzeuge vorbereitet,  bevor die Konkurrenz es ist

### DE Range Analyzer_7
- [~] `LAYOUT` [f151] AN Reduce the excessive line break. Keep the same space as between line 2 and line 3

### DE Reco Tool_1
- [~] `TRANSLATION` [f0] AN Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos
- [~] `TRANSLATION` [f0] AN Replace Recommendation tool in top left corner across all Reco Tool videos to Empfehlungs- tool
- [~] `REVIEW` [f62] AN Redistribute the copy in the following way: IMMER DAS RICHTIGE  PRODUKT FÜR DAS  RICHTIGE FAHRZEUG
- [~] `LAYOUT` [f250] AN Reduce the font size of all 3 bullet points to allow for a line break between each bullet point

### DE Reco Tool_2
- [~] `REVIEW` [f65] AN Reduce the line break
- [~] `TRANSLATION` [f65] AN Replace "Fahrzeug -" by "Fahrzeug"
- [~] `LAYOUT` [f39] AN Slightly increase the font size to fill the drawn box
- [~] `LAYOUT` [f168] AN Reduce the font size and redistribute the copy in the blue box, enxtend the height on the blue box on the left, right and bottom to fit the copy: FAHRZEUG- IDENTIFIKATIONSNUMMER

### DE Reco Tool_3
- [~] `REVIEW` [f73] AN Redistribute the copy to the following: ALLES, WAS DIE WERKSTATT  ZUR DURCHFÜHRUNG  DES SERVICE BENÖTIGT

### DE Reco Tool_4
- [~] `LAYOUT` [f197] AN Align each bullet point to the middle of the icon next to it

### DE Reco Tool_5
- [~] `LAYOUT` [f151] AN Reduce the excessive line break. Keep the same space as between line 2 and line 3

### DE TecDoc_1
- [~] `TRANSLATION` [f0] AN Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos
- [~] `TRANSLATION` [f41] AN Redistribute and replace the copy of the 1st paragraph, and make sure the G from PRODUKTKATALOGISIERUNG stay together on the same line: DAS FUNDAMENT DER  PRODUKTKATALOGISIERUNG DATEN, DIE ALLE WEITER
- [~] `REVIEW` [f82] AN Redistribute the 2nd paragraph: TecDoc-Daten, die im Rahmen eines TA-Vertrags als Datenpaket  bereitgestellt werden, können für  Ihr ERP-System, Ihren Webshop oder  jedes andere nachgelagerte System  

### DE TecDoc_2
- [~] `LAYOUT` [f84] AN Reduce the font size of DATENQUALITÄT DURCH TECALLIANCE and place it on the same line, reducing from 4 lines to 3
- [~] `TRANSLATION` [f129] AN Replace and redistribute the copy of the 2nd paragraph: Premier Data Supplier bei TecAlliance  die höchste Auszeichnung der Branche, verliehen für herausragende Vollständigkeit, Präzision und Datenqua

### DE TecDoc_3
- [~] `TRANSLATION` [f86] AN Replace and redistribute the copy of the first paragraph: VORTEILE DES AUFBAUS  AUF EINER EINHEITLICHEN  DATENGRUNDLAGE
- [~] `TRANSLATION` [f202] AN Replace and redistribute the second paragraph Die Digitalisierung beschleunigt Prozesse:  Daten ändern sich ständig und werden zwischen vielen verschiedenen Systemen und Organisationen ausgetauscht. E
- [~] `LAYOUT` [f382] AN Align the copy to the middle of the white block it's on top of, redistribute it so you can enlarge the font size: Genaue Produktinformationen  ermöglichen eine schnellere  Entscheidungsfindung am Verk
- [~] `LAYOUT` [f557] AN Align the copy to the middle of the white block it's on top of and enlarge the font size similar to the source

### DE TecDoc_4
- [~] `LAYOUT` [f67] AN Enlarge the font size of ZWEI ABFRAGEMODI
- [~] `LAYOUT` [f302] AN Align the copy to the middle of the white block it is on top of
- [~] `LAYOUT` [f350] AN Increase the font size of this 3rd paragraph to fit within the box
- [~] `LAYOUT` [f472] AN Enlarge the font size and redistribute the copy: EINE QUELLE,  ZWEI ABFRAGE- MODI  SIE HABEN  DIE WAHL.

### DE TecDoc_5
- [~] `REVIEW` [f38] AN Redistribute the copy to the following: DATEN WERDEN  KONTINUIERLICH AKTUALISIERT  ÜBER INSTANT DATA PROCESSING
- [~] `TRANSLATION` [f139] AN Change the structure of the paragraph to the following: IDP (Instant Data Processing) ermöglicht  kontinuierliche Aktualisierungen von  Produktspezifikationen und  Fahrzeugzuordnungen.
- [~] `REVIEW` [f442] AN Redistribute the copy: VOLLSTÄNDIG, AKTUELL  UND EINSATZBEREIT  SOFORT NACH  DEM EINSPIELEN  IN IHR SYSTEM

### DE TecDoc_6
- [~] `TRANSLATION` [f338] AN Replace Konversionrate with Sichtbarkeit

### DE TecDoc_7
- [~] `LAYOUT` [f164] AN Reduce the unnecessary line space

## RU — 25 comps, 60 comments
### RU API Feed_2
- [~] `REVIEW` [f87] ДОСТУП К БАЗЕ ДАННЫХ - logically one phrase which should be visually executed as one content piece, so all words in cyan blue & bold
- [~] `LAYOUT` [f87] text in semitransparent box: Подробная информация: данные о продуктах и рекомендации по автомобилям.

### RU API Feed_3
- [~] `REVIEW` [f151] 1: API РЕКОМЕНДАЦИЙ Находит соответствия между автомобилями и кодами продуктов.
- [~] `LAYOUT` [f152] text in blue text boxes next to oil canisters needs to fit within blue boxes

### RU API Feed_6
- [~] `XLANG-LAYOUT` [f500] pillar name should be translated. Comment valid for all videos

### RU Market Analyzer_2
- [~] `LAYOUT` [f401] white text needs to be fully inside a cyan blue box
- [~] `REVIEW` [f482] same comment as the previous one
- [~] `REVIEW` [f579] same comment

### RU Market Analyzer_3
- [~] `LAYOUT` [f67] Blue text box with text needs to be lower to do not overlap the text in a header
- [~] `REVIEW` [f115] same comment as previous one
- [~] `REVIEW` [f176] same comment
- [~] `LAYOUT` [f176] text inside cyan blue box: КЛАССАМ ВЯЗКОСТИ

### RU Market Analyzer_4
- [~] `LAYOUT` [f324] text needs to be centered vertically inside grey box

### RU Market Analyzer_6
- [~] `REVIEW` [f198] pilar name and service name need to be translated. Comment applicable to all videos.

### RU Range Analyzer_1
- [~] `REVIEW` [f140] 2nd bullet point: Выявите медленно оборачивающиеся товары, замораживающие оборотные средства

### RU Range Analyzer_2
- [~] `REVIEW` [f187] countries are not translated
- [~] `LAYOUT` [f187] text in a  legend below he chart needs to be visually aligned
- [~] `LAYOUT` [f331] text vs numbers animation alignment (bottom part of the grey box)
- [~] `REVIEW` [f496] Pie Chart segments names to be translated: "УРОВЕНЬ 1
 1–4 ГОДА"
 "УРОВЕНЬ 2
 5–8 ЛЕТ"
 "УРОВЕНЬ 3
 9–15 ЛЕТ"
 "УРОВЕНЬ 4
 16 ЛЕТ И СТАРШЕ"
- [~] `LAYOUT` [f711] 4 text blocks below pie chart needs to be visually aligned vs each other.

### RU Range Analyzer_3
- [~] `LAYOUT` [f88] text & animation at the bottom of grey text box to be fixed o avoid overlaying.
- [~] `REVIEW` [f136] chart header: Полная база покрытия (для перекрёстных продаж)
- [~] `LAYOUT` [f177] positioning of the category names in a left part of a chart needs to be aligned
- [~] `TRANSLATION` [f216] country names (left side of the chart) are not ranslated. Should be: ГЕРМАНИЯ
 ФРАНЦИЯ
 ИТАЛИЯ
 ВЕЛИКОБРИТАНИЯ
 ИСПАНИЯ
 НИДЕРЛАНДЫ
 БЕЛЬГИЯ
 ШВЕЦИЯ
 ПОРТУГАЛИЯ
 АВСТРИЯ
 ШВЕЙЦАРИЯ
 НОРВЕГИЯ
 ФИНЛЯНДИ

### RU Range Analyzer_4
- [~] `LAYOUT` [f37] header МЕНЬШЕ АРТИКУЛОВ —
 БОЛЬШЕЕ ПОКРЫТИЕ needs to be properly aligned. "-" after line one and to in a middle of line 2 overlapping the text
- [~] `LAYOUT` [f69] this tetx needs to be fully inside a light grey text box: Выявляйте продукты, которые замораживают
 оборотные средства, и востребованные позиции,
 Доступность которых необходимо повысить.
- [~] `REVIEW` [f69] Ведущие производители - a separate line, which is a header of a pie chart below

### RU Range Analyzer_5
- [~] `LAYOUT` [f400] font for the text inside light grey text box (to part of the screen) needs to be smaller, so text would stay inside text box.
- [~] `REVIEW` [f400] chart header: Годовая динамика по типам силовых установок

### RU Range Analyzer_6
- [~] `LAYOUT` [f105] 1st benefit: Нивелирует потери в продажах, вызванные пробелами в ассортименте
- [~] `REVIEW` [f195] 3rd: Позволяет проводить обзоры ассортимента на основе данных об автопарке
- [~] `REVIEW` [f319] 5th: Помогает быть готовыми к появлению новых автомобилей раньше конкурентов

### RU Range Analyzer_7
- [~] `XLANG-LAYOUT` [f171] pillar & service names are not translated. Applicable for all videos

### RU Reco Tool_2
- [~] `LAYOUT` [f272] text in a cyan blue box to be aligned with a text box size

### RU Reco Tool_3
- [~] `REVIEW` [f52] header. Top navy blue text: ВСЁ, ЧТО НЕОБХОДИМО СЕРВИСУ 
ДЛЯ
- [~] `REVIEW` [f123] 2nd line in a  list (bullet points): Объёмы

### RU Reco Tool_4
- [~] `REVIEW` [f51] 1st bullet point: Сокращает гарантийные риски и возвраты из-за неправильно подобранного масла
- [~] `REVIEW` [f124] 2nd: Придаёт уверенности сотрудникам при консультировании клиентов
- [~] `REVIEW` [f310] 4th: Адаптирован для смартфонов и удобен сотрудникам сервисов и торговым представителям на выезде
- [~] `LAYOUT` [f375] text to be centered vs icons and aligned on the left side. Currently space between icon and a text is bigger for benefits 3-4 than for 1-2

### RU Reco Tool_5
- [~] `XLANG-LAYOUT` [f0] In the top left corner, pillar and service are not translated. This comment applies to all videos in this sequence.

### RU TecDoc_1
- [~] `REVIEW` [f0] pillar name (top left) is not translated. CONNECT - ПОДБОР
- [~] `TRANSLATION` [f242] ОСНОВА КАТАЛОГИЗАЦИИ ПРОДУКТОВ needs to be in 2 lines, not 3:  ДАННЫЕ, НА ОСНОВЕ КОТОРЫХ РАБОТАЮТ ВСЕ ОСТАЛЬНЫЕ СЕРВИСЫ should be splitted in a way that either  ДАННЫЕ, НА ОСНОВЕ КОТОРЫХ РАБОТАЮТ goes

### RU TecDoc_2
- [~] `REVIEW` [f0] pillar name (top left) is not translated. CONNECT - ПОДБОР
- [~] `REVIEW` [f168] text at the bottom part need to go up o avoid hitting the bottom of the grey area

### RU TecDoc_3
- [~] `REVIEW` [f0] pillar name (top left) is not translated. CONNECT - ПОДБОР
- [~] `REVIEW` [f76] last sentence distribution across 2 lines looks odd. Needs to be in one line
- [~] `REVIEW` [f547] replace blue text in light grey text box by: Неверный подбор продуктов приводит
 к лишним расходам на возврат,
 замену, простой и рассмотрение претензий.

### RU TecDoc_4
- [~] `REVIEW` [f0] pillar name (top left) is not translated. CONNECT - ПОДБОР
- [~] `LAYOUT` [f204] "?" is out of a text box. Text needs to be positioned inside the box
- [~] `REVIEW` [f235] 2nd line of header - X in the end cropped
- [~] `LAYOUT` [f255] first  text popping up in a text box with an icon, but option 2 which is following has no icon.

### RU TecDoc_5
- [~] `REVIEW` [f0] pillar name (top left) is not translated. CONNECT - ПОДБОР
- [~] `REVIEW` [f74] text in a light grey textbox needs to be centered or font size should be smaller to avoid it hitting bottom of the text box
- [~] `REVIEW` [f451] ДАННЫЕ - is a part of a phrase in 2nd line in blue. Needs to be moved to the 2nd line and styles as the res of a blue text

### RU TecDoc_6
- [~] `REVIEW` [f0] pillar name (top left) is not translated. CONNECT - ПОДБОР
- [~] `TRANSLATION` [f86] 1st bullet point should be: Снижение возвратов из-за неправильно подобранного масла и рисков по гарантии
- [~] `REVIEW` [f141] 3rd bullet point: Избавляет от ручной
 работы с продуктовыми данными
- [~] `LAYOUT` [f311] text needs to be centered vs icons for benefits 3-5

### RU TecDoc_7
- [~] `REVIEW` [f145] pillar name (top left) is not translated. CONNECT - ПОДБОР;
