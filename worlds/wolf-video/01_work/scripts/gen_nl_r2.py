#!/usr/bin/env python3
"""gen_nl_r2.py -- build the NL round-2 edit spec into 01_work/enable_edits.json.

Generated, not hand-written, because every restore shifts character offsets and
the style runs are addressed BY offset. Hand-counting them is how round 1 lost
"POLARIS Laboratories(R)"'s bold. The rules encoded here:

  * a restore targets the v1 (frozen_0827) string, with only the break
    characters moved to where the reviewer asked. A space<->\\r swap keeps the
    length identical, so the v1 style runs remain valid verbatim.
  * where the target is NOT v1 (a genuine reword she asked for), the runs are
    re-derived by SEARCHING for the phrase that should be emphasised, never by
    reusing a stale offset.
  * cyan is [0,0.616,0.878] - sampled off the EN reference frame (#009CDF),
    not guessed from the palette.
"""
import io
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CYAN = [0, 0.616, 0.878]
LIGHT, REG, SEMI = "Titillium-Light", "Titillium-Regular", "Titillium-Semibold"

cur = {c["comp"]: c for c in json.load(
    io.open(os.path.join(WORK, "dump_NL_cur.json"), encoding="utf-8"))["comps"]}
fro = {c["comp"]: c for c in json.load(
    io.open(os.path.join(WORK, "dump_NL_frozen.json"), encoding="utf-8"))["comps"]}

COMP = {}
for name in cur:
    parts = name.split("_")
    COMP["%s_%s" % (parts[-2], parts[-1])] = name


def layer(short, key, src=cur):
    for l in src[COMP[short]]["layers"]:
        if l.get("key") == key:
            return l
    raise SystemExit("no layer %s in %s" % (key, short))


def v1runs(short, key):
    """The v1 style runs, as restyle input."""
    return [{"from": r["from"], "to": r["to"], "font": r["font"]}
            for r in layer(short, key, fro)["runs"]]


def bold_phrase(text, phrase, base=REG, em=SEMI):
    """Runs that emphasise `phrase` inside `text`, found by search."""
    i = text.find(phrase)
    if i < 0:
        raise SystemExit("phrase %r not in %r" % (phrase, text))
    out = []
    if i:
        out.append({"from": 0, "to": i, "font": base})
    out.append({"from": i, "to": i + len(phrase), "font": em})
    if i + len(phrase) < len(text):
        out.append({"from": i + len(phrase), "to": len(text), "font": base})
    return out


E = []


def add(short, key, **kw):
    kw["comp"] = COMP[short]
    kw["layer"] = key
    E.append(kw)


# ---------------------------------------------------------------- outros x5
# Round 1 dropped NAAR from all five, and mangled the bold run with it:
# the emphasis landed on "DMENU\rTE " instead of on HOOFDMENU, which is the
# second half of her PTA_6 note.
OUTRO_OLD = "OM \rHET HOOFDMENU\rTE GAAN"
OUTRO_NEW = "OM NAAR\rHET HOOFDMENU\rTE GAAN"
i = OUTRO_NEW.find("HOOFDMENU")
OUTRO_RUNS = [{"from": 0, "to": i, "font": LIGHT},
              {"from": i, "to": i + 9, "font": SEMI},
              {"from": i + 9, "to": len(OUTRO_NEW), "font": LIGHT}]
for short in ("Co-Visits_7", "Lubriscan Oil Analysis_6", "P&O Training_6",
              "PTA_6", "Technical Services_6"):
    add(short, "L4", op="text", current=OUTRO_OLD, new=OUTRO_NEW,
        reason="%s: 'You removed words' - restore NAAR" % short)
    add(short, "L4", op="restyle", runs=OUTRO_RUNS,
        reason="%s: HOOFDMENU all bold, TE not (PTA_6 f200); the run had to be "
               "re-set anyway because restoring NAAR shifts every offset" % short)

