#!/usr/bin/env python3
"""Champion products only: which frames are fully translated, per language?

One row per deliverable Champion frame, one column per language, each cell a
verdict.  This is the single table that answers "what is still missing" --
instead of re-deriving it from four files (workbook CSV, import report,
inventory, not_delivered) every time someone asks.

Renderability and translation are separate questions, so they are separate
columns: "renders now" says whether the frame is in the CH batch (frames
outside it are waiting on the artwork ask, task #7); the language columns say
what the deck gave us.

Verdicts, in precedence order:
    EMPTY-DECK      deck row exists but its translation cell is blank
    LINE-MISMATCH   translation line count differs from EN; nothing placed
    DRIFT           deck EN does not match the video EN; line kept English
    PARTIAL         some lines placed, some not
    OK              every deck line for this frame was placed

    python scripts/report_champion_coverage.py
"""
import collections
import csv
import io
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INV = os.path.join(BASE, "inventory")
WB = os.path.join(BASE, "workbooks-client")
OUT = os.path.join(BASE, "delivery", "_reports")

LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
PRODUCT_PROJECTS = {
    "CH_e_pulse", "CH_Product_Pro_Racing", "CH_Product_Coolant_Gear",
    "CH_Product_Engine_oil_HD", "CH_Product_OEM_Specific",
    "CH_Product_Motion_graphics",
}
FRAME_NAMED = re.compile(r"_\d+(-[A-Za-z0-9&+ ]+)?$")
REPORT_LINE = re.compile(r"^(\w+)\s+(.*?)\s*\|")


def champion_comps():
    """comp -> project, for deliverable frames of the 6 product projects."""
    out = {}
    for proj in sorted(PRODUCT_PROJECTS):
        path = os.path.join(INV, proj + ".json")
        if not os.path.exists(path):
            continue
        doc = json.load(open(path, encoding="utf-8"))
        for ly in doc["layers"]:
            for u in ly["usages"]:
                root = u["root"]
                if FRAME_NAMED.search(root):
                    out[root] = proj
    return out


def render_set():
    """Comps the CH batch actually renders -- the manifest is ground truth.
    (delivery/_reports/renderable.csv predates the ae-work footage fix and
    says 124 frames are blocked that have in fact rendered; do not use it.)"""
    path = os.path.join(BASE, "jobs_ch_manifest.json")
    if os.path.exists(path):
        man = json.load(open(path, encoding="utf-8"))
        return {k.split("|")[1] for k in man}
    path = os.path.join(BASE, "jobs_ch.json")
    if os.path.exists(path):
        doc = json.load(open(path, encoding="utf-8"))
        return {j["comp"] for j in doc["jobs"]}
    return set()


def read_report(lang, comps):
    """comp -> Counter of verdicts, Champion deliverable frames only."""
    path = os.path.join(WB, "_import_%s.txt" % lang)
    per = collections.defaultdict(collections.Counter)
    for line in io.open(path, encoding="utf-8").read().splitlines():
        m = REPORT_LINE.match(line)
        if not m:
            continue
        verdict, comp = m.group(1), m.group(2)
        if comp in comps:
            per[comp][verdict] += 1
    return per


def read_units(lang, comps):
    """comp -> (units, translated units) from the applied workbook."""
    per = collections.defaultdict(lambda: [0, 0])
    with io.open(os.path.join(WB, "%s.csv" % lang),
                 encoding="utf-8-sig") as fh:
        for r in csv.DictReader(fh):
            comp = r["comp"]
            if comp not in comps:
                continue
            per[comp][0] += 1
            tr_col = [k for k in r if k.startswith("translation")][0]
            if (r[tr_col] or "").strip():
                per[comp][1] += 1
    return per


def cell_verdict(comp, rep, units):
    c = rep.get(comp, collections.Counter())
    placed = sum(v for k, v in c.items() if k.startswith("matched"))
    if c["empty"] and not placed and not c["unmatched_line"]:
        return "EMPTY-DECK"
    if c["break_mismatch"] and not placed:
        return "LINE-MISMATCH"
    if c["unmatched_line"] and not placed:
        return "DRIFT"
    if c["unmatched_line"] or c["break_mismatch"] or c["empty"]:
        return "PARTIAL"
    if placed:
        return "OK"
    return "NO-DECK-ROW"          # frame exists, deck never mentions it


def main():
    comps = champion_comps()
    renders = render_set()
    matrix = {}
    for lang in LANGS:
        rep = read_report(lang, comps)
        units = read_units(lang, comps)
        for comp in comps:
            matrix[(comp, lang)] = cell_verdict(comp, rep, units)

    order = ["OK", "PARTIAL", "DRIFT", "LINE-MISMATCH", "EMPTY-DECK",
             "NO-DECK-ROW"]
    for scope, members in (("rendering now", [c for c in comps
                                              if c in renders]),
                           ("awaiting artwork", [c for c in comps
                                                 if c not in renders])):
        print("-- %s: %d frame(s)" % (scope, len(members)))
        print("%-4s" % "" + "".join("%10s" % v[:9] for v in order))
        for lang in LANGS:
            c = collections.Counter(matrix[(m, lang)] for m in members)
            print("%-4s" % lang + "".join("%10d" % c[v] for v in order))

    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "champion_coverage.csv")
    with io.open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["project", "video frame", "renders now"] + LANGS)
        for comp in sorted(comps, key=lambda c: (comps[c], c)):
            w.writerow([comps[comp], comp,
                        "yes" if comp in renders else "awaiting artwork"] +
                       [matrix[(comp, lang)] for lang in LANGS])
    print("-> %s" % os.path.relpath(path, BASE))
    return 0


if __name__ == "__main__":
    sys.exit(main())
