---
title: Een eigen AI-besturingssysteem bouwen
slug: een-eigen-ai-besturingssysteem-bouwen
date: 2026-06-01
language: nl-BE
author: Thomas Cortebeeck
source_credit:
  name: Nate Herk
  framework: "The Four Cs of an AI OS™ & The Three Ms of AI™"
  url: https://youtu.be/bCljOfCH8Ms
diagrams:
  - ./diagrams/four-cs-toren.excalidraw
  - ./diagrams/drie-ms-kader.excalidraw
  - ./diagrams/productiviteits-dip.excalidraw
  - ./diagrams/mijn-aios-kaart.excalidraw
estimated_words: 4000
---

# Een eigen AI-besturingssysteem bouwen

Een paar weken geleden viel ik in een konijnenhol dat ik niet meer ben uit gekropen. Het begon bij [de YouTube video van Nate Herk](https://youtu.be/bCljOfCH8Ms), waarin hij twee kaders uitlegt die hij gebruikt om met AI te bouwen: De Vier C's van een AI OS™ en De Drie M's van AI™. Twee namen die op het eerste zicht klinken als zoveel andere productiviteitsframeworks online. Het verschil zat in waar hij ze tegenaan zette. Niet "AI als tool naast je werk". Wel AI als de laag bovenop alles wat je toch al doet.

Dat klikte bij mij omdat ik er al jaren mee bezig ben zonder de woorden ervoor te hebben. Bij Streamz zit ik vijf jaar diep in dbt, AWS en sinds vorig jaar in Copilot Studio en agentic workflows. Op zaterdagen bouw ik aan KidsNovel, mijn AI-prentenboeken project. Tussendoor lever ik websites op voor Belgische KMO's via AI Web Atelier. In al die contexten gebruik ik dezelfde tools, dezelfde modellen en grotendeels dezelfde reflexen. Wat ik nooit gedaan heb is daar een naam op plakken en het als een systeem behandelen.

Dat is wat dit stuk probeert te doen. Niet zijn video hervertellen, want die kan je zelf bekijken. Wel zijn kader pakken, er mijn eigen praktijk tegenaan houden en kijken wat blijft staan. We beginnen bovenaan, bij De Drie M's, want dat is het stuk dat het meest in je hoofd zit voor het ooit in je laptop kruipt.

## De Drie M's, kort uitgelegd

De Drie M's zijn Mindset, Methode en Machine. Nate Herk gebruikt ze als een soort volgorde van vragen die je jezelf stelt voor je überhaupt een tool opent. Ik vind het kader nuttig omdat het de meeste fouten die ik vroeger maakte verklaart. Ik begon altijd bij de machine, bij het tooltje, bij de prompt. Pas veel later kwam de vraag of het hele ding wel klopte. De volgorde omdraaien helpt.

**Mindset.** Dit is de default-shift. Vroeger keek ik naar een vervelende taak en dacht ik: oké, ik zet er een uurtje voor opzij. Nu is de eerste vraag automatisch: hoeveel hiervan kan AI doen, ook al is het maar dertig procent. Vorige week kreeg ik bij Streamz de vraag om bijna tweehonderd tracking links te updaten in een oude campagne export. Een jaar geleden had ik die zelf zitten klikken. Nu was het een prompt van vijf minuten, een CSV in en een CSV terug uit. De taak was niet weg, maar mijn rol veranderde van uitvoerder naar reviewer. Die shift in eerste reflex is de hele M.

**Methode.** Dit is de vraag wat het automatiseerbaar percentage is van een taak en wat je doet met de rest. Niet elke taak gaat naar honderd procent en sommige zitten eerlijk gezegd op nul. Maar zelfs die nul zegt iets, want dan weet je dat dat het stuk werk is waar jij nog het verschil maakt. Concreet voorbeeld: mijn wekelijkse outreach naar Belgische KMO's voor AI Web Atelier. Het schrijven van de eerste versie van een mail zit op zeventig procent, het personaliseren op basis van hun bestaande website zit op dertig en het uiteindelijke verzendmoment en de follow-up blijven volledig bij mij. Door dat expliciet te scoren weet ik waar mijn tijd echt nodig is.

**Machine.** Dit is de feitelijke technische laag, het deel waar de meeste blogposts over AI beginnen en eindigen. Bij mij draait dat momenteel rond Claude Code en een lokale `aios/` repo die ik gekloond heb van Nate Herk's AIS-OS starter kit, op dit moment aangesloten op mijn persoonlijke ClickUp en mijn persoonlijke Google Workspace, met Notion en Monday.com bij Streamz en mijn KidsNovel-Supabase in de wachtrij. De machine is het deel dat het minst belangrijk klinkt en het meest tijd vraagt. Ironisch genoeg ook het deel dat het snelst verandert. Een setup die vandaag glanst is binnen drie maanden weer aan herziening toe, dus ik probeer er bewust niet teveel waarde aan te hechten.

De Drie M's geven je de bril om naar je werk te kijken. De Vier C's geven je de architectuur om er iets bovenop te bouwen.

## De Vier C's, met de toren

De Vier C's zijn Context, Connections, Capabilities en Cadence. Het beeld dat bij mij blijft hangen is dat van een toren met vier verdiepingen. Elke verdieping staat letterlijk op de C eronder. Zonder C1 valt C2. Zonder C2 valt C3. Zonder C3 draait C4 in het luchtledige. Dat klinkt streng en dat is het ook, want elke keer dat ik een AI-systeem zag misgaan was er een verdieping overgeslagen.

![De Vier C's als toren](./diagrams/four-cs-toren.excalidraw)

**C1, Context.** Dit is alles wat het systeem weet over jou en je business voor je überhaupt een vraag stelt. Niet alleen ruwe data maar interpretatie. Wie zijn we, wat doen we, voor wie, met welke stem, welke producten, welke afspraken, welke klanten en welke lopende dossiers. Bij mij zit dat verspreid over een interne wiki, een brand kit, een "wie zijn we"-document voor AI Web Atelier en sinds kort een centrale `PERSONALITY.md` die ik in elk Claude project drop. De test die ik mezelf opleg is simpel. Open een verse Claude sessie zonder browsing en zonder iets te plakken, en stel de vraag wat je business eigenlijk doet en voor wie. Als het antwoord klinkt als een collega die er een week zit, ben je goed bezig. Klinkt het als een vreemde die je website net heeft opgezocht, dan staat C1 nog niet. Onder C1 zit niets meer. Dit is de grond. Alles wat erboven komt rust hierop en dat is exact waarom dit het saaiste werk is van de hele toren en tegelijk het belangrijkste.

**C2, Connections.** Dit is welke data en welke tools het systeem effectief kan bereiken op het moment dat het ze nodig heeft. MCPs, APIs, CLIs, je calendar, je mail, je task manager, je database, je analytics. Niet de tools die je ooit gekoppeld hebt voor een demo maar de tools waarin je echt elke dag leeft. Voor mij zijn dat momenteel mijn persoonlijke ClickUp via een directe API-koppeling en mijn persoonlijke Google Workspace via een CLI, en daar stopt het voorlopig. De test is hier nog concreter dan bij C1. Stel de vraag wat er morgen op je agenda staat en welke taken overdue zijn, en kijk of het antwoord uit live data komt zonder dat je iets moet kopiëren of plakken. Komt het er vlot uit, dan is C2 in orde. Moet je nog plakken of screenshots maken, dan zit de connectie nog niet vast. Onder C2 zit Context. Zonder die laag weet het systeem wel dat er een vergadering staat, maar niet of die belangrijk is of dat het de wekelijkse stand-up is die je gerust kan skippen.

**C3, Capabilities.** Dit is wat het systeem effectief kan produceren als output. Skills, sub-agents en kleine recepten die een korte zin van jou omzetten in een meerstapsworkflow met een echt artefact aan het einde. Niet "hier is een outline", wel een afgewerkt document, een commit, een mail in concept of een rapport in je drive. Bij mij zit dat in een handvol Claude Code skills voor KidsNovel en AI Web Atelier, plus een paar sub-agents die ik los of in chain kan oproepen. De test loopt zo. Geef één korte instructie, iets als "schrijf het Q3-rapport voor klant X" of "stel de release notes op voor de laatste sprint", en kijk wat er na drie minuten uit de andere kant komt. Is dat een echte file die je nog moet finetunen, dan staat C3 overeind. Is dat een vage opsomming met TODO's erin, dan is het nog een demo. Onder C3 zitten Context en Connections samen. Een skill zonder context produceert generieke prut. Een skill zonder connections kan niets ophalen en niets afleveren. Beide moeten staan.

**C4, Cadence.** Dit is wanneer het systeem uit zichzelf draait. Scheduled tasks, cron, web hooks, ambient triggers, agents die wakker worden bij een event in plaats van bij een prompt van jou. De test is letterlijk fysiek. Doe je laptop dicht, ga een dag iets anders doen en kom terug. Is er in tussentijd iets gebeurd in de buitenwereld waardoor er een artefact in je inbox of in je task manager is geland, dan draait Cadence. Is er niks gebeurd tot je terug aanlogt en het ding manueel start, dan draait het nog niet. Onder C4 zit alles eronder, alle drie tegelijk. Een geplande job zonder context schrijft de verkeerde dingen, zonder connections kan ze niet handelen, zonder capabilities heeft ze geen output. Als één C eronder ontbreekt, draait Cadence in het donker en lever je ruis af in plaats van werk.

Vier verdiepingen, elk fundament onder de volgende. Sla er één over en de toren valt om voor je iets nuttigs gebouwd hebt.

## De productiviteits-dip op weg van C1 naar C4

Wat in de uitleg van de toren niet meekomt is wat het je effectief kost om hem te bouwen. Klimmen van C1 naar C4 voelt op papier als vooruitgang, in de praktijk verlies je eerst tijd. Elke verdieping vraagt opzet, documentatie en een hoop kleine beslissingen die niets opleveren tot de laag erboven erop kan rusten. Dat is geen bijproduct van het kader, dat is de prijs.

![Productiviteits-dip op weg van C1 naar C4](./diagrams/productiviteits-dip.excalidraw)

Mijn eerlijkste voorbeeld zit in de overstap van n8n naar Claude Code als mijn primaire bouwomgeving. In n8n had ik na twee jaar muscle memory opgebouwd: nodes slepen, een webhook plakken, klikken tot het draaide. De eerste twee weken in Claude Code voelden traag. Ik zat te debuggen in plaats van te slepen, ik typte beduidend meer en mijn collega bij Streamz die niet uit een dev-achtergrond komt kon plots niet meer over mijn schouder meekijken zoals vroeger. Op dag drie dacht ik vooral dat ik tijd verloor. Op dag zeven dacht ik dat het toch echt trager ging dan beloofd. Pas ergens in week drie begon het te kantelen.

Dat is exact de val. Dag drie voelt traag, dag zeven voelt nog tragger en precies daar lopen de meeste mensen terug naar het oude. Niet uit gebrek aan discipline maar omdat de kost zichtbaar is en de opbrengst nog niet. Volledig normale reactie trouwens, je hersenen kiezen voor de bekende route.

De inversie die mij erdoor sleurt is deze: de dip is geen bug in je leerproces, het is het bewijs dat je effectief iets nieuws aan het installeren bent boven op iets ouds. Voelt het comfortabel, dan ben je waarschijnlijk gewoon de oude reflexen aan het herhalen met een nieuw etiket erop.

## Verdieping 1 + 2 — Context en Connections, wat ik tot nu toe heb

Tijd om eerlijk te zijn over waar ik vandaag echt sta. Deze sectie is een momentopname van wat C1 Context en C2 Connections op dit moment voor mij betekenen. Niet wat ik graag wil bouwen, niet wat in een keynote zou staan. Wel wat er vandaag effectief in mijn `aios/` repo zit en wat het verschil maakt in mijn dagdagelijkse werk.

Context is bij mij geen abstract begrip. Het zijn een handvol concrete bestanden die ik onderhoud en bij elke verse sessie in Claude laad. De brand kit zit in `brand/PERSONALITY.md` en bevat mijn stem, mijn banned words, mijn doelpubliek en de post-archetypes die ik rouleer op LinkedIn. In `aios/context/` staan drie documenten die het langst gebruikt worden: `about-business.md` legt uit dat ik vandaag drie dingen tegelijk doe, Streamz als dagjob, AI Web Atelier als consultancy en KidsNovel als pre-MVP product. `about-me.md` vat samen wie ik ben en wat mijn voorkeuren zijn. `priorities.md` somt op wat er dit kwartaal echt moet gebeuren. Daarbovenop houd ik in `aios/decisions/log.md` een append-only record bij van elke beslissing die het verdient om over zes maanden teruggevonden te worden. Samen vormen die files het geheugen dat Claude meedraagt over sessies heen.

Connections is veel korter te beschrijven. Vandaag heb ik twee tools effectief aangesloten op mijn AIOS. ClickUp via een directe API-koppeling met een token in `.env` en een eigen reference guide in `references/clickup-api.md`. Google Workspace via de officiële `gws` CLI die in één klap Gmail Calendar Drive Docs Slides en Meet ontsluit. Verder nog niets. Dat is geen typo en geen valse bescheidenheid.

![Mijn AIOS-kaart](./diagrams/mijn-aios-kaart.excalidraw)

De kaart hierboven probeert dat zo plat mogelijk te tonen. In het midden staat mijn AIOS hub. Eromheen drie kringen voor mijn drie werkcontexten: Streamz, KidsNovel en AI Web Atelier. De doorgetrokken lijnen zijn de connecties die vandaag echt werken. De gestreepte lijnen zijn de gaten die ik nog moet overbruggen om het ding compleet te maken.

Lees je de kaart van links naar rechts dan zie je het patroon. De ClickUp-doos en de Google Workspace-doos hangen met volle lijnen aan de hub. Dat is mijn persoonlijke stack en die staat. Streamz hangt grotendeels gestreept aan de kant. De Microsoft kant van mijn dagjob, Outlook Teams SharePoint Monday Copilot, is nog niet aangesloten. KidsNovel zit volledig in een gestreepte cirkel. De Supabase database waar boeken en klanten in zitten praat niet met mijn OS. AI Web Atelier hetzelfde verhaal. Er draait een `local-worker` script dat 's nachts Belgische KMO-leads enriched met website- en Instagram-data en die info wegschrijft naar een database. Dat ding is een eilandje, niet aangesloten op mijn hub.

Toch maakt zelfs deze beperkte set al verschil. Vorige week kreeg ik bij Streamz de vraag van een collega marketing wat exact onze definitie was van een "qualified play", de metric die we gebruiken om engagement op een nieuwe titel te scoren. Een jaar geleden was dat een zoektocht van een kwartier minimum. Eerst dbt-docs openen om te zien hoe de underlying model gebouwd was. Dan een paar oude Slack-threads doorzoeken om de business-logica te reconstrueren. Dan een Loop-pagina vinden waar Faction en ik de definitie hadden afgeklopt in januari. Nu typte ik mijn vraag in Claude, die zocht via `gws drive` mijn eigen Google Drive door naar de notitie die ik na dat januari-overleg in mijn persoonlijke notities had gezet, vond hem binnen dertig seconden en gaf me het juiste antwoord met de link naar het bronbestand erbij. Niet omdat Claude slimmer is dan ik. Wel omdat hij sneller terugvindt wat ik zelf ooit ergens had opgeschreven. Die ene query was misschien tien minuten tijdwinst. Vermenigvuldig dat met de drie tot vier keer per week dat ik iets gelijkaardigs nodig heb en je begint de moot van Connections te voelen.

Maar precies daar wringt het. De grootste pijn van vandaag zit niet in wat al draait. Hij zit in wat nog niet draait. Twee voorbeelden die ik bijna elke dag voel.

KidsNovel. Vandaag wil ik op een willekeurige ochtend weten hoeveel nieuwe boeken er in de afgelopen week gegenereerd zijn, hoeveel betalende klanten erbij gekomen zijn en waar in de funnel mensen afhaken. Mijn flow daarvoor is letterlijk: laptop open, Supabase studio openen in de browser, naar de juiste tabel klikken, een SQL-query schrijven die ik vorige week al eens geschreven heb maar nergens bewaard heb, het resultaat met de hand vergelijken met dat van vorige week en daarna pas in Claude springen om te brainstormen over wat ik eraan ga doen. Als de KidsNovel-Supabase aan mijn AIOS hing, was dezelfde vraag een zin. "Wat is er deze week veranderd op KidsNovel" zou een korte samenvatting opleveren met de cijfers ernaast en idealiter een suggestie van waar mijn aandacht naartoe moet.

AI Web Atelier. Mijn `local-worker` draait nu elke nacht en enriched een batch Belgische SMB-leads met data van hun website en hun Instagram. Het ding werkt prima, het schrijft braaf weg naar zijn eigen database. Maar elke ochtend moet ik dat databaseje manueel openen om te checken wat er overnacht is binnengekomen, welke leads er interessant uitzien en welke ik kan parkeren. Dat manueel openen is precies het stuk dat niet zou mogen bestaan. Als de worker aan mijn AIOS hing, kon mijn ochtend-prompt simpelweg luiden "wat heeft de worker overnacht gevonden en welke drie leads verdienen vandaag mijn aandacht" en kreeg ik daar een echt antwoord op in plaats van een wegklik-routine.

Tussen die twee gaten zit een rode draad. Mijn AIOS draait op brandstof uit ClickUp en uit mijn persoonlijke Google Drive en daar stopt het. Alles wat in een database leeft, zowel KidsNovel als AI Web Atelier, ligt vandaag aan de andere kant van een gestreepte lijn.

Connections is voor mij dus zonder twijfel de zwakste C op dit moment. Context staat redelijk, de drie files in `aios/context/` plus mijn brand kit dragen me ver. Capabilities en Cadence komen straks aan bod. Maar zolang die gestreepte lijnen naar KidsNovel en AI Web Atelier niet doorgetrokken zijn, draait mijn OS in de praktijk op de personal-Google-helft van mijn werk en blijven mijn twee belangrijkste side-projecten eilanden.

## Verdieping 3 — Capabilities als kleine recepten

We zijn aanbeland bij Verdieping 3 van de toren: Capabilities. Capabilities is wat je AIOS effectief kan produceren als output, en skills zijn de manier waarop je dat resultaat predictably krijgt in plaats van eenmalig met geluk. Capabilities staat letterlijk op C1 en C2. Zonder Context schrijft een skill generieke prut en zonder Connections heeft ze niets om mee te werken. Een skill is dus geen wondermiddel maar de bovenste laag van iets waar de twee verdiepingen eronder al moeten staan.

### Skill = klein recept

Een skill is bij mij geen magie en zeker geen automation revolution. Het is een markdown-file genaamd `SKILL.md` met een YAML-frontmatter bovenaan en daaronder een paar stappen die Claude elke keer in dezelfde volgorde volgt. Heel concreet: je hebt iets twee keer gedaan, je stoorde je de tweede keer aan exact dezelfde stap drie en je schrijft die ergernis op in het recept. Volgende keer gaat het sneller omdat je de fix niet meer hoeft te bedenken.

![De Drie M's als kader voor skills](./diagrams/drie-ms-kader.excalidraw)

Waarom de Drie M's hier terugkomen. Mindset bepaalt OF de skill het waard is om te schrijven, want elke skill die je nooit twee keer gaat draaien is verloren tijd. Methode bepaalt HOE je hem opdeelt in stappen die elk apart werken voor je ze aan elkaar plakt. Machine is WAAR hij landt, in mijn geval in de `aios/` repo onder `.claude/skills/`, met een herkenbare naam en een frontmatter die beschrijft wanneer Claude hem moet oproepen.

### Wat ik vandaag heb

Op dit moment draaien er drie skills in mijn AIOS, alle drie meegekomen uit de AIS-OS starter kit van Nate Herk die ik geforked heb. Ik heb er nog geen zelf bijgeschreven en daar wil ik eerlijk over zijn.

`/onboard` is de Day-1 wizard die je doorloopt om je AIOS te vullen met je business-context, je voice samples en je 90-dagen prioriteiten. Ik heb hem precies één keer gedraaid bij de initiële setup. Sindsdien ligt hij stil en dat is correct, want hij is bedoeld om eenmalig je fundamenten te leggen.

`/audit` scoort je AIOS tegen de Vier C's met een top-3 lijstje gaten en een concrete next step per gat. Dit is de skill die ik effectief wekelijks draai, elke vrijdagnamiddag, en die mij het meest scherp houdt op waar mijn toren wankel staat.

`/level-up` is een wekelijks interview dat de Drie M's doorloopt om één nieuwe automatisering te vinden en op te leveren. Dit is de skill die ik vermoedelijk het minst run en het is geen toeval. Elke run betekent één gescaffold artefact dat ik daarna ook echt moet shippen, en daar moet ik ruimte voor inplannen die er niet altijd is.

### Wat ik nog wil schrijven

Drie skills staan al een tijdje op mijn lijst voor AI Web Atelier en alle drie vervangen ze werk dat ik vandaag manueel zit te doen.

**Belgian KvK-lookup**. Trekt KBO-data op via een BTW-nummer en levert NACE-codes, oprichtingsdatum, juridische vorm en zetel terug. Vandaag check ik dat per lead in een browsertab op `kbopub.economie.fgov.be` en plak ik het resultaat in een notitie. Knip-en-plakwerk dat ik elke vrijdag opnieuw doe op de verse batch leads die mijn `local-worker` heeft binnengehaald.

**Dutch cold-email tone-check**. Leest een conceptmail, vergelijkt met `brand/PERSONALITY.md` en vlagt em-dashes, Hollandse register-slips, banned words en zinnen die te marketeering klinken. Vandaag is dat een handmatige read-back voor ik op verzenden druk en ik laat er regelmatig iets door dat er eigenlijk niet hoort.

**Lead enrichment**. Gegeven een Belgische SMB en hun website, vind het Instagram-account, scrape de laatste posts en schat hun digital maturity tegen mijn AIOS-context aan. Dit doet mijn `local-worker` deels al, maar zonder die laatste check tegen mijn priorities en mijn ICP, dus ik moet elke ochtend nog manueel filteren welke leads bij mij passen en welke niet.

### Sluiter

Boring is beautiful. De meeste skills zijn deterministische workflows, geen agentic chaos, want een agent met goesting maar zonder methode is een collega die je elke ochtend opnieuw moet briefen.

## Verdieping 4 — Cadence, of waarom je laptop dichtgaan een feature is

We zijn op de bovenste verdieping. Cadence is C4 en gaat over het moment waarop je AIOS draait zonder dat jij erbij zit. Letterlijk: laptop dicht, jij in de keuken of op de fiets en ergens loopt er toch iets. Het beeld dat ik bij Cadence in mijn hoofd heb is simpel. Wat gebeurt er met je systeem tussen vrijdagavond afsluiten en maandagochtend opnieuw aanmelden. Als het antwoord "niks" is, dan staat C4 nog niet. Precies omdat C4 op alles eronder leunt, laat deze verdieping ook het meest pijnlijk zien waar je toren scheef staat. Zonder C1, C2 en C3 stevig onder zich, draait Cadence in het donker en levert ze ruis af in plaats van werk.

In de praktijk zie ik Cadence in drie vormen opduiken. De eerste zijn scheduled tasks, een soort cron-achtige planning waarbij je systeem op vaste momenten iets doet. Elke maandagochtend om zeven uur een briefing in je inbox bijvoorbeeld, met je agenda van de week, je openstaande taken en de drie dingen waar je je op zou moeten focussen. De tweede zijn loops, prompts die zichzelf om de zoveel minuten herhalen tot een conditie gehaald wordt. Wachten tot een CI-build groen springt en je dan pingen, of polling op een externe status tot er iets verandert. De derde zijn web-hook triggers, waarbij iets in de buitenwereld gebeurt en je AIOS daarop reageert. Een nieuwe lead landt ergens, je systeem verrijkt hem en zet hem in de juiste lijst voor jij hem ooit ziet. Drie vormen, drie smaken Cadence. Niet alles hoeft alle drie tegelijk te zijn. Eén goed gekozen cadence-pad dat echt loopt is meer waard dan vijf half opgezette experimenten die alle drie halverwege vastlopen.

Het dichtste dat ik vandaag bij echte Cadence kom is mijn `local-worker` voor AI Web Atelier. Een Node-script dat 's nachts op een schedule draait, een batch Belgische KMO's ontdekt, hun website analyseert, hun Instagram-account zoekt en de uitkomst wegschrijft naar een Supabase-tabel. Dat ding loopt zonder dat ik erbij zit. Het produceert ook echt iets bruikbaars. Maar eerlijk gezegd is het een eilandje. De `local-worker` is niet aangesloten op mijn AIOS hub. Hij schrijft naar zijn eigen tabel en daar stopt zijn leven. Om 's ochtends te zien wat hij overnacht gevonden heeft, open ik diezelfde Supabase nog steeds met de hand in de browser. Dat manuele klikken is exact het stuk dat C4 zou moeten opslokken.

Het ontbrekende stuk is geen extra agent of nog een framework. Het is een dunne aansluiting tussen de output van de `local-worker` en mijn AIOS. Zodat een ochtend-prompt zoals "wat heeft de worker vannacht gevonden en welke drie leads verdienen vandaag mijn aandacht" een echt antwoord oplevert in plaats van een wegklik-routine. Als die brug er ligt, wordt mijn laptop dichtgaan voor het eerst een feature in plaats van een pauze.

De grens waar ik nog niet over ben is dus deze. Het grootste deel van mijn AIOS draait nog steeds alleen wanneer ik erbij zit en mee tik. C4 is voor mij echt de verste verdieping en ik twijfel niet om dat hier neer te schrijven. Wie deze post tot hier las en zelf al voorbij die grens is, wie ergens dit jaar zijn eerste echte cadence-trigger heeft aangezet die nu rustig overnacht zijn werk doet, daar ben ik oprecht benieuwd naar. Niet welke tool of welke stack je koos. Welk klein moment was het waarop dat ene stuk Cadence voor jou concreet werd?