# ------------------------------------------------- top-left service name x2
# "Inbox technische (line 2) diensten (line 3). Apply to all of these videos."
# Lives in the SHARED header precomps: Light (TS_1, TS_6) and Dark (TS_2, _3,
# _4, _5). NL Technical Services_4 is APPROVED and will therefore get a new
# version - accepted deliberately, because leaving _4 behind would ship NL with
# two different service names. Reported to Thomas.
HDR_OLD = "ENABLE\rINBOX\rTECHNISCHE DIENSTEN"
HDR_NEW = ["ENABLE", "INBOX TECHNISCHE", "DIENSTEN"]
add("Technical Services_1", "HEADER_Technical Services_Light_EN|L1",
    op="rebreak", current=HDR_OLD, lines=HDR_NEW, shared=True,
    reason="TS_1 f158: split the top-left service name; shared Light header "
           "(TS_1, TS_6)")
add("Technical Services_2", "HEADER_Technical Services_Dark_EN|L1",
    op="rebreak", current=HDR_OLD, lines=HDR_NEW, shared=True,
    reason="TS_2 f0: same split; shared Dark header (TS_2,_3,_4,_5) - this is "
           "the edit that also re-versions the APPROVED TS_4")

# ------------------------------------------------------------------- PTA_1
t = "Versnel de inwerkperiode\rvan nieuwe medewerkers.\rHou kennis op peil,\rook wanneer je team groeit\rof verandert."
add("PTA_1", "L9", op="text", current=layer("PTA_1", "L9")["text"], new=t,
    reason="PTA_1 f260: restore 'medewerkers' after 'nieuwe' (v1 text, break "
           "moved after it)")
add("PTA_1", "L9", op="restyle", runs=v1runs("PTA_1", "L9"),
    reason="PTA_1: v1 style runs - the target is v1 with one space->CR swap, "
           "so the offsets are unchanged")

# ------------------------------------------------------------ P&O Training_1
t = "Minder foute aanbevelingen,\rminder  retours, meer\rzelfvertrouwen voor je personeel"
add("P&O Training_1", "L10", op="text",
    current=layer("P&O Training_1", "L10")["text"], new=t,
    reason="P&O_1 f152: back to v1 and move 'meer' up next to 'retours' so "
           "'personeel' stops coming off the box")
add("P&O Training_1", "L10", op="restyle", runs=v1runs("P&O Training_1", "L10"),
    reason="P&O_1: v1 style runs (same length as v1)")

# ------------------------------------------------------------ P&O Training_4
old = layer("P&O Training_4", "L4")["text"]
t = old.replace("en hou de kennis", "en behoud de kennis")
add("P&O Training_4", "L4", op="text", current=old, new=t, allowWordLoss=True,
    reason="P&O_4 f223: replace 'en hou' with 'en behoud' (instructed wording "
           "change, hence the word-loss waiver)")
add("P&O Training_4", "L4", op="restyle", runs=bold_phrase(t, "en behoud", REG, SEMI),
    reason="P&O_4 f223: '...and make it bold'")

# ------------------------------------------------------- Technical Services_1
old = layer("Technical Services_1", "L8")["text"]
add("Technical Services_1", "L8", op="text", current=old,
    new=old.replace("rechtstreeks naar onze", "rechtstreeks aan onze"),
    allowWordLoss=True,
    reason="TS_1 f158: first bulletpoint, replace 'naar onze' with 'aan onze'")

# ------------------------------------------------------- Technical Services_2
t = "Neem contact op met Wolf-\rspecialisten voor deskundig\rproductadvies en\rtechnische ondersteuning."
add("Technical Services_2", "L4", op="text",
    current=layer("Technical Services_2", "L4")["text"], new=t,
    reason="TS_2 f128: restore the dropped 'Wolf-' and use her four lines")
add("Technical Services_2", "L4", op="restyle",
    runs=bold_phrase(t, "Wolf-\rspecialisten", REG, SEMI),
    reason="TS_2: re-emphasise the specialist name after the restore")

# ------------------------------------------------------- Technical Services_3
# "languages need to be aligned to the middle of the icon. Move all of them
# lower" - round 1 shrank both labels 82.16 -> 55.2 and lifted them ~85px.
# Restoring the v1 size and position is the same class as DE's explicit
# "go back to previous version" on this comp.
for key in ("L12", "L13"):
    c, f = layer("Technical Services_3", key), layer("Technical Services_3", key, fro)
    add("Technical Services_3", key, op="fontSize", value=f["fontSize"],
        expect={"fontSize": c["fontSize"]},
        reason="TS_3 f135: restore the v1 label size %.2f (round 1 shrank it to "
               "%.2f unasked)" % (f["fontSize"], c["fontSize"]))
    add("Technical Services_3", key, op="moveXY",
        dx=round(f["pos"][0] - c["pos"][0], 1), dy=round(f["pos"][1] - c["pos"][1], 1),
        expect={"position": c["pos"]},
        reason="TS_3 f135: move lower onto the icon centre - v1 position %s" % f["pos"])

