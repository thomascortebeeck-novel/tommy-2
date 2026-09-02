#!/usr/bin/env python3
"""Merge authored emphasis payloads for WL ENABLE, for any language.

The EMPHASIS STRUCTURE is language-independent: which style letters a unit has,
which is the base, and how many emphasised spans there are all come from the EN
artwork. Only the phrase that carries each emphasis changes per language. So
author_es_enable.py holds the structure (base letter + ordered part letters) and
this file holds, per language, just the ordered list of phrases:

    PHRASES["FR"][ukey] = ["accompagne", "croissance"]

matched 1:1 against the ES parts for the same unit. A count mismatch is a hard
error - it means the emphasis pattern was misread, not that the language differs.

As in the ES pass, the target text is never retyped: it is read back from
jobs/PENDING_{LANG}_WLENABLE.txt and the assembled seg must rebuild it character
for character. UNPLACED units (client EN typos, the two-column language list)
carry explicit text via TEXTS.

Usage: author_enable.py LANG [--dry]
"""
import ast
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from author_es_enable import SPEC as ES_SPEC, build_seg  # structure + validator

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OVR = f"{WORK}/overrides.json"

C = "WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_"
T = "WL_AMF26_360Tree_HOME-ENABLE-TRAINING_"

# per language: ukey -> ordered emphasis phrases (same count/letters as ES)
PHRASES = {}
# per language: ukey -> explicit target text (UNPLACED units only)
TEXTS = {}
# per language: units that are PENDING in this language but not in ES, so the
# shared structure has nothing to say about them. DE is the case in point: its
# Co-Visits header runs to three lines ("BEFÄHIGEN / GEMEINSAME /
# KUNDENBESUCHE") where EN has two, which defeats block alignment. Full spec
# here: {"base": letter, "parts": [(letter, phrase), ...]}.
EXTRA = {}


def _outros(table, main_menu, here):
    for tool in (C + "Co-Visits_7", C + "Lubriscan Oil Analysis_6",
                 C + "Technical Services_6", T + "P&O Training_6", T + "PTA_6"):
        table[f"{tool}|{tool}|L4"] = [main_menu]
        table[f"{tool}|{tool}|L5"] = [here]


# ---------------------------------------------------------------- FR --------
FR = {}
x = C + "Co-Visits_1"
FR[f"{x}|{x}|L9"] = ["aux côtés"]
FR[f"{x}|{x}|L10"] = ["Renforcez les liens", "croissance"]
x = C + "Co-Visits_2"
FR[f"{x}|{x}|L4"] = ["PLANIFIEZ VOS VISITES"]
FR[f"{x}|{x}|L6"] = ["les enjeux\net la fréquence de vos visites"]
FR[f"{x}|{x}|L7"] = ["soutenir\nvotre équipe commerciale"]
x = C + "Co-Visits_3"
FR[f"{x}|{x}|L6"] = ["Votre équipe apprend", "gagne\nen assurance"]
FR[f"{x}|{x}|L7"] = ["Nos spécialistes"]
x = C + "Co-Visits_4"
FR[f"{x}|{x}|L4"] = ["confortés"]
FR[f"{x}|{x}|L8"] = ["DES PRODUITS ET DE LA MARQUE"]
x = C + "Co-Visits_5"
FR[f"{x}|{x}|L4"] = ["solution complète"]
FR[f"{x}|{x}|L5"] = ["identifier", "faire correspondre"]
FR[f"{x}|{x}|L8"] = ["SOLUTIONS COMPLÈTES"]
x = C + "Co-Visits_6"
o = "CoVisits_Benefits_EN"
FR[f"{x}|{o}|L5"] = ["expert à\nvos côtés"]
FR[f"{x}|{o}|L11"] = ["Renforcez"]
FR[f"{x}|{o}|L14"] = ["Accélérez"]
FR[f"{x}|{o}|L17"] = ["Vendez des solutions complètes,"]

x = C + "Lubriscan Oil Analysis_1"
FR[f"{x}|{x}|L8"] = ["avant la panne."]
FR[f"{x}|{x}|L12"] = ["EN 24 À 48 HEURES."]
FR[f"{x}|{x}|L37"] = []
x = C + "Lubriscan Oil Analysis_2"
FR[f"{x}|{x}|L4"] = ["ANALYSE COMPLÈTE"]
FR[f"{x}|{x}|L6"] = ["Wolf LubriScan analyse"]
FR[f"{x}|{x}|L7"] = ["Destinée"]
x = C + "Lubriscan Oil Analysis_3"
FR[f"{x}|{x}|L4"] = ["recommandations\nexploitables", "les intervalles de vidange"]
FR[f"{x}|{x}|L5"] = ["Détecte", "avant qu’une panne ne survienne."]
FR[f"{x}|{x}|L8"] = ["UN ENTRETIEN PROACTIF"]
x = C + "Lubriscan Oil Analysis_4"
FR[f"{x}|{x}|L5"] = ["D’UN LABORATOIRE INDÉPENDANT"]
FR[f"{x}|{x}|L6"] = ["Des résultats rapides", "des recommandations concrètes."]
FR[f"{x}|{x}|L7"] = ["POLARIS Laboratories®"]
x = C + "Lubriscan Oil Analysis_5"
o = "Lubriscan_Benefits_EN"
FR[f"{x}|{o}|L5"] = ["Réduisez les immobilisations", "prolongez"]
FR[f"{x}|{o}|L8"] = ["Prolongez les intervalles de vidange"]
FR[f"{x}|{o}|L12"] = ["des données réelles"]
FR[f"{x}|{o}|L15"] = ["du prix vers la valeur"]
FR[f"{x}|{o}|L19"] = ["les relations\navec la clientèle"]

x = C + "Technical Services_1"
FR[f"{x}|{x}|L8"] = ["directement", "experts en lubrification."]
FR[f"{x}|{x}|L9"] = ["en 48 heures."]
FR[f"{x}|{x}|L10"] = ["Réduisez", "protégez"]
FR[f"{x}|{x}|L12"] = ["EN 48 HEURES"]
FR[f"{x}|{x}|L13"] = []
x = C + "Technical Services_2"
FR[f"{x}|{x}|L4"] = ["recommandations de produits avisées", "une assistance technique."]
FR[f"{x}|{x}|L7"] = ["DIRECTEMENT"]
x = C + "Technical Services_3"
FR[f"{x}|{x}|L5"] = ["Réaction rapide", "l’opportunité\ncommerciale."]
FR[f"{x}|{x}|L12"] = []
FR[f"{x}|{x}|L13"] = []
x = C + "Technical Services_4"
FR[f"{x}|{x}|L7"] = ["RECOMMANDATIONS"]
FR[f"{x}|{x}|L9"] = ["d’un suivi efficace"]
FR[f"{x}|{x}|L10"] = ["enregistrée et documentée\nde manière unique"]
x = C + "Technical Services_5"
o = "Tech Support_Benefits_EN"
FR[f"{x}|{o}|L5"] = ["Bénéficiez de l’aval\ndu fabricant"]
FR[f"{x}|{o}|L8"] = ["des réponses validées"]
FR[f"{x}|{o}|L11"] = ["assurance"]
FR[f"{x}|{o}|L14"] = ["Renforcez", "partenaire technique de confiance"]
FR[f"{x}|{o}|L17"] = ["informations précieuses", "améliorent"]

