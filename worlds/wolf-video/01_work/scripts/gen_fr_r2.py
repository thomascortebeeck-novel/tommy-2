#!/usr/bin/env python3
"""gen_fr_r2.py -- build the FR round-2 edit spec into 01_work/enable_edits.json.

FR's round 1 was GEOMETRY ONLY (22 fitRightBox items). Narrowing a box moves
where AE wraps it, which is the whole of her "wrong line break" complaint and
the six "go back to the previous version and reduce the font 1 to 2 points"
notes. So the FR pattern here is:

    restore the v1 box width (and v1 position) + reduce the font ~1.5pt
    + re-break on the lines she named, word-preservingly.

That is her stated ranking - a slightly smaller font beats a re-flowed
paragraph - applied only to the comps she wrote it on.

DEFERRED to the measured alignment pass: P&O Training_5 ("all bulletpoints
aligned to the middle of the icon") is pure geometry with no derivation
available from text layers alone; guessing a dy would just burn a render.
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
CYAN = [0, 0.616, 0.878]      # #009CDF, sampled off the EN reference
NAVY = [0, 0.208, 0.357]      # #00355B, sampled off the EN reference
LIGHT, REG, SEMI, BOLD = ("Titillium-Light", "Titillium-Regular",
                          "Titillium-Semibold", "Titillium-Bold")

cur = {c["comp"]: c for c in json.load(
    io.open(os.path.join(WORK, "dump_FR_cur.json"), encoding="utf-8"))["comps"]}
fro = {c["comp"]: c for c in json.load(
    io.open(os.path.join(WORK, "dump_FR_frozen.json"), encoding="utf-8"))["comps"]}
COMP = {}
for name in cur:
    p = name.split("_")
    COMP["%s_%s" % (p[-2], p[-1])] = name


def L(short, key, src=cur):
    for l in src[COMP[short]]["layers"]:
        if l.get("key") == key:
            return l
    raise SystemExit("no layer %s in %s" % (key, short))


E = []


def add(short, key, **kw):
    kw["comp"] = COMP[short]
    kw["layer"] = key
    E.append(kw)


def runs_for(text, spans, base=REG):
    """Runs that emphasise each (phrase, font) in `spans`, located by search."""
    marks = []
    for phrase, font in spans:
        i = text.find(phrase)
        if i < 0:
            raise SystemExit("phrase %r not in %r" % (phrase, text))
        marks.append((i, i + len(phrase), font))
    marks.sort()
    out, at = [], 0
    for a, b, f in marks:
        if a > at:
            out.append({"from": at, "to": a, "font": base})
        out.append({"from": a, "to": b, "font": f})
        at = b
    if at < len(text):
        out.append({"from": at, "to": len(text), "font": base})
    return out


def unnarrow(short, key, drop=1.5, reason=""):
    """Restore the v1 box width + position and take the font down a touch.

    This is the FR fix pattern: round 1 narrowed the box, AE re-wrapped, she
    complained. Widening back alone would re-introduce the container overflow
    the narrowing was for, so the font comes down by her own 1-2pt.
    """
    c, f = L(short, key), L(short, key, fro)
    if f.get("boxSize") and c.get("boxSize") and f["boxSize"][0] != c["boxSize"][0]:
        add(short, key, op="boxW", value=f["boxSize"][0],
            reason="%s: restore the v1 box width %d (round 1 narrowed it to %d, "
                   "which is what moved the line breaks)" % (reason, f["boxSize"][0],
                                                             c["boxSize"][0]))
    if f["pos"] != c["pos"]:
        add(short, key, op="moveXY", dx=round(f["pos"][0] - c["pos"][0], 1),
            dy=round(f["pos"][1] - c["pos"][1], 1), expect={"position": c["pos"]},
            reason="%s: restore the v1 position %s" % (reason, f["pos"]))
    if drop:
        # ABSOLUTE, with an expect. A relative fontScale re-applies on the
        # second (save-forcing) pass; that doubled 11 FR layers on 2026-08-31.
        add(short, key, op="fontSize",
            value=round(c["fontSize"] - drop, 2), expect={"fontSize": c["fontSize"]},
            reason="%s: reduce the font ~%.1fpt - her stated ranking, a smaller "
                   "font beats a re-flowed paragraph" % (reason, drop))


# ------------------------------------------------------------- Co-Visits_2
unnarrow("Co-Visits_2", "L6", 1.5, "Co-Visits_2 f350 ('enjeux is coming off')")

# ------------------------------------------------------------- Co-Visits_3
t = L("Co-Visits_3", "L4")["text"]
i = t.find("SUR LE TERRAIN")
add("Co-Visits_3", "L4", op="restyle",
    runs=[{"from": 0, "to": i, "font": LIGHT},
          {"from": i, "to": len(t), "font": SEMI}],
    reason="Co-Visits_3 f161: 'SUR LE TERRAIN' fully bold - the run started "
           "mid-phrase at 14")
add("Co-Visits_3", "L4", op="fillColor",
    runs=[{"from": i, "to": len(t), "color": CYAN}],
    reason="Co-Visits_3 f161: '...and in cyan' (#009CDF off the EN reference)")

# ------------------------------------------------------------- Co-Visits_4
old = L("Co-Visits_4", "L5")["text"]
t = old.replace("en gamme\ret améliorer", "en gamme et améliorer")
add("Co-Visits_4", "L5", op="rebreak", current=old, lines=t.split("\r"),
    reason="Co-Visits_4 f114: move 'et ameliorer' next to 'en gamme'")
add("Co-Visits_4", "L5", op="restyle",
    runs=runs_for(t, [("aident à présenter\rles produits", SEMI),
                      ("taux de conversion", SEMI)]),
    reason="Co-Visits_4 f114: bolden 'aident a presenter les produits' and "
           "'taux de conversion'")

# ------------------------------------------------------------- Co-Visits_5
unnarrow("Co-Visits_5", "L5", 1.5, "Co-Visits_5 f243 ('go back to version 1')")
old = L("Co-Visits_5", "L5")["text"]
t = old.replace("de vos clients et\rà faire", "de vos clients\ret à faire")
add("Co-Visits_5", "L5", op="rebreak", current=old, lines=t.split("\r"),
    reason="Co-Visits_5 f243: move 'et' to the next line so it stops coming off "
           "the white box")

# --------------------------------------------------- Lubriscan Oil Analysis_2
old = L("Lubriscan Oil Analysis_2", "L4")["text"]
t = "ANALYSE COMPLÈTE POUR\rTOUS LES TYPES DE VÉHICULES\rET D’APPLICATIONS"
add("Lubriscan Oil Analysis_2", "L4", op="rebreak", current=old, lines=t.split("\r"),
    reason="Lubriscan_2 f76: POUR up next to COMPLETE, ET down next to "
           "D'APPLICATIONS")

old = L("Lubriscan Oil Analysis_2", "L7")["text"]
t = ("Destinée aux voitures de tourisme,\rainsi qu’au transport, à l’exploitation "
     "minière, à la construction,\rau terrassement, à la sylviculture\ret à "
     "l’agriculture.")
add("Lubriscan Oil Analysis_2", "L7", op="rebreak", current=old, lines=t.split("\r"),
    reason="Lubriscan_2 f76: her three stated line moves in the white box")
unnarrow("Lubriscan Oil Analysis_2", "L7", 1.5, "Lubriscan_2 f76")

# --------------------------------------------------- Lubriscan Oil Analysis_5
old = L("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L5")["text"]
t = old.replace("durée de vie des équipements", "durée de vie\rdes équipements")
add("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L5", op="rebreak",
    current=old, lines=t.split("\r"),
    reason="Lubriscan_5 f323: move 'des equipements' to the next line - the 's' "
           "is being cut off")

old = L("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L19")["text"]
t = ("Consolidez les relations avec\rla clientèle grâce à des conseils\rbasés sur "
     "des données concrètes")
add("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L19", op="rebreak",
    current=old, lines=t.split("\r"),
    reason="Lubriscan_5 f323: 'avec' up next to 'relations', 'conseils' next to "
           "'a des', so 'concretes' stops coming off the box")

# ------------------------------------------------------------ P&O Training_3
unnarrow("P&O Training_3", "L5", 1.5,
         "P&O_3 f143 (move 'contenu' next to 'avec un')")

# ------------------------------------------------------------ P&O Training_4
old = L("P&O Training_4", "L5")["text"]
t = old.replace("qu’ils transmettent les connaissances",
                "qu’ils transmettent\rles connaissances")
add("P&O Training_4", "L5", op="rebreak", current=old, lines=t.split("\r"),
    reason="P&O_4 f71: 'qu'ils transmettent' on line 2, 'les connaissances en "
           "interne.' on line 3")
f = L("P&O Training_4", "L5", fro)
add("P&O Training_4", "L5", op="boxW", value=f["boxSize"][0],
    reason="P&O_4 f71: restore the v1 box width %d so the wider lines fit" % f["boxSize"][0])
add("P&O Training_4", "L5", op="fontSize",
    value=round(L("P&O Training_4", "L5")["fontSize"] * 1.035, 2),
    expect={"fontSize": L("P&O Training_4", "L5")["fontSize"]},
    reason="P&O_4 f71: '...increase font size making sure text stays within the "
           "white box'")
old = L("P&O Training_4", "L8")["text"]
add("P&O Training_4", "L8", op="rebreak", current=old,
    lines=["FORMATION", "DES FORMATEURS"],
    reason="P&O_4 f71: split the headline in 2 lines")

# ------------------------------------------------------- Technical Services_1
old = L("Technical Services_1", "L10")["text"]
t = old.replace("contre les retours, les litiges",
                "contre les retours,\rles litiges")
add("Technical Services_1", "L10", op="rebreak", current=old, lines=t.split("\r"),
    reason="TS_1 f187: 'contre les retours,' on line 2, 'les litiges autour de la "
           "garantie' on the next")
unnarrow("Technical Services_1", "L10", 1.5, "TS_1 f187")

# ------------------------------------------------------- Technical Services_2
old = L("Technical Services_2", "L4")["text"]
t = old.replace("avisées\ret une assistance", "avisées et une assistance")
add("Technical Services_2", "L4", op="rebreak", current=old, lines=t.split("\r"),
    reason="TS_2 f233: move 'et une assistance' next to 'avisees'")
add("Technical Services_2", "L4", op="restyle",
    runs=runs_for(t, [("recommandations de produits avisées", SEMI),
                      ("une assistance", SEMI)]),
    reason="TS_2 f233: 'recommandations' fully bold (only half was) and "
           "'une assistance' fully bold")
unnarrow("Technical Services_2", "L4", 0, "TS_2 f233")

# ------------------------------------------------------- Technical Services_3
t = L("Technical Services_3", "L14")["text"]
add("Technical Services_3", "L14", op="restyle",
    runs=runs_for(t, [("48 HEURES", BOLD)], base=REG),
    reason="TS_3 f132: '48 HEURES' bold, 'QUATRE LANGUES' not bold")
i = t.find("QUATRE LANGUES")
add("Technical Services_3", "L14", op="fillColor",
    runs=[{"from": i, "to": i + len("QUATRE LANGUES"), "color": NAVY}],
    reason="TS_3 f132: 'QUATRE LANGUES' navy blue as it was (#00355B off the EN "
           "reference)")
unnarrow("Technical Services_3", "L5", 2.0,
         "TS_3 f132 ('go back to previous version ... equipe coming off')")

# -------------------------------------------------------------------- PTA_1
old = L("PTA_1", "L9")["text"]
t = old.replace("facilement.\rGardez un niveau", "facilement. Gardez un\rniveau")
add("PTA_1", "L9", op="rebreak", current=old, lines=t.split("\r"),
    reason="PTA_1 f114: move 'Gardez un' up after 'facilement.' to kill the empty "
           "space; the rest kept as is")
unnarrow("PTA_1", "L9", 1.5, "PTA_1 f114")

# -------------------------------------------------------------------- PTA_2
old = L("PTA_2", "L5")["text"]
t = ("Les modules couvrent la\rtechnologie de lubrification,\rles segments de "
     "véhicules\ret la gamme de produits.")
add("PTA_2", "L5", op="rebreak", current=old, lines=t.split("\r"),
    reason="PTA_2 f132: her four stated lines. 'de produits' was never actually "
           "deleted - it was orphaned by the wrap, which is what she saw")
unnarrow("PTA_2", "L5", 1.5, "PTA_2 f132")

# -------------------------------------------------------------------- PTA_3
t = L("PTA_3", "L8")["text"]
i = t.find("TOUJOURS À JOUR")
add("PTA_3", "L8", op="fillColor",
    runs=[{"from": i, "to": len(t), "color": NAVY}],
    reason="PTA_3 f270: 'TOUJOURS A JOUR' kept as it was, in navy blue")
old = L("PTA_3", "L4")["text"]
t = old.replace("de gamme\ret informations", "de gamme et informations")
add("PTA_3", "L4", op="rebreak", current=old, lines=t.split("\r"),
    reason="PTA_3 f270: 'et informations techniques.' must fit next to 'gamme'")
unnarrow("PTA_3", "L4", 1.5, "PTA_3 f270")

# -------------------------------------------------------------------- PTA_4
old = L("PTA_4", "L4")["text"]
t = ("Idéal pour compenser la rotation\rde personnel et conserver des "
     "connaissances cohérentes\rau sein des équipes, tant sur le plan\rtechnique "
     "que sur les produits.")
add("PTA_4", "L4", op="rebreak", current=old, lines=t.split("\r"),
    reason="PTA_4 f248: 'coherentes' next to 'connaissances', then 'produits.' "
           "sits next to 'sur les'")
unnarrow("PTA_4", "L4", 1.5, "PTA_4 f248")

spec = {"lang": "FR", "dryRun": True,
        "_note": "WL ENABLE round 2 - FR. Generated by gen_fr_r2.py. Pattern: "
                 "restore the v1 box width round 1 narrowed, drop the font ~1.5pt, "
                 "and re-break word-preservingly on her stated lines. DEFERRED to "
                 "the measured alignment pass: P&O Training_5 f326 (all "
                 "bulletpoints centred on their icons) - pure geometry, not "
                 "derivable from text layers.",
        "edits": E}
with io.open(os.path.join(WORK, "enable_edits.json"), "w", encoding="utf-8") as fh:
    fh.write(json.dumps(spec, ensure_ascii=False, indent=1))
print("FR: %d edits over %d comps" % (len(E), len({e["comp"] for e in E})))
