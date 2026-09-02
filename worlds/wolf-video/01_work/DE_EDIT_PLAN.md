# DE CONNECT — copy/redistribution edit plan

11 layer edits derived from the reviewers' own text, 36 already match, 1 could not be pinned to a layer, 5 are baked art, 41 carry no quotable copy.

> The reviewers typed the copy WITH the line breaks they want, so these are deterministic edits, not layout judgement. `sim` is how much of the wording the target layer already shares - a re-break scores high, a genuine rewrite lower.

### API Feed_1 @f204  `L10`  **breaks_only**  sim 1.0
- instr: Replace the first bullet and increase the font sizes, follow the following distribution of copy
- **also asks: increase_font** (recorded, applied separately)
- from: `'Produkt- und/oder Fahrzeugkompatibilitätsdaten werden direkt in Ihr ERP-System übertragen und/oder Ihren Webshop.'`
- to:   `'Produkt- und/oder\rFahrzeugkompatibilitätsdaten werden\rdirekt in Ihr ERP-System übertragen\rund/oder Ihren Webshop.'`

### API Feed_1 @f204  `L8`  **breaks_only**  sim 1.0
- instr: Redistribute the copy in the 3rd bullet
- from: `'Keine E-Commerce- Konversionsverluste durch veraltete Inhalte.'`
- to:   `'Keine E-Commerce-\rKonversionsverluste durch\rveraltete Inhalte.'`

### API Feed_4 @f369  `L8`  **words_changed**  sim 1.0
- instr: Replace and redistribute the copy to the following
- NB drawing points at L11, text match says L8
- from: `'Ob mobil, am Desktop oder im Laden  - überall die gleiche präzise Antwort,  wo immer der Kunde sie benötigt.'`
- to:   `'Ob mobil, am Desktop oder im Laden\r– überall die gleiche präzise Antwort,\rwo immer der Kunde sie benötigt.'`
  - WORDS replace: '-' -> '–'

### Market Analyzer_4 @f92  `L13`  **words_changed**  sim 0.836
- instr: Replace and redistribute the first 3 lines of copy Ihre eigenen umsätze im vergleich zum adressierbaren markt by
- from: `'IM VERGLEICH ZUM \rERSCHLIESSBAREN MARKTPOTENTIAL'`
- to:   `'IHRE ABSATZDATEN\rIM VERGLEICH ZUM\rERSCHLIESSBAREN MARKTPOTENTIAL'`
  - WORDS insert: '' -> 'IHRE ABSATZDATEN'

### Range Analyzer_3 @f226  `L7`  **words_changed**  sim 1.0
- instr: Replace Prüfen Sie genau, wo Ihr Sortiment zu den Fahrzeugen auf den StraBen und im aufstrebenden Fahrzeugbestan passt b
- from: `'Ermitteln Sie, wie Ihr Produktportfolio  zu den Fahrzeugen im Bestand  und zum zukünftig wachsenden  Fahrzeugpark passt.'`
- to:   `'Ermitteln Sie, wie Ihr Produktportfolio\rzu den Fahrzeugen im Bestand\rund zum zukünftig wachsenden\rFahrzeugpark passt.'`

### Reco Tool_3 @f73  `L5`  **words_changed**  sim 0.755
- instr: Redistribute the copy to the following
- from: `'zur Durchführung\rdes Service benötigt'`
- to:   `'ALLES, WAS DIE WERKSTATT\rZUR DURCHFÜHRUNG\rDES SERVICE BENÖTIGT'`
  - WORDS replace: 'zur Durchführung des Service benötigt' -> 'ALLES, WAS DIE WERKSTATT ZUR DURCHFÜHRUNG DES SERVICE BENÖTIGT'

### TecDoc_1 @f41  `L5`  **words_changed**  sim 1.0
- instr: Redistribute and replace the copy of the 1st paragraph, and make sure the G from PRODUKTKATALOGISIERUNG stay together on
- from: `'Das Fundament der  Produktkatalogisierung Daten, die alle weiteren  Prozesse antreiben'`
- to:   `'DAS FUNDAMENT DER\rPRODUKTKATALOGISIERUNG\rDATEN, DIE ALLE WEITEREN\rPROZESSE ANTREIBEN'`
  - WORDS replace: 'Das Fundament der Produktkatalogisierung Daten, die alle weiteren Prozesse antreiben' -> 'DAS FUNDAMENT DER PRODUKTKATALOGISIERUNG DATEN, DIE ALLE WEITEREN PROZESSE ANTREIBEN'