x = T + "P&O Training_1"
FR[f"{x}|{x}|L9"] = ["Comblez les lacunes dans les connaissances"]
FR[f"{x}|{x}|L10"] = ["un personnel plus confiant"]
FR[f"{x}|{x}|L11"] = ["Transmettez les connaissances en cascade",
                      "« formation des formateurs »"]
x = T + "P&O Training_2"
FR[f"{x}|{x}|L4"] = ["Les programmes modulaires flexibles"]
FR[f"{x}|{x}|L5"] = ["Formation sur site ou\nwebinaires en direct"]
FR[f"{x}|{x}|L8"] = ["FLEXIBLES"]
x = T + "P&O Training_3"
FR[f"{x}|{x}|L5"] = ["Formation dans la langue\nde votre équipe,"]
FR[f"{x}|{x}|L8"] = ["AUX BESOINS\nDE VOTRE MARCHÉ"]
x = T + "P&O Training_4"
FR[f"{x}|{x}|L4"] = ["Partagez l’expertise", "les succursales"]
FR[f"{x}|{x}|L5"] = ["Formez des membres de votre équipe"]
x = T + "P&O Training_5"
o = "P&O Training_Benefits_EN"
FR[f"{x}|{o}|L5"] = ["répondre\naux questions"]
FR[f"{x}|{o}|L8"] = ["Accélérez l’intégration", "partage de connaissances"]
FR[f"{x}|{o}|L11"] = ["améliorer les ventes croisées"]
FR[f"{x}|{o}|L14"] = ["Réduisez"]
FR[f"{x}|{o}|L17"] = ["Gardez les connaissances\nau sein de votre équipe,"]

x = T + "PTA_1"
FR[f"{x}|{x}|L8"] = ["Formez vos équipes", "sans interrompre\nvos activités quotidiennes"]
FR[f"{x}|{x}|L9"] = ["plus facilement", "un niveau de connaissances\nhomogène"]
x = T + "PTA_2"
FR[f"{x}|{x}|L4"] = ["Disponible partout et à tout moment"]
FR[f"{x}|{x}|L5"] = ["Les modules basés sur le Cloud"]
x = T + "PTA_3"
FR[f"{x}|{x}|L4"] = ["Multilingue et mis à jour\nrégulièrement"]
FR[f"{x}|{x}|L5"] = ["des cours concis\nciblés", "PC, tablette", "mobile."]
x = T + "PTA_4"
FR[f"{x}|{x}|L4"] = ["compenser la rotation\nde personnel", "des connaissances\ncohérentes"]
FR[f"{x}|{x}|L5"] = ["la même\nexpérience d’apprentissage"]
FR[f"{x}|{x}|L8"] = ["À\nVOTRE ÉQUIPE"]
x = T + "PTA_5"
o = "Product Training Academy_Benefits_EN"
FR[f"{x}|{o}|L5"] = ["des modules d’apprentissage\nconcis et pertinents"]
FR[f"{x}|{o}|L8"] = ["sur n’importe quel appareil"]
FR[f"{x}|{o}|L11"] = ["Intégrez de nouvelles recrues", "quelques jours"]
FR[f"{x}|{o}|L14"] = ["les dernières connaissances\nsur les produits et le secteur"]
FR[f"{x}|{o}|L17"] = ["Conservez l’expertise"]

_outros(FR, "MENU PRINCIPAL", "ICI")
PHRASES["FR"] = FR

# ---------------------------------------------------------------- NL --------
NL = {}
x = C + "Co-Visits_1"
NL[f"{x}|{x}|L9"] = ["ondersteunt"]
NL[f"{x}|{x}|L10"] = ["Versterk klantrelaties", "groei"]
x = C + "Co-Visits_2"
NL[f"{x}|{x}|L4"] = ["PLAN BEZOEKEN"]
NL[f"{x}|{x}|L6"] = ["de bezoekdoelen en -frequentie"]
NL[f"{x}|{x}|L7"] = ["ondersteunen je salesteam ter plaatse"]
x = C + "Co-Visits_3"
NL[f"{x}|{x}|L6"] = ["Je team ontwikkelt", "de kennis en het vertrouwen"]
NL[f"{x}|{x}|L7"] = ["Onze specialisten"]
x = C + "Co-Visits_4"
NL[f"{x}|{x}|L4"] = ["meer\nvertrouwen"]
NL[f"{x}|{x}|L8"] = ["EN MERKAANVAARDING"]
x = C + "Co-Visits_5"
NL[f"{x}|{x}|L4"] = ["complete\noplossing"]
NL[f"{x}|{x}|L5"] = ["in kaart te brengen", "voor te stellen"]
NL[f"{x}|{x}|L8"] = ["COMPLETE OPLOSSINGEN"]
x = C + "Co-Visits_6"
o = "CoVisits_Benefits_EN"
NL[f"{x}|{o}|L5"] = ["expert van\naan je zijde"]
NL[f"{x}|{o}|L11"] = ["Versterk"]
NL[f"{x}|{o}|L14"] = ["Versnel"]
NL[f"{x}|{o}|L17"] = ["Verkoop complete oplossingen,"]