# ------------------------------------------------------- Technical Services_5
t = "Beantwoord vragen\rvan klanten met vertrouwen"
add("Technical Services_5", "Tech Support_Benefits_EN|L11", op="text",
    current=layer("Technical Services_5", "Tech Support_Benefits_EN|L11")["text"],
    new=t,
    reason="TS_5 f208: restore 'vragen van klanten' on her two lines (she typed "
           "'vertouwen'; the correct Dutch spelling is kept)")

# ------------------------------------------------- Lubriscan Oil Analysis_1
t = "Analyses van laboratoriumkwaliteit\rdoor POLARIS Laboratories®."
add("Lubriscan Oil Analysis_1", "L9", op="text",
    current=layer("Lubriscan Oil Analysis_1", "L9")["text"], new=t,
    reason="Lubriscan_1 f320: restore 'laboratoriumkwaliteit' on her two lines")
add("Lubriscan Oil Analysis_1", "L9", op="restyle",
    runs=bold_phrase(t, "POLARIS Laboratories®", REG, SEMI),
    reason="Lubriscan_1: POLARIS Laboratories(R) is the emphasised mark - it "
           "already lost its bold once to an offset-blind retype")

# ------------------------------------------------- Lubriscan Oil Analysis_5
t = "Beperk stilstand en verleng\rde levensduur van materieel"
add("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L5", op="text",
    current=layer("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L5")["text"],
    new=t,
    reason="Lubriscan_5 f341: restore 'levensduur van' and move 'verleng' up to "
           "line 1")
add("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L5", op="restyle",
    runs=v1runs("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L5"),
    reason="Lubriscan_5: v1 runs (target is v1 with a CR<->space swap)")

t = "Bewijs de kracht van\rsmeermiddelen met\rconcrete data"
add("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L12", op="text",
    current=layer("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L12")["text"],
    new=t,
    reason="Lubriscan_5 f191: restore 'kracht van' and use her three lines")
add("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L12", op="restyle",
    runs=v1runs("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L12"),
    reason="Lubriscan_5: v1 runs")

# ---------------------------------------------------------------- Co-Visits_2
t = "Onze experts sluiten zich aan\rbij je klantenbezoeken en\rondersteunen je salesteam ter plaatse\rmet technische en\rcommerciële expertise."
add("Co-Visits_2", "L7", op="text", current=layer("Co-Visits_2", "L7")["text"],
    new=t,
    reason="Co-Visits_2: restore 'technische en' - the round-1 edit that this "
           "whole class comes from - while keeping the break she asked for")
add("Co-Visits_2", "L7", op="restyle", runs=v1runs("Co-Visits_2", "L7"),
    reason="Co-Visits_2: v1 runs (target is v1 with one space->CR swap)")

t = "Samen stemmen we de doelen\ren frequentie van de bezoeken\raf op jouw doelstellingen."
add("Co-Visits_2", "L6", op="text", current=layer("Co-Visits_2", "L6")["text"],
    new=t, allowWordLoss=True,
    reason="Co-Visits_2 f329: her wording 'Samen stemmen we de doelen frequentie "
           "van de bezoeken'. NB the conjunction 'en' is added to keep the Dutch "
           "grammatical - the one word here that she did not type. FLAG FOR THOMAS.")
add("Co-Visits_2", "L6", op="restyle",
    runs=bold_phrase(t, "de doelen\ren frequentie van de bezoeken", REG, SEMI),
    reason="Co-Visits_2: keep the middle phrase emphasised as v1 had it")

# ---------------------------------------------------------------- Co-Visits_5
t = "Elk bezoek helpt je team\rom de noden van klanten\rin kaart te brengen en de juiste\rproducten, tools en diensten\rvoor te stellen."
add("Co-Visits_5", "L5", op="text", current=layer("Co-Visits_5", "L5")["text"],
    new=t,
    reason="Co-Visits_5 f194: restore 'en diensten' next to 'tools'")