### TecDoc_3 @f86  `L6`  **words_changed**  sim 0.784
- instr: Replace and redistribute the copy of the first paragraph
- from: `'AUF EINER EINHEITLICHEN \rDATENGRUNDLAGE'`
- to:   `'VORTEILE DES AUFBAUS\rAUF EINER EINHEITLICHEN\rDATENGRUNDLAGE'`
  - WORDS insert: '' -> 'VORTEILE DES AUFBAUS'

### TecDoc_4 @f472  `L18`  **words_changed**  sim 0.759
- instr: Enlarge the font size and redistribute the copy
- **also asks: increase_font** (recorded, applied separately)
- from: `'Eine Quelle,\rzwei Abfrage-\rmodi'`
- to:   `'EINE QUELLE,\rZWEI ABFRAGE-\rMODI\rSIE HABEN\rDIE WAHL.'`
  - WORDS replace: 'Eine Quelle, zwei Abfrage- modi' -> 'EINE QUELLE, ZWEI ABFRAGE- MODI SIE HABEN DIE WAHL.'

### TecDoc_5 @f38  `L4`  **words_changed**  sim 0.734
- instr: Redistribute the copy to the following
- from: `'DATEN WERDEN\rKONTINUIERLICH AKTUALISIERT'`
- to:   `'DATEN WERDEN\rKONTINUIERLICH AKTUALISIERT\rÜBER INSTANT DATA\rPROCESSING'`
  - WORDS insert: '' -> 'ÜBER INSTANT DATA PROCESSING'

### TecDoc_5 @f442  `L12`  **words_changed**  sim 0.678
- instr: Redistribute the copy
- NB drawing points at L11, text match says L12
- from: `'SOFORT NACH\rDEM EINSPIELEN\rIN IHR SYSTEM'`
- to:   `'VOLLSTÄNDIG, AKTUELL\rUND EINSATZBEREIT\rSOFORT NACH\rDEM EINSPIELEN\rIN IHR SYSTEM'`
  - WORDS insert: '' -> 'VOLLSTÄNDIG, AKTUELL UND EINSATZBEREIT'

## Not pinned to a layer — need the frame

- Range Analyzer_3 @f68 best sim 0.27 (L5) <- Gesamtbestand: and replace 13,492,362 with 13.492.362Include a space 

## Case-only differences — reported, NOT applied

> These layers carry AE All-Caps styling, so stored case is invisible; and a reviewer's capitalisation inside a sentence is prose, not direction. Applying them would lower-case chips that render in caps.

- Market Analyzer_1 @f49 `L12`: 'Eine quantifizierte \rÜbersicht über \rmehr als' -> 'EINE QUANTIFIZIERTE\rÜBERSICHT ÜBER\rMEHR ALS'
- Reco Tool_1 @f62 `L6`: 'Immer das richtige \rProdukt für das \rrichtige Fahrzeug' -> 'IMMER DAS RICHTIGE\rPRODUKT FÜR DAS\rRICHTIGE FAHRZEUG'
- Reco Tool_2 @f168 `L33`: 'Fahrzeug-\rIdentifikationsnummer' -> 'FAHRZEUG-\rIDENTIFIKATIONSNUMMER'

## Top-left header — totem menu decides, NOT applied here

> The totem menu is the naming authority on this project and these headers currently pass 40/40 against it. Changing one because a comment asks is Thomas's decision, not an inference.

- API Feed_1 @f0: Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos
- API Feed_1 @f38: Replace the copy in the top left corner API FEED INTEGRATION with the German translation, do this for all API 
- Market Analyzer_1 @f0: Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos
- Market Analyzer_1 @f49: Replace Market Analyzer with Marktanalyse in the top left corner accross all market analyzer videos, format th
- Range Analyzer_1 @f0: Replace CONNECT by VERNETZEN in the top left corner across all CONNECT german videos
- Range Analyzer_1 @f0: Replace RANGE ANALYZER in top left corner accross all range analyzer videos to Sortiments- analysator
- Reco Tool_1 @f0: Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos
- Reco Tool_1 @f0: Replace Recommendation tool in top left corner across all Reco Tool videos to Empfehlungs- tool
- TecDoc_1 @f0: Replace CONNECT by VERNETZEN in the top left corner only across all CONNECT german videos

## Baked art — Wolf's side, not fixable here

- Range Analyzer_2 @f531: Replace Tier by STUFE
- Range Analyzer_2 @f531: Replace Years by JAHRE
- Range Analyzer_3 @f286: Replace TOTAL 2019 by GESAMT 2019
- Range Analyzer_3 @f286: Replace TOTAL by GESAMT
- Range Analyzer_4 @f131: Replace OTHERS by SONSTIGE