x = C + "Lubriscan Oil Analysis_1"
NL[f"{x}|{x}|L8"] = ["vóór ze tot storingen leiden."]
NL[f"{x}|{x}|L12"] = ["BINNEN 24-48 UUR."]
NL[f"{x}|{x}|L37"] = []
x = C + "Lubriscan Oil Analysis_2"
NL[f"{x}|{x}|L4"] = ["UITGEBREIDE ANALYSE"]
NL[f"{x}|{x}|L6"] = ["Wolf LubriScan analyseert"]
NL[f"{x}|{x}|L7"] = ["Geschikt"]
x = C + "Lubriscan Oil Analysis_3"
NL[f"{x}|{x}|L4"] = ["concrete\naanbevelingen", "verversingsintervallen"]
NL[f"{x}|{x}|L5"] = ["Detecteert", "vóór ze tot storingen leiden."]
NL[f"{x}|{x}|L8"] = ["PROACTIEF ONDERHOUD"]
x = C + "Lubriscan Oil Analysis_4"
NL[f"{x}|{x}|L5"] = ["LABORATORIUMEXPERTISE"]
NL[f"{x}|{x}|L6"] = ["snelle resultaten", "concrete aanbevelingen."]
NL[f"{x}|{x}|L7"] = ["POLARIS Laboratories®"]
x = C + "Lubriscan Oil Analysis_5"
o = "Lubriscan_Benefits_EN"
NL[f"{x}|{o}|L5"] = ["Beperk stilstand", "verleng"]
NL[f"{x}|{o}|L8"] = ["Verleng de verversingsintervallen"]
NL[f"{x}|{o}|L12"] = ["concrete data"]
NL[f"{x}|{o}|L15"] = ["van prijs naar waarde"]
NL[f"{x}|{o}|L19"] = ["sterkere klantrelaties"]

x = C + "Technical Services_1"
NL[f"{x}|{x}|L8"] = ["rechtstreeks", "smeermiddelspecialisten."]
NL[f"{x}|{x}|L9"] = ["binnen 48\nuur."]
NL[f"{x}|{x}|L10"] = ["Beperk", "bescherm"]
NL[f"{x}|{x}|L12"] = ["BINNEN 48 UUR"]
NL[f"{x}|{x}|L13"] = []
x = C + "Technical Services_2"
NL[f"{x}|{x}|L4"] = ["deskundig productadvies", "technische ondersteuning."]
NL[f"{x}|{x}|L7"] = ["RECHTSTREEKS"]
x = C + "Technical Services_3"
NL[f"{x}|{x}|L5"] = ["Snelle responstijd", "commerciële\n kansen"]
NL[f"{x}|{x}|L12"] = []
NL[f"{x}|{x}|L13"] = []
x = C + "Technical Services_4"
NL[f"{x}|{x}|L7"] = ["AANBEVELINGEN"]
NL[f"{x}|{x}|L9"] = ["een efficiënte opvolging"]
NL[f"{x}|{x}|L10"] = ["geregistreerd en\ngedocumenteerd"]
x = C + "Technical Services_5"
o = "Tech Support_Benefits_EN"
NL[f"{x}|{o}|L5"] = ["Door de fabrikant ondersteunde\nbescherming"]
NL[f"{x}|{o}|L8"] = ["Gevalideerde antwoorden"]
NL[f"{x}|{o}|L11"] = ["vertrouwen"]
NL[f"{x}|{o}|L14"] = ["Versterk", "betrouwbare technische partner"]
NL[f"{x}|{o}|L17"] = ["waardevolle inzichten", "verbeteren"]

x = T + "P&O Training_1"
NL[f"{x}|{x}|L9"] = ["Verbeter de kennis"]
NL[f"{x}|{x}|L10"] = ["meer zelfvertrouwen voor je personeel"]
NL[f"{x}|{x}|L11"] = ["Geef kennis intern door", "‘train-the-trainer’ optie"]
x = T + "P&O Training_2"
NL[f"{x}|{x}|L4"] = ["Flexibele, modulaire programma’s"]
NL[f"{x}|{x}|L5"] = ["Training op locatie\nof live webinars"]
NL[f"{x}|{x}|L8"] = ["FLEXIBELE"]
x = T + "P&O Training_3"
NL[f"{x}|{x}|L5"] = ["Training in de taal van je team,"]
NL[f"{x}|{x}|L8"] = ["JOUW MARKTBEHOEFTEN"]
x = T + "P&O Training_4"
NL[f"{x}|{x}|L4"] = ["Breid de expertise uit", "naar andere vestigingen"]
NL[f"{x}|{x}|L5"] = ["Leid sleutelfiguren op"]
x = T + "P&O Training_5"
o = "P&O Training_Benefits_EN"
NL[f"{x}|{o}|L5"] = ["zelfstandig vragen\nte beantwoorden"]
NL[f"{x}|{o}|L8"] = ["Versnel onboarding", "kennisdeling"]
NL[f"{x}|{o}|L11"] = ["je productmix te versterken"]
NL[f"{x}|{o}|L14"] = ["Beperk"]
NL[f"{x}|{o}|L17"] = ["Bewaar kennis in je\nteam,"]

x = T + "PTA_1"
NL[f"{x}|{x}|L8"] = ["Train je teams", "zonder de dagelijkse\nwerking te verstoren"]
NL[f"{x}|{x}|L9"] = ["Versnel", "kennis op peil"]
x = T + "PTA_2"
NL[f"{x}|{x}|L4"] = ["Altijd en overal beschikbaar,"]
NL[f"{x}|{x}|L5"] = ["Online modules"]
x = T + "PTA_3"
NL[f"{x}|{x}|L4"] = ["Meertalig en regelmatig\nbijgewerkt"]
NL[f"{x}|{x}|L5"] = ["korte, gerichte modules", "desktop, tablet", "smartphone."]
x = T + "PTA_4"
NL[f"{x}|{x}|L4"] = ["personeelsverloop\nop te vangen", "technische\nen productkennis"]
NL[f"{x}|{x}|L5"] = ["dezelfde leerervaring"]
NL[f"{x}|{x}|L8"] = ["MEE MET\nJE TEAM"]
x = T + "PTA_5"
o = "Product Training Academy_Benefits_EN"
NL[f"{x}|{o}|L5"] = ["beknopte, relevante\nleermodules"]
NL[f"{x}|{o}|L8"] = ["op elk toestel"]
NL[f"{x}|{o}|L11"] = ["Leid nieuwe medewerkers op", "dagen"]
NL[f"{x}|{o}|L14"] = ["de nieuwste product- en\nsectorkennis"]
NL[f"{x}|{o}|L17"] = ["Hou expertise"]

_outros(NL, "HOOFDMENU", "HIER")
PHRASES["NL"] = NL