add("Co-Visits_5", "L5", op="restyle", runs=v1runs("Co-Visits_5", "L5"),
    reason="Co-Visits_5: v1 runs")

h = layer("Co-Visits_5", "L8")["text"]
add("Co-Visits_5", "L8", op="fillColor",
    runs=[{"from": h.find("TOTAALOPLOSSINGEN"),
           "to": h.find("TOTAALOPLOSSINGEN") + len("TOTAALOPLOSSINGEN"),
           "color": CYAN}],
    reason="Co-Visits_5 f194: make TOTAALOPLOSSINGEN cyan - #009CDF sampled off "
           "the EN reference frame, not picked from the palette")

# ---------------------------------------------------------------- Co-Visits_6
t = "Bouw praktijkervaring\rop in het werkveld"
add("Co-Visits_6", "CoVisits_Benefits_EN|L8", op="rebreak",
    current=layer("Co-Visits_6", "CoVisits_Benefits_EN|L8")["text"],
    lines=t.split("\r"),
    reason="Co-Visits_6 f336: bulletpoint 2 on her two lines")
add("Co-Visits_6", "CoVisits_Benefits_EN|L8", op="restyle",
    runs=bold_phrase(t, "het werkveld", REG, SEMI),
    reason="Co-Visits_6 f336: '...make sure het werkveld is bolden'")

t = "Versnel de adoptie van producten,\rassortimenten, en het merk"
add("Co-Visits_6", "CoVisits_Benefits_EN|L14", op="text",
    current=layer("Co-Visits_6", "CoVisits_Benefits_EN|L14")["text"], new=t,
    reason="Co-Visits_6 f336: bulletpoint 4 - restore the dropped 'producten,' "
           "and use her two lines")
add("Co-Visits_6", "CoVisits_Benefits_EN|L14", op="restyle",
    runs=bold_phrase(t, "Versnel", REG, SEMI),
    reason="Co-Visits_6: keep 'Versnel' emphasised")

old = layer("Co-Visits_6", "CoVisits_Benefits_EN|L17")["text"]
t = old.replace("\ren niet alleen", "\rniet alleen")
add("Co-Visits_6", "CoVisits_Benefits_EN|L17", op="text", current=old, new=t,
    allowWordLoss=True,
    reason="Co-Visits_6 f336: 'Remove en in the last bulletpoint'")
add("Co-Visits_6", "CoVisits_Benefits_EN|L17", op="restyle",
    runs=bold_phrase(t, "Verkoop totaaloplossingen,", REG, SEMI),
    reason="Co-Visits_6: re-set the emphasis after the removal shifted offsets")

# "Increase font size by 1-2 points of all bulletpoints" - applied uniformly,
# because sibling bullet rows must stay ONE size (Thomas's standing rule).
for k in ("L5", "L8", "L11", "L14", "L17"):
    key = "CoVisits_Benefits_EN|" + k
    fs = layer("Co-Visits_6", key)["fontSize"]
    add("Co-Visits_6", key, op="fontSize", value=round(fs + 1.5, 2),
        expect={"fontSize": fs},
        reason="Co-Visits_6 f336: +1.5pt on every bulletpoint, uniformly")

spec = {"lang": "NL", "dryRun": True,
        "_note": "WL ENABLE round 2 - NL. Generated by gen_nl_r2.py. Restores "
                 "target the v1 string with break characters moved, so the v1 "
                 "style runs stay valid; genuine rewordings re-derive their runs "
                 "by search. DEFERRED to a measured second pass (needs the icon "
                 "geometry off a frame): Lubriscan_5 last bulletpoint 'move "
                 "lower onto the icon centre' and Co-Visits_6 'aligned to the "
                 "middle of the checkmark icon'.",
        "edits": E}
with io.open(os.path.join(WORK, "enable_edits.json"), "w", encoding="utf-8") as fh:
    fh.write(json.dumps(spec, ensure_ascii=False, indent=1))
print("NL: %d edits over %d comps" % (len(E), len({e["comp"] for e in E})))
