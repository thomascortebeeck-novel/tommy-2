"""Put the EN master and the localized render side by side as PNGs.

Every diagnosis so far has been arithmetic about the difference: mean 1.4,
p99.9 255, 4.5% of the outside area, bands that move between frames.  The one
question the arithmetic cannot answer is whether that difference is a QC blind
spot or a real defect, and the cheapest way to answer it is to look at the two
frames.

    python scripts/qc_eyeball.py EN_CH_COOLANT_0 NL 257

Writes run-logs/_qc_eyeball/<comp>_<lang>_f<N>_{master,render,diff}.png.
The diff image marks, in red, only the pixels that lie OUTSIDE every declared
zone and differ by more than the gate's tolerance -- so what is highlighted is
exactly what the gate is objecting to, not every pixel that changed.
"""
import json
import os
import sys
import importlib.util

import numpy as np

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
OUT = os.path.join(BASE, "run-logs", "_qc_eyeball")

_spec = importlib.util.spec_from_file_location(
    "qc_generic", os.path.join(BASE, "scripts", "qc_generic.py"))
_qg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_qg)


def master_for(comp):
    for root, _d, files in os.walk(os.path.join(BASE, "packages", "EN-masters")):
        if comp + ".mp4" in files:
            return os.path.join(root, comp + ".mp4")
    return None


def save(arr, path):
    from PIL import Image
    Image.fromarray(arr.astype(np.uint8)).save(path)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    comp, lang = sys.argv[1], sys.argv[2]
    idx = int(sys.argv[3]) if len(sys.argv) > 3 else 257
    os.makedirs(OUT, exist_ok=True)

    z = json.load(open(os.path.join(BASE, "qc_zones", "%s.json" % comp), encoding="utf-8"))
    w, h = int(z["width"]), int(z["height"])
    master = master_for(comp)
    cand = os.path.join(BASE, "output", "batch", lang, "%s_%s.mp4" % (comp, lang))
    if not master or not os.path.exists(cand):
        sys.exit("missing master or render for %s %s" % (comp, lang))

    ref = _qg.frames(master, [idx], w, h)
    cnd = _qg.frames(cand, [idx], w, h)
    if idx not in ref or idx not in cnd:
        sys.exit("could not decode frame %d" % idx)

    mask_out = np.ones((h, w), bool)
    for zz in z["zones"]:
        mask_out[int(zz["y0"]):int(zz["y1"]), int(zz["x0"]):int(zz["x1"])] = False

    a, b = ref[idx], cnd[idx]
    d = np.abs(a - b).max(axis=2)
    flag = (d > 25) & mask_out

    over = b.copy()
    over[flag] = [255, 0, 0]
    stem = os.path.join(OUT, "%s_%s_f%d" % (comp.replace(" ", "_"), lang, idx))
    save(a, stem + "_master.png")
    save(b, stem + "_render.png")
    save(over, stem + "_flagged.png")
    print("flagged %d px (%.2f%% of outside)  ->  %s_{master,render,flagged}.png"
          % (flag.sum(), 100.0 * flag.sum() / mask_out.sum(), stem))
    return 0


if __name__ == "__main__":
    sys.exit(main())