# ---------------------------------------------------------------- IT --------
IT = {}
x = C + "Co-Visits_1"
IT[f"{x}|{x}|L9"] = ["affianca"]
IT[f"{x}|{x}|L10"] = ["Rafforza le relazioni", "crescita aziendale"]
x = C + "Co-Visits_2"
IT[f"{x}|{x}|L4"] = ["PIANIFICA LE VISITE"]
IT[f"{x}|{x}|L6"] = ["gli obiettivi\ne la frequenza delle visite"]
IT[f"{x}|{x}|L7"] = ["coadiuvando direttamente il\ntuo team di vendita"]
x = C + "Co-Visits_3"
IT[f"{x}|{x}|L6"] = ["Il tuo team apprende", "acquista\nfiducia"]
IT[f"{x}|{x}|L7"] = ["I nostri specialisti"]
x = C + "Co-Visits_4"
IT[f"{x}|{x}|L4"] = ["maggiore\nfiducia"]
IT[f"{x}|{x}|L8"] = ["DEL PRODOTTO E DEL MARCHIO"]
x = C + "Co-Visits_5"
IT[f"{x}|{x}|L4"] = ["soluzione completa"]
IT[f"{x}|{x}|L5"] = ["identificare", "abbinare"]
IT[f"{x}|{x}|L8"] = ["SOLUZIONI COMPLETE"]
x = C + "Co-Visits_6"
o = "CoVisits_Benefits_EN"
IT[f"{x}|{o}|L5"] = ["esperto al\ntuo fianco"]
IT[f"{x}|{o}|L11"] = ["Rafforza"]
IT[f"{x}|{o}|L14"] = ["Accelera"]
IT[f"{x}|{o}|L17"] = ["Vendi soluzioni complete,"]

x = C + "Lubriscan Oil Analysis_1"
IT[f"{x}|{x}|L8"] = ["prima che si verifichino guasti."]
IT[f"{x}|{x}|L12"] = ["ENTRO 24-48 ORE."]
IT[f"{x}|{x}|L37"] = []
x = C + "Lubriscan Oil Analysis_2"
IT[f"{x}|{x}|L4"] = ["ANALISI COMPLETA"]
IT[f"{x}|{x}|L6"] = ["Wolf LubriScan copre"]
IT[f"{x}|{x}|L7"] = ["Progettato"]
x = C + "Lubriscan Oil Analysis_3"
IT[f"{x}|{x}|L4"] = ["consigli pratici", "intervalli di sostituzione"]
IT[f"{x}|{x}|L5"] = ["Rileva", "prima che causino guasti."]
IT[f"{x}|{x}|L8"] = ["MANUTENZIONE PROATTIVA"]
x = C + "Lubriscan Oil Analysis_4"
IT[f"{x}|{x}|L5"] = ["DI LABORATORIO INDIPENDENTE"]
IT[f"{x}|{x}|L6"] = ["risultati rapidi", "raccomandazioni concrete."]
IT[f"{x}|{x}|L7"] = ["POLARIS Laboratories®"]
x = C + "Lubriscan Oil Analysis_5"
o = "Lubriscan_Benefits_EN"
IT[f"{x}|{o}|L5"] = ["Riduce i tempi di inattività", "prolunga"]
IT[f"{x}|{o}|L8"] = ["Prolunga gli intervalli di sostituzione"]
IT[f"{x}|{o}|L12"] = ["dati reali"]
IT[f"{x}|{o}|L15"] = ["dal prezzo al valore"]
IT[f"{x}|{o}|L19"] = ["relazioni più solide"]

x = C + "Technical Services_1"
IT[f"{x}|{x}|L8"] = ["direttamente", "specialisti della lubrificazione."]
IT[f"{x}|{x}|L9"] = ["entro 48 ore."]
IT[f"{x}|{x}|L10"] = ["Riduci", "proteggi"]
IT[f"{x}|{x}|L12"] = ["ENTRO 48 ORE"]
IT[f"{x}|{x}|L13"] = []
x = C + "Technical Services_2"
IT[f"{x}|{x}|L4"] = ["consigli esperti sui prodotti", "assistenza tecnica."]
IT[f"{x}|{x}|L7"] = ["DIRETTAMENTE"]
x = C + "Technical Services_3"
IT[f"{x}|{x}|L5"] = ["Tempi di risposta rapidi", "l'opportunità\ncommerciale."]
IT[f"{x}|{x}|L12"] = []
IT[f"{x}|{x}|L13"] = []
x = C + "Technical Services_4"
IT[f"{x}|{x}|L7"] = ["RACCOMANDAZIONI"]
IT[f"{x}|{x}|L9"] = ["follow-up efficiente"]
IT[f"{x}|{x}|L10"] = ["registrata in modo univoco e\ndocumentata"]
x = C + "Technical Services_5"
o = "Tech Support_Benefits_EN"
IT[f"{x}|{o}|L5"] = ["Protezione garantita\ndal produttore"]
IT[f"{x}|{o}|L8"] = ["Risposte verificate"]
IT[f"{x}|{o}|L11"] = ["sicurezza"]
IT[f"{x}|{o}|L14"] = ["Rafforza", "partner tecnico di fiducia"]
IT[f"{x}|{o}|L17"] = ["informazioni preziose", "migliorano"]

x = T + "P&O Training_1"
IT[f"{x}|{x}|L9"] = ["Colma le lacune"]
IT[f"{x}|{x}|L10"] = ["personale più sicuro di sé"]
IT[f"{x}|{x}|L11"] = ["Diffondi le conoscenze", "“forma il formatore”"]
x = T + "P&O Training_2"
IT[f"{x}|{x}|L4"] = ["Programmi flessibili e modulari"]
IT[f"{x}|{x}|L5"] = ["Formazione in sede o webinar dal vivo"]
IT[f"{x}|{x}|L8"] = ["FLESSIBILE"]
x = T + "P&O Training_3"
IT[f"{x}|{x}|L5"] = ["Formazione nella lingua del tuo team"]
IT[f"{x}|{x}|L8"] = ["LE TUE\nESIGENZE DI MERCATO"]
x = T + "P&O Training_4"
IT[f"{x}|{x}|L4"] = ["Diffondi le competenze", "filiali"]
IT[f"{x}|{x}|L5"] = ["Forma le tue figure chiave"]
x = T + "P&O Training_5"
o = "P&O Training_Benefits_EN"
IT[f"{x}|{o}|L5"] = ["rispondere alle\ndomande"]
IT[f"{x}|{o}|L8"] = ["Accelera l’inserimento dei nuovi assunti",
                     "condivisione delle conoscenze"]
IT[f"{x}|{o}|L11"] = ["potenziare il tuo mix di prodotti"]
IT[f"{x}|{o}|L14"] = ["Riduci"]
IT[f"{x}|{o}|L17"] = ["Mantieni le conoscenze all’interno del tuo\nteam,"]

x = T + "PTA_1"
IT[f"{x}|{x}|L8"] = ["Forma i tuoi team",
                     "senza interferire con\nle operazioni quotidiane"]
