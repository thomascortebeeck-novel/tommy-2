"""Which rows of the frame hold the ink that reaches the right edge?

frame_edge_check says EN_CH_OEM SPECIFIC 80W90_0 reaches x=1919 in DE and RU
and stops at 1437 in English -- but not WHICH element does it, and the apply
report blames nothing: frame-clipped=0, no FRAMEWARN, and the title was already
pulled back to x0.56 (h=93 against the English 136).  So the guard believes the
layout fits while the pixels say otherwise, and the difference has to be
located before it can be fixed.

Prints the y-band of every column-1900+ pixel, which names the row -- headline,
bullet, or the specs line at the bottom.

    python scripts/edge_locate.py "EN_CH_OEM SPECIFIC 80W90_0" DE
"""
import importlib.util
import json
import os
import sys

import numpy as np

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
INK = 200
NEAR = 40          # how close to the right edge counts


def _mod(name):
    s = importlib.util.spec_from_file_location(
        name, os.path.join(BASE, "scripts", name + ".py"))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


_qg, _qb = _mod("qc_generic"), _mod("qc_batch")


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    comp, lang = sys.argv[1], sys.argv[2]
    zp = os.path.join(BASE, "qc_zones", comp + ".json")
    if os.path.exists(zp):
        z = json.load(open(zp, encoding="utf-8"))
        w, h, zones = int(z["width"]), int(z["height"]), z["zones"]
    else:
        w, h, zones = 1920, 1707, []

    if lang.upper() == "EN":
        path = _qb.find_master(_qb.master_index(
            os.path.join(BASE, "packages", "EN-masters")), comp)
    else:
        path = os.path.join(BASE, "output", "batch", lang,
                            "%s_%s.mp4" % (comp, lang))
    if not path or not os.path.exists(path):
        sys.exit("no video")

    idxs = [64, 192, 321]
    fr = _qg.frames(path, idxs, w, h)
    for i in idxs:
        if i not in fr:
            continue
        bright = fr[i].min(axis=2) > INK
        edge = bright[:, w - NEAR:]
        rows = np.where(edge.any(axis=1))[0]
        if not len(rows):
            print("  f%-4d nothing within %d px of the right edge" % (i, NEAR))
            continue
        # group consecutive rows into bands
        bands, start, prev = [], rows[0], rows[0]
        for r in rows[1:]:
            if r - prev > 8:
                bands.append((start, prev))
                start = r
            prev = r
        bands.append((start, prev))
        print("  f%-4d ink within %d px of the edge in %d band(s):"
              % (i, NEAR, len(bands)))
        for a, b in bands:
            named = [zz["name"] for zz in zones
                     if not (zz["y1"] < a - 20 or zz["y0"] > b + 20)]
            print("        y %4d-%-4d   %s" % (a, b, ", ".join(named[:2]) or "(no zone here)"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
