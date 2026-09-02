"""How many rendered videos run their text past where the English design stops?

Wolf's R9.3 is blunt: text off screen should never be the case.  The apply has a
frame-edge guard, but it reasons about layer boxes before AE lays the type out;
this measures finished pixels, which is what the client sees.

The English master is the control, and it is essential.  Raw "ink reaches
x=1919" means nothing on these frames -- they sit on a dark red radial gradient
that touches every edge, and even a near-white threshold catches the glow around
the bottle.  What matters is the DIFFERENCE: EN_CH_OEM SPECIFIC 80W90_0 stops at
x=1437 in English (482 px clear) and at x=1919 in German (0 px clear).

Prints one row per comp-language whose translation reaches materially further
right than its own master, worst first.

    python scripts/edge_sweep.py [max comp-languages]
"""
import csv
import importlib.util
import json
import os
import sys

import numpy as np

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
INK = 200          # near-white: the copy, not the gradient or the glow
SLACK = 24         # ignore differences smaller than this


def _mod(name):
    s = importlib.util.spec_from_file_location(
        name, os.path.join(BASE, "scripts", name + ".py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


_qg, _qb = _mod("qc_generic"), _mod("qc_batch")


def right_edge(path, w, h, idxs):
    fr = _qg.frames(path, idxs, w, h)
    worst = -1
    for i in idxs:
        if i not in fr:
            continue
        bright = fr[i].min(axis=2) > INK
        cols = np.where(bright.any(axis=0))[0]
        if len(cols):
            worst = max(worst, int(cols[-1]))
    return worst


def main():
    cap = int(sys.argv[1]) if len(sys.argv) > 1 else 60
    idx = _qb.master_index(os.path.join(BASE, "packages", "EN-masters"))
    comps = [r["Frame (EN comp)"].strip() for r in
             csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"),
                                 encoding="utf-8-sig"))
             if r.get("Frame (EN comp)", "").strip()]

    idxs = [64, 192, 321]
    rows, seen_master, checked = [], {}, 0
    for comp in comps:
        if checked >= cap:
            break
        zp = os.path.join(BASE, "qc_zones", comp + ".json")
        if os.path.exists(zp):
            z = json.load(open(zp, encoding="utf-8"))
            w, h = int(z["width"]), int(z["height"])
        else:
            w, h = 1920, 1707
        master = _qb.find_master(idx, comp)
        if not master:
            continue
        if comp not in seen_master:
            seen_master[comp] = right_edge(master, w, h, idxs)
        me = seen_master[comp]
        if me < 0:
            continue
        for lang in LANGS:
            if checked >= cap:
                break
            p = os.path.join(BASE, "output", "batch", lang,
                             "%s_%s.mp4" % (comp, lang))
            if not os.path.exists(p):
                continue
            ce = right_edge(p, w, h, idxs)
            checked += 1
            if ce - me > SLACK:
                rows.append((ce - me, comp, lang, me, ce, w))

    rows.sort(reverse=True)
    print("checked %d comp-language(s)\n" % checked)
    print("%-44s %-3s %6s %6s %8s" % ("comp", "lg", "EN", "trans", "overrun"))
    for d, comp, lang, me, ce, w in rows:
        flag = "  AT FRAME EDGE" if ce >= w - 8 else ""
        print("%-44s %-3s %6d %6d %8d%s" % (comp[:44], lang, me, ce, d, flag))
    print("\n%d of %d run wider than their own master by more than %d px"
          % (len(rows), checked, SLACK))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