IT[f"{x}|{x}|L9"] = ["più semplice", "un livello di\nconoscenza uniforme"]
x = T + "PTA_2"
IT[f"{x}|{x}|L4"] = ["Disponibili sempre e ovunque"]
IT[f"{x}|{x}|L5"] = ["I moduli basati sul cloud"]
x = T + "PTA_3"
IT[f"{x}|{x}|L4"] = ["Multilingue e regolarmente\naggiornati"]
IT[f"{x}|{x}|L5"] = ["corsi brevi e mirati", "computer, tablet", "dispositivi mobili."]
x = T + "PTA_4"
IT[f"{x}|{x}|L4"] = ["il ricambio del personale",
                     "un livello uniforme di conoscenze tecniche"]
IT[f"{x}|{x}|L5"] = ["la stessa\nesperienza di formazione"]
IT[f"{x}|{x}|L8"] = ["INSIEME\nAL TUO TEAM"]
x = T + "PTA_5"
o = "Product Training Academy_Benefits_EN"
IT[f"{x}|{o}|L5"] = ["moduli di formazione\nconcisi e pertinenti"]
IT[f"{x}|{o}|L8"] = ["su qualsiasi dispositivo"]
IT[f"{x}|{o}|L11"] = ["Inserisci i nuovi assunti", "pochi giorni"]
IT[f"{x}|{o}|L14"] = ["conoscenze più aggiornate\nsul prodotto e sul settore"]
IT[f"{x}|{o}|L17"] = ["Mantieni le competenze"]

_outros(IT, "MENÙ PRINCIPALE", "QUI")
PHRASES["IT"] = IT

# ---------------------------------------------------------------- DE --------
DE = {}
x = C + "Co-Visits_1"
DE[f"{x}|{x}|L9"] = ["eng mit Ihrem\nVertriebsteam"]
DE[f"{x}|{x}|L10"] = ["Stärken Sie Kundenbeziehungen", "Geschäftswachstum"]
x = C + "Co-Visits_2"
DE[f"{x}|{x}|L4"] = ["PLANEN SIE BESUCHE"]
DE[f"{x}|{x}|L6"] = ["Ziele und die Häufigkeit der Besuche"]
DE[f"{x}|{x}|L7"] = ["unterstützen Ihr Vertriebsteam"]
x = C + "Co-Visits_3"
DE[f"{x}|{x}|L6"] = ["Ihr Team lernt", "an Selbstvertrauen"]
DE[f"{x}|{x}|L7"] = ["Unsere Spezialisten"]
x = C + "Co-Visits_4"
DE[f"{x}|{x}|L4"] = ["mehr\nVertrauen"]
DE[f"{x}|{x}|L8"] = ["UND MARKENAKZEPTANZ"]
x = C + "Co-Visits_5"
DE[f"{x}|{x}|L4"] = ["Komplettlösung"]
DE[f"{x}|{x}|L5"] = ["erkennen", "anzubieten"]
DE[f"{x}|{x}|L8"] = ["GESAMTLÖSUNGEN UMWANDELN"]
x = C + "Co-Visits_6"
o = "CoVisits_Benefits_EN"
DE[f"{x}|{o}|L5"] = ["Experten\nan Ihrer Seite"]
DE[f"{x}|{o}|L11"] = ["Stärken Sie"]
DE[f"{x}|{o}|L14"] = ["Beschleunigen Sie"]
DE[f"{x}|{o}|L17"] = ["Verkaufen Sie Komplettlösungen,"]

x = C + "Lubriscan Oil Analysis_1"
DE[f"{x}|{x}|L8"] = ["bevor es zu Ausfällen kommt."]
DE[f"{x}|{x}|L12"] = ["INNERHALB VON 24–48 STUNDEN."]
DE[f"{x}|{x}|L37"] = []
x = C + "Lubriscan Oil Analysis_2"
DE[f"{x}|{x}|L4"] = ["UMFASSENDE ANALYSE"]
DE[f"{x}|{x}|L6"] = ["Wolf LubriScan deckt"]
DE[f"{x}|{x}|L7"] = ["Entwickelt"]
x = C + "Lubriscan Oil Analysis_3"
DE[f"{x}|{x}|L4"] = ["umsetzbare\nEmpfehlungen", "Wechselintervallen"]
DE[f"{x}|{x}|L5"] = ["Erkennt", "bevor sie zu Ausfällen führen."]
DE[f"{x}|{x}|L8"] = ["PROAKTIVE WARTUNG"]
x = C + "Lubriscan Oil Analysis_4"
DE[f"{x}|{x}|L5"] = ["LABOR-\nEXPERTISE"]
DE[f"{x}|{x}|L6"] = ["schnelle Ergebnisse", "umsetzbare Empfehlungen."]
DE[f"{x}|{x}|L7"] = ["POLARIS Laboratories®"]
x = C + "Lubriscan Oil Analysis_5"
o = "Lubriscan_Benefits_EN"
DE[f"{x}|{o}|L5"] = ["Reduzieren Sie Ausfallzeiten", "verlängern Sie"]
DE[f"{x}|{o}|L8"] = ["Verlängern Sie Ölwechselintervalle"]
DE[f"{x}|{o}|L12"] = ["realen Daten"]
DE[f"{x}|{o}|L15"] = ["vom Preis auf den Mehrwert"]
DE[f"{x}|{o}|L19"] = ["Ihre Kundenbeziehungen"]

x = C + "Technical Services_1"
DE[f"{x}|{x}|L8"] = ["direkt", "Schmierstoffspezialisten."]
DE[f"{x}|{x}|L9"] = ["innerhalb von 48\nStunden."]
DE[f"{x}|{x}|L10"] = ["Reduzieren Sie", "schützen Sie"]
DE[f"{x}|{x}|L12"] = ["INNERHALB VON 48 STUNDEN"]
DE[f"{x}|{x}|L13"] = []
x = C + "Technical Services_2"
DE[f"{x}|{x}|L4"] = ["kompetente Produktempfehlungen", "technische Beratung"]
DE[f"{x}|{x}|L7"] = ["DIREKT"]
x = C + "Technical Services_3"
DE[f"{x}|{x}|L5"] = ["Schnelle Bearbeitung", "geschäftliche\nChance"]
DE[f"{x}|{x}|L12"] = []
DE[f"{x}|{x}|L13"] = []
x = C + "Technical Services_4"
DE[f"{x}|{x}|L7"] = ["EMPFEHLUNGEN"]
DE[f"{x}|{x}|L9"] = ["eine effiziente\nNachverfolgung"]
DE[f"{x}|{x}|L10"] = ["eindeutig protokolliert und\ndokumentiert"]
x = C + "Technical Services_5"
o = "Tech Support_Benefits_EN"
DE[f"{x}|{o}|L5"] = ["Herstellerunterstützter\nSchutz"]
DE[f"{x}|{o}|L8"] = ["Validierte Antworten"]
DE[f"{x}|{o}|L11"] = ["Selbstvertrauen"]
DE[f"{x}|{o}|L14"] = ["Stärken Sie", "vertrauenswürdiger technischer Partner"]
DE[f"{x}|{o}|L17"] = ["wertvolle Erkenntnisse", "verbessern"]

