#!/usr/bin/env python3
"""gen_iteru_r2.py LANG -- build the IT / ES / RU round-2 edit spec.

Same contract as gen_nl_r2.py and gen_fr_r2.py: word-preserving rebreaks, runs
located by search, and an explicit allowWordLoss wherever the reviewer asked for
a deletion or a rewording.

DEFERRED to the measured alignment pass (pure geometry - the icon centre is not
derivable from the text layers, and guessing a dy only burns a render):
  IT  P&O Training_5, Lubriscan Oil Analysis_5, Technical Services_3 labels,
      Co-Visits_6  -- the "aligned to the middle of the icon" half of each note
  ES  P&O Training_4 f82 (text centred on its checkmark icon)
  RU  Technical Services_3 -- its ONLY note is alignment, so the whole comp waits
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
NAVY = [0, 0.208, 0.357]
REG, SEMI, BOLD = "Titillium-Regular", "Titillium-Semibold", "Titillium-Bold"

LANG = sys.argv[1].upper()
cur = {c["comp"]: c for c in json.load(
    io.open(os.path.join(WORK, "dump_%s_cur.json" % LANG), encoding="utf-8"))["comps"]}
try:
    fro = {c["comp"]: c for c in json.load(
        io.open(os.path.join(WORK, "dump_%s_frozen.json" % LANG), encoding="utf-8"))["comps"]}
except IOError:
    fro = {}
COMP = {}
for name in cur:
    p = name.split("_")
    COMP["%s_%s" % (p[-2], p[-1])] = name

E = []


def L(short, key, src=None):
    src = cur if src is None else src
    for l in src[COMP[short]]["layers"]:
        if l.get("key") == key:
            return l
    raise SystemExit("no layer %s in %s" % (key, short))


def add(short, key, **kw):
    kw["comp"] = COMP[short]
    kw["layer"] = key
    E.append(kw)


def runs_for(text, spans, base=REG):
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


def unnarrow(short, key, drop, reason):
    c, f = L(short, key), L(short, key, fro)
    if f.get("boxSize") and c.get("boxSize") and f["boxSize"][0] != c["boxSize"][0]:
        add(short, key, op="boxW", value=f["boxSize"][0],
            reason="%s: restore the v1 box width %d (round 1 narrowed it to %d, "
                   "which is what moved the wrap)" % (reason, f["boxSize"][0],
                                                      c["boxSize"][0]))
    if f["pos"] != c["pos"]:
        add(short, key, op="moveXY", dx=round(f["pos"][0] - c["pos"][0], 1),
            dy=round(f["pos"][1] - c["pos"][1], 1), expect={"position": c["pos"]},
            reason="%s: restore the v1 position %s" % (reason, f["pos"]))
    if drop:
        # ABSOLUTE size with an expect, never a relative fontScale: the apply
        # has to be run twice per language (AE will not save a project it just
        # opened), and a multiplicative op with no guard applies AGAIN on the
        # second pass. That is exactly what doubled 11 FR layers on 2026-08-31.
        add(short, key, op="fontSize",
            value=round(c["fontSize"] - drop, 2), expect={"fontSize": c["fontSize"]},
            reason="%s: reduce the font ~%.1fpt (a smaller font beats a re-flowed "
                   "paragraph)" % (reason, drop))


def rebreak(short, key, old_frag, new_frag, reason):
    old = L(short, key)["text"]
    t = old.replace(old_frag, new_frag)
    if t == old:
        raise SystemExit("rebreak no-op on %s %s: %r not found" % (short, key, old_frag))
    add(short, key, op="rebreak", current=old, lines=t.split("\r"), reason=reason)
    return t


# =====================================================================  IT
if LANG == "IT":
    # PTA_1 f141 - a dictated replacement of the whole bulletpoint.
    old = L("PTA_1", "L8")["text"]
    t = ("Forma i tuoi team su tutte le tecnologie riguardanti il mondo della "
         "lubrificazione e sulla gamma di prodotti online, senza interferire con "
         "le operazioni quotidiane.")
    add("PTA_1", "L8", op="text", current=old, new=t, allowWordLoss=True,
        reason="PTA_1 f141: her dictated replacement for bulletpoint 1")
    add("PTA_1", "L8", op="restyle",
        runs=runs_for(t, [("Forma i tuoi team", SEMI)]),
        reason="PTA_1: keep the opening phrase emphasised after the replacement")

    # P&O Training_5 f354 - three explicit edits; the alignment half is deferred.
    old = L("P&O Training_5", "P&O Training_Benefits_EN|L5")["text"]
    add("P&O Training_5", "P&O Training_Benefits_EN|L5", op="text", current=old,
        new="Aiuta i team a rispondere alle domande", allowWordLoss=True,
        reason="P&O_5 f354: remove 'senza trasmetterle a livelli superiori' from "
               "bulletpoint 1")
    rebreak("P&O Training_5", "P&O Training_Benefits_EN|L14",
            "consigli\rerrati, i resi\re i reclami", "consigli errati,\ri resi e i reclami",
            "P&O_5 f354: 'errati,' next to 'consigli', 'i resi e i reclami' together "
            "on line 2")
    rebreak("P&O Training_5", "P&O Training_Benefits_EN|L17",
            "del tuo\rteam,", "del tuo team,\r",
            "P&O_5 f354: 'team,' next to 'tuo' on the previous line")

    # Technical Services_3 f183
    old = L("Technical Services_3", "L14")["text"]
    t = "RISPOSTE 48 ORE,\rQUATTRO LINGUE"
    add("Technical Services_3", "L14", op="text", current=old, new=t,
        allowWordLoss=True,
        reason="TS_3 f183: 'RISPOSTE 48 ORE,' on one line and QUATTRO LINGUE back")
    i = t.find("QUATTRO LINGUE")
    add("Technical Services_3", "L14", op="restyle",
        runs=[{"from": 0, "to": i, "font": BOLD},
              {"from": i, "to": len(t), "font": REG}],
        reason="TS_3 f183: 'RISPOSTE 48 ORE,' bold, 'QUATTRO LINGUE' regular")
    add("Technical Services_3", "L14", op="fillColor",
        runs=[{"from": 0, "to": i, "color": CYAN},
              {"from": i, "to": len(t), "color": NAVY}],
        reason="TS_3 f183: headline cyan, QUATTRO LINGUE navy blue as before")
    for key in ("L12", "L13"):
        c, f = L("TS3", key) if False else L("Technical Services_3", key), \
               L("Technical Services_3", key, fro)
        add("Technical Services_3", key, op="fontSize", value=f["fontSize"],
            expect={"fontSize": c["fontSize"]},
            reason="TS_3 f183: restore the v1 label size %.0f (round 1 shrank it to "
                   "%.0f)" % (f["fontSize"], c["fontSize"]))
        add("Technical Services_3", key, op="moveXY",
            dx=round(f["pos"][0] - c["pos"][0], 1),
            dy=round(f["pos"][1] - c["pos"][1], 1), expect={"position": c["pos"]},
            reason="TS_3 f183: 'move all of them down' - the v1 position %s" % f["pos"])

    # Technical Services_4 f204
    rebreak("Technical Services_4", "L9",
            "nel caso in cui\rfosse necessario consultarli nuovamente.",
            "nel caso in cui fosse necessario\rconsultarli nuovamente.",
            "TS_4 f204: 'fosse necessario' next to 'cui', 'consultarli nuovamente.' "
            "on the last line")

    # Lubriscan Oil Analysis_2 f134
    old = L("Lubriscan Oil Analysis_2", "L7")["text"]
    t = old.rstrip() + ", edilizio, della movimentazione terra, forestale e agricolo."
    add("Lubriscan Oil Analysis_2", "L7", op="text", current=old, new=t,
        reason="Lubriscan_2 f134: 'after Off-Road add edilizio, della "
               "movimentazione terra, forestale e agricolo.' - restoring the "
               "sentence round 1 took out. FLAG: appended verbatim as dictated; "
               "the v1 phrasing had these sectors after 'dei settori dei "
               "trasporti, minerario,'")
    h = L("Lubriscan Oil Analysis_2", "L4")["text"]
    i = h.find("SU TUTTI I VEICOLI")
    add("Lubriscan Oil Analysis_2", "L4", op="fillColor",
        runs=[{"from": i, "to": len(h), "color": NAVY}],
        reason="Lubriscan_2 f134: 'SU TUTTI I VEICOLI' navy blue as it was")
    add("Lubriscan Oil Analysis_2", "L4", op="moveXY", dx=0, dy=40,
        expect={"position": L("Lubriscan Oil Analysis_2", "L4")["pos"]},
        reason="Lubriscan_2 f134: move the headline a bit lower")

    # Lubriscan Oil Analysis_5 f354 (break half only)
    rebreak("Lubriscan Oil Analysis_5", "Lubriscan_Benefits_EN|L12",
            "del lubrificante\rcon dati reali", "del\rlubrificante con dati reali",
            "Lubriscan_5 f354: 'con dati reali' onto the second line next to "
            "'lubrificante'")

    # Co-Visits_6 f139 (break half only)
    rebreak("Co-Visits_6", "CoVisits_Benefits_EN|L8",
            "pratiche\rsul campo", "pratiche sul campo",
            "Co-Visits_6 f139: 'sul campo' next to 'pratiche'")

# =====================================================================  ES
elif LANG == "ES":
    unnarrow("P&O Training_2", "L4", 1.5,
             "P&O_2 f242 ('go back to the previous version', 'tecnicos' coming off)")
    unnarrow("P&O Training_4", "L4", 1.5,
             "P&O_4 f193 ('tecnicos' and 'mantenlos' coming off the white box)")
    old = L("P&O Training_4", "L8")["text"]
    add("P&O Training_4", "L8", op="rebreak", current=old,
        lines=["FORMACIÓN", "DE FORMADORES"],
        reason="P&O_4 f82: split the headline in 2 lines")

# =====================================================================  RU
elif LANG == "RU":
    # PTA_2 f87 - the paragraph is ALREADY authored as her 4 lines; what she is
    # seeing is line 1 overflowing the 1158 box at 63pt and pushing
    # "технологии" onto line 3. So the fix is size, not a re-break - and that
    # is exactly her stated ranking elsewhere.
    add("PTA_2", "L5", op="fontSize",
        value=round(L("PTA_2", "L5")["fontSize"] * 0.95, 2),
        expect={"fontSize": L("PTA_2", "L5")["fontSize"]},
        reason="PTA_2 f87: bring 'технологии' back onto line 2 by making line 1 "
               "fit its box (63 -> ~59.9pt); the four authored lines are already "
               "the ones she asks for")

spec = {"lang": LANG, "dryRun": True,
        "_note": "WL ENABLE round 2 - %s. Generated by gen_iteru_r2.py. See the "
                 "module docstring for what was deferred to the measured "
                 "alignment pass." % LANG,
        "edits": E}
with io.open(os.path.join(WORK, "enable_edits.json"), "w", encoding="utf-8") as fh:
    fh.write(json.dumps(spec, ensure_ascii=False, indent=1))
print("%s: %d edits over %d comps" % (LANG, len(E), len({e["comp"] for e in E})))