x = T + "P&O Training_1"
DE[f"{x}|{x}|L9"] = ["Schließen Sie Wissenslücken"]
DE[f"{x}|{x}|L10"] = ["sichereres Personal"]
DE[f"{x}|{x}|L11"] = ["Geben Sie Wissen weiter",
                      "„Schulen Sie den Schulungsleiter“-Option"]
x = T + "P&O Training_2"
DE[f"{x}|{x}|L4"] = ["Flexible, modulare Programme"]
DE[f"{x}|{x}|L5"] = ["Schulungen vor Ort oder Live-\nWebinare"]
DE[f"{x}|{x}|L8"] = ["FLEXIBLE"]
x = T + "P&O Training_3"
DE[f"{x}|{x}|L5"] = ["Schulungen in der Sprache Ihres Teams,"]
DE[f"{x}|{x}|L8"] = ["IHRE\nMARKTANFORDERUNGEN"]
x = T + "P&O Training_4"
DE[f"{x}|{x}|L4"] = ["Verbreiten Sie Fachwissen", "alle Niederlassungen"]
DE[f"{x}|{x}|L5"] = ["Schulen Sie Ihre Schlüsselkräfte"]
x = T + "P&O Training_5"
o = "P&O Training_Benefits_EN"
DE[f"{x}|{o}|L5"] = ["Fragen zu beantworten"]
DE[f"{x}|{o}|L8"] = ["Beschleunigen Sie die Einarbeitung", "den Wissensaustausch"]
DE[f"{x}|{o}|L11"] = ["Ihr Produktangebot zu optimieren"]
DE[f"{x}|{o}|L14"] = ["Reduzieren Sie"]
DE[f"{x}|{o}|L17"] = ["Bewahren Sie das Wissen in Ihrem\nTeam auf,"]

x = T + "PTA_1"
DE[f"{x}|{x}|L8"] = ["Schulen Sie Ihre Teams",
                     "ohne den\ntäglichen Betrieb zu stören"]
DE[f"{x}|{x}|L9"] = ["einfacher", "ein einheitliches\nWissensniveau"]
x = T + "PTA_2"
DE[f"{x}|{x}|L4"] = ["Jederzeit und überall verfügbar,"]
DE[f"{x}|{x}|L5"] = ["Cloudbasierte Module"]
x = T + "PTA_3"
DE[f"{x}|{x}|L4"] = ["Mehrsprachig und regelmäßig"]
DE[f"{x}|{x}|L5"] = ["kurze, zielgerichtete\nKurse", "Desktop, Tablet", "Smartphone."]
x = T + "PTA_4"
DE[f"{x}|{x}|L4"] = ["Personalfluktuation\nauszugleichen",
                     "das technische\nsowie Produktwissen"]
DE[f"{x}|{x}|L5"] = ["derselben\nLernerfahrung"]
DE[f"{x}|{x}|L8"] = ["MIT\nIHREM TEAM"]
x = T + "PTA_5"
o = "Product Training Academy_Benefits_EN"
DE[f"{x}|{o}|L5"] = ["prägnante, relevante\nLernmodule"]
DE[f"{x}|{o}|L8"] = ["auf jedem Gerät"]
DE[f"{x}|{o}|L11"] = ["Arbeiten Sie neue Mitarbeiter", "innerhalb von Tagen"]
DE[f"{x}|{o}|L14"] = ["neuesten Produkt- und Branchenwissen"]
DE[f"{x}|{o}|L17"] = ["Sichern Sie Fachwissen"]

_outros(DE, "HAUPTMENÜ", "HIER")
PHRASES["DE"] = DE

# ---------------------------------------------------------------- RU --------
# Cyrillic is set in Open Sans, not Titillium (brand rule, see CLAUDE.md); the
# emphasis decisions below are independent of that substitution.
RU = {}
x = C + "Co-Visits_1"
RU[f"{x}|{x}|L9"] = ["работает вместе"]
RU[f"{x}|{x}|L10"] = ["Укрепляйте отношения\nс клиентами", "рост бизнеса"]
x = C + "Co-Visits_2"
RU[f"{x}|{x}|L4"] = ["ПЛАНИРУЙТЕ ВИЗИТЫ"]
RU[f"{x}|{x}|L6"] = ["цели и частоту визитов"]
RU[f"{x}|{x}|L7"] = ["оказывая вашей команде\nпродаж непосредственную"]
x = C + "Co-Visits_3"
RU[f"{x}|{x}|L6"] = ["Ваша команда учится", "становится увереннее"]
RU[f"{x}|{x}|L7"] = ["Наши специалисты"]
x = C + "Co-Visits_4"
RU[f"{x}|{x}|L4"] = ["больше уверенности"]
RU[f"{x}|{x}|L8"] = ["ПРОДУКТЫ И УКРЕПЛЯЙТЕ\nБРЕНД"]
x = C + "Co-Visits_5"
RU[f"{x}|{x}|L4"] = ["комплексное решение"]
RU[f"{x}|{x}|L5"] = ["выявлять", "подбирать"]
RU[f"{x}|{x}|L8"] = ["КОМПЛЕКСНЫЕ РЕШЕНИЯ"]
x = C + "Co-Visits_6"
o = "CoVisits_Benefits_EN"
RU[f"{x}|{o}|L5"] = ["эксперта"]
RU[f"{x}|{o}|L11"] = ["Укрепляйте"]
RU[f"{x}|{o}|L14"] = ["Ускоряйте"]
RU[f"{x}|{o}|L17"] = ["Продавайте комплексные\nрешения,"]

x = C + "Lubriscan Oil Analysis_1"
RU[f"{x}|{x}|L8"] = ["до возникновения отказов."]
RU[f"{x}|{x}|L12"] = ["ЗА 24–48 ЧАСОВ"]
RU[f"{x}|{x}|L37"] = []
x = C + "Lubriscan Oil Analysis_2"
RU[f"{x}|{x}|L4"] = ["КОМПЛЕКСНЫЙ АНАЛИЗ"]
RU[f"{x}|{x}|L6"] = ["Wolf LubriScan позволяет\nанализировать"]
RU[f"{x}|{x}|L7"] = ["Решение предназначено"]
x = C + "Lubriscan Oil Analysis_3"
RU[f"{x}|{x}|L4"] = ["практически применимые\nрекомендации", "интервалам замены"]
RU[f"{x}|{x}|L5"] = ["Выявляет", "до того, как они приведут к отказу."]
RU[f"{x}|{x}|L8"] = ["ДЛЯ УПРЕЖДАЮЩЕГО ТЕХОБСЛУЖИВАНИЯ"]
x = C + "Lubriscan Oil Analysis_4"
RU[f"{x}|{x}|L5"] = ["НЕЗАВИСИМОЙ\nЛАБОРАТОРИИ"]
RU[f"{x}|{x}|L6"] = ["быстро получаете результаты",
                     "практически применимые рекомендации."]
RU[f"{x}|{x}|L7"] = ["POLARIS Laboratories®"]
x = C + "Lubriscan Oil Analysis_5"
o = "Lubriscan_Benefits_EN"
RU[f"{x}|{o}|L5"] = ["Сокращайте простои", "продлевайте"]
RU[f"{x}|{o}|L8"] = ["Уверенно увеличивайте\nинтервалы замены масла"]
RU[f"{x}|{o}|L12"] = ["реальными данными"]
RU[f"{x}|{o}|L15"] = ["с цены на ценность"]
RU[f"{x}|{o}|L19"] = ["отношения\nс клиентами"]

x = C + "Technical Services_1"
RU[f"{x}|{x}|L8"] = ["непосредственно", "специалистам по смазочным материалам."]
RU[f"{x}|{x}|L9"] = ["в течение 48 часов."]
RU[f"{x}|{x}|L10"] = ["Сокращайте", "защищайте"]
RU[f"{x}|{x}|L12"] = ["В ТЕЧЕНИЕ 48 ЧАСОВ"]
RU[f"{x}|{x}|L13"] = []
x = C + "Technical Services_2"
RU[f"{x}|{x}|L4"] = ["экспертными рекомендациями\nпо продукции",
                     "техническими консультациями."]
RU[f"{x}|{x}|L7"] = ["НАПРЯМУЮ"]
x = C + "Technical Services_3"
RU[f"{x}|{x}|L5"] = ["Быстрый ответ", "коммерческую возможность."]
RU[f"{x}|{x}|L12"] = []
RU[f"{x}|{x}|L13"] = []
x = C + "Technical Services_4"
RU[f"{x}|{x}|L7"] = ["РЕКОМЕНДАЦИИ"]
RU[f"{x}|{x}|L9"] = ["дальнейшую\nработу"]
RU[f"{x}|{x}|L10"] = ["индивидуально регистрируются\nи документируются"]
x = C + "Technical Services_5"
o = "Tech Support_Benefits_EN"
RU[f"{x}|{o}|L5"] = ["Поддержка производителя"]
RU[f"{x}|{o}|L8"] = ["Проверенные ответы"]
RU[f"{x}|{o}|L11"] = ["Уверенно"]
RU[f"{x}|{o}|L14"] = ["Укрепляйте свои позиции", "надёжного\nтехнического партнёра"]
RU[f"{x}|{o}|L17"] = ["ценные данные", "улучшат"]

x = T + "P&O Training_1"
RU[f"{x}|{x}|L9"] = ["Устраняйте пробелы в знаниях"]
RU[f"{x}|{x}|L10"] = ["больше уверенности у сотрудников"]
RU[f"{x}|{x}|L11"] = ["Передавайте знания", "подготовки внутренних тренеров"]
x = T + "P&O Training_2"
RU[f"{x}|{x}|L4"] = ["Гибкие модульные программы"]
RU[f"{x}|{x}|L5"] = ["Очное обучение или вебинары\nв прямом эфире"]
RU[f"{x}|{x}|L8"] = ["ГИБКИЕ"]
x = T + "P&O Training_3"
RU[f"{x}|{x}|L5"] = ["Обучение на языке вашей\nкоманды"]
RU[f"{x}|{x}|L8"] = ["ПОТРЕБНОСТЕЙ\nВАШЕГО РЫНКА"]
x = T + "P&O Training_4"
RU[f"{x}|{x}|L4"] = ["Распространяйте экспертные\nзнания", "между филиалами"]
RU[f"{x}|{x}|L5"] = ["Обучите ключевых сотрудников"]
x = T + "P&O Training_5"
o = "P&O Training_Benefits_EN"
RU[f"{x}|{o}|L5"] = ["отвечать на вопросы"]
RU[f"{x}|{o}|L8"] = ["Ускоряйте адаптацию сотрудников", "обмен знаниями"]
RU[f"{x}|{o}|L11"] = ["расширения ассортимента"]
RU[f"{x}|{o}|L14"] = ["Сокращайте"]
RU[f"{x}|{o}|L17"] = ["Сохраняйте знания в своей\nкоманде,"]

x = T + "PTA_1"
RU[f"{x}|{x}|L8"] = ["Обучайте свои команды",
                     "без нарушения текущего\nрабочего процесса"]
RU[f"{x}|{x}|L9"] = ["Упрощайте", "актуальность\nзнаний"]
x = T + "PTA_2"
RU[f"{x}|{x}|L4"] = ["Учитесь в своём темпе"]
RU[f"{x}|{x}|L5"] = ["Облачные учебные модули"]
x = T + "PTA_3"
RU[f"{x}|{x}|L4"] = ["Многоязычный интерфейс"]
RU[f"{x}|{x}|L5"] = ["короткие, специализированные\nкурсы", "компьютере, планшете",
                     "мобильном устройстве."]
x = T + "PTA_4"
RU[f"{x}|{x}|L4"] = ["снизить текучесть\nкадров", "единый\nуровень технических знаний"]
RU[f"{x}|{x}|L5"] = ["по единой\nпрограмме"]
RU[f"{x}|{x}|L8"] = ["ДЛЯ КОМАНДЫ\nЛЮБОГО МАСШТАБА"]
x = T + "PTA_5"
o = "Product Training Academy_Benefits_EN"
RU[f"{x}|{o}|L5"] = ["ёмких и актуальных\nучебных модулей"]
RU[f"{x}|{o}|L8"] = ["на любом устройстве"]
RU[f"{x}|{o}|L11"] = ["Адаптируйте новых сотрудников", "за считанные дни"]
RU[f"{x}|{o}|L14"] = ["новейшими продуктами и отраслевой\nинформацией"]
RU[f"{x}|{o}|L17"] = ["Сохраняйте экспертные\nзнания"]

_outros(RU, "ГЛАВНОЕ МЕНЮ", "ЗДЕСЬ")
PHRASES["RU"] = RU
TEXTS["RU"] = {
    C + "Technical Services_3|" + C + "Technical Services_3|L12": "ФРАНЦУЗСКИЙ\nНЕМЕЦКИЙ",
    C + "Technical Services_3|" + C + "Technical Services_3|L13": "АНГЛИЙСКИЙ\nНИДЕРЛАНДСКИЙ",
    T + "P&O Training_4|" + T + "P&O Training_4|L5":
        "Обучите ключевых сотрудников, чтобы они\nмогли передавать знания внутри компании.",
    T + "PTA_5|Product Training Academy_Benefits_EN|L8":
        "Учитесь в любое время,\nв любом месте и на любом устройстве",
}
TEXTS["DE"] = {
    C + "Technical Services_3|" + C + "Technical Services_3|L12": "FRANZÖSISCH\nDEUTSCH",
    C + "Technical Services_3|" + C + "Technical Services_3|L13": "ENGLISCH\nNIEDERLÄNDISCH",
    T + "P&O Training_4|" + T + "P&O Training_4|L5":
        "Schulen Sie Ihre Schlüsselkräfte, damit\nsie das Wissen intern weitergeben können.",
    T + "PTA_5|Product Training Academy_Benefits_EN|L8":
        "Lernen Sie jederzeit, überall\nund auf jedem Gerät",
}
# German runs to three lines where EN has two, so these two headers never align
# automatically and are PENDING in DE only.
EXTRA["DE"] = {
    C + "Co-Visits_1|HEADER_Co-Visits_Light_EN|L1":
        {"base": "A", "parts": [("B", "GEMEINSAME\nKUNDENBESUCHE")]},
    C + "Co-Visits_2|HEADER_Co-Visits_Dark_EN|L1":
        {"base": "A", "parts": [("B", "GEMEINSAME\nKUNDENBESUCHE")]},
}
TEXTS["IT"] = {
    C + "Technical Services_3|" + C + "Technical Services_3|L12": "FRANCESE\nTEDESCO",
    C + "Technical Services_3|" + C + "Technical Services_3|L13": "INGLESE\nOLANDESE",
    T + "P&O Training_4|" + T + "P&O Training_4|L5":
        "Forma le tue figure chiave affinché\ntrasferiscano le conoscenze all’interno dell’azienda.",
    T + "PTA_5|Product Training Academy_Benefits_EN|L8":
        "Impara in qualsiasi momento e ovunque\nsu qualsiasi dispositivo",
}
TEXTS["NL"] = {
    C + "Technical Services_3|" + C + "Technical Services_3|L12": "FRANS\nDUITS",
    C + "Technical Services_3|" + C + "Technical Services_3|L13": "ENGELS\nNEDERLANDS",
    T + "P&O Training_4|" + T + "P&O Training_4|L5":
        "Leid sleutelfiguren op om\nkennis intern over te dragen.",
    T + "PTA_5|Product Training Academy_Benefits_EN|L8":
        "Leer altijd en overal\nop elk toestel",
}

# UNPLACED units: build_jobs can derive no target (client EN typos "internall.",
# "antime,"; the two-column language list AE splits across layers).
TEXTS["FR"] = {
    C + "Technical Services_3|" + C + "Technical Services_3|L12": "FRANÇAIS\nALLEMAND",
    C + "Technical Services_3|" + C + "Technical Services_3|L13": "ANGLAIS\nNÉERLANDAIS",
    T + "P&O Training_4|" + T + "P&O Training_4|L5":
        "Formez des membres de votre équipe pour\nqu’ils transmettent les connaissances en interne.",
    T + "PTA_5|Product Training Academy_Benefits_EN|L8":
        "Apprenez partout et à tout moment,\nsur n’importe quel appareil",
}


def load_targets(lang):
    out, key = {}, None
    pend = f"{WORK}/jobs/PENDING_{lang}_WLENABLE.txt"
    for line in open(pend, encoding="utf-8"):
        line = line.rstrip("\n")
        m = re.match(r"^(\S.*?): (?:needs seg/runs override|UNPLACED)", line)
        if m:
            key = m.group(1)
            continue
        # anchor on the LANGUAGE code: "   EN: ..." precedes it in every block
        # and a generic [A-Z]{2} match would silently author the English text
        m = re.match(r"^   " + lang + r": (.*)$", line)
        if m and key:
            out[key] = ast.literal_eval(m.group(1))
            key = None
    return out


def main():
    lang = sys.argv[1]
    dry = "--dry" in sys.argv
    if lang == "ES":
        raise SystemExit("ES is authored by author_es_enable.py")

    phrases = PHRASES.get(lang)
    if not phrases:
        raise SystemExit(f"no PHRASES table for {lang} yet")
    texts = TEXTS.get(lang, {})
    targets = load_targets(lang)
    ovr = json.load(open(OVR, encoding="utf-8"))

    extra = EXTRA.get(lang, {})
    missing_spec = [k for k in targets if k not in ES_SPEC and k not in extra]
    if missing_spec:
        raise SystemExit(f"{len(missing_spec)} PENDING units absent from the ES "
                         f"structure and from EXTRA[{lang}]:\n  "
                         + "\n  ".join(missing_spec[:10]))

    built = 0
    for ukey, spec in extra.items():
        target = texts.get(ukey, targets.get(ukey))
        if target is None:
            raise SystemExit(f"{ukey}: no {lang} target text for EXTRA unit")
        entry = ovr.get(ukey) or {}
        entry[lang] = {"seg": build_seg(ukey, target, dict(spec, text=None))}
        ovr[ukey] = entry
        built += 1

    for ukey, es in ES_SPEC.items():
        letters = [p[0] for p in es["parts"]]
        supplied = phrases.get(ukey, [])
        if len(supplied) != len(letters):
            raise SystemExit(
                f"{ukey}: {lang} supplies {len(supplied)} phrase(s) but the unit "
                f"has {len(letters)} emphasised span(s) {letters}")
        target = texts.get(ukey, targets.get(ukey))
        if target is None:
            raise SystemExit(f"{ukey}: no {lang} target text (UNPLACED? add to TEXTS)")
        spec = {"base": es["base"], "parts": list(zip(letters, supplied)), "text": None}
        entry = ovr.get(ukey) or {}
        entry[lang] = {"seg": build_seg(ukey, target, spec)}
        ovr[ukey] = entry
        built += 1

    print(f"validated {built} {lang} units ({len(targets)} PENDING covered)")
    if dry:
        print("--dry: overrides.json NOT written")
        return
    with open(OVR, "w", encoding="utf-8") as f:
        json.dump(ovr, f, ensure_ascii=False, indent=1)
    print(f"wrote {OVR}")


if __name__ == "__main__":
    main()
