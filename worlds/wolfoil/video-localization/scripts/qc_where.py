"""WHERE does a NEEDS-REVIEW video differ from the EN master, outside the zones?

The verdict alone does not say. COOLANT_0 NL fails on outside p99.9=255 while
its outside MEAN is 1.4/255 -- the artwork is visually identical and a small,
localized patch is completely different. Growing the zones by up to 24 px does
not move it, so it is not translated text overhanging its box.

So find the patch. This dumps the bounding boxes of the differing pixels that
fall outside every declared zone, plus a PNG of the mask, and prints whether
each box sits inside an existing zone's row band -- which is what a text
element with no zone of its own looks like.

    python scripts/qc_where.py EN_CH_COOLANT_0 NL
"""
import json
import os
import subprocess
import sys

import numpy as np

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
OUT = os.path.join(BASE, "run-logs", "_qc_where")
THRESH = 60          # a difference this large is content, not encode noise


def master_for(comp):
    for root, _dirs, files in os.walk(os.path.join(BASE, "packages", "EN-masters")):
        if comp + ".mp4" in files:
            return os.path.join(root, comp + ".mp4")
    return None


# Reuse qc_generic's own decoder rather than writing a second one: a probe that
# extracts frames differently from the gate it is explaining can only produce
# an answer about the probe.
import importlib.util as _ilu

_spec = _ilu.spec_from_file_location(
    "qc_generic", os.path.join(BASE, "scripts", "qc_generic.py"))
_qg = _ilu.module_from_spec(_spec)
_spec.loader.exec_module(_qg)


def grab(path, idxs, w, h):
    return _qg.frames(path, idxs, w, h)


def boxes_of(mask, min_px=40):
    """Coarse connected components on a 16 px grid -- enough to locate a patch."""
    h, w = mask.shape
    gy, gx = h // 16, w // 16
    cell = mask[:gy * 16, :gx * 16].reshape(gy, 16, gx, 16).sum(axis=(1, 3))
    hot = cell > 8
    seen = np.zeros_like(hot)
    out = []
    for y in range(gy):
        for x in range(gx):
            if not hot[y, x] or seen[y, x]:
                continue
            stack, pts = [(y, x)], []
            seen[y, x] = True
            while stack:
                cy, cx = stack.pop()
                pts.append((cy, cx))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < gy and 0 <= nx < gx and hot[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            ys = [p[0] for p in pts]
            xs = [p[1] for p in pts]
            y0, y1 = min(ys) * 16, (max(ys) + 1) * 16
            x0, x1 = min(xs) * 16, (max(xs) + 1) * 16
            n = int(mask[y0:y1, x0:x1].sum())
            if n >= min_px:
                out.append((x0, y0, x1, y1, n))
    return sorted(out, key=lambda b: -b[4])


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    comp, lang = sys.argv[1], sys.argv[2]
    os.makedirs(OUT, exist_ok=True)
    zdoc = json.load(open(os.path.join(BASE, "qc_zones", "%s.json" % comp), encoding="utf-8"))
    w, h = int(zdoc["width"]), int(zdoc["height"])
    zones = zdoc["zones"]

    master, cand = master_for(comp), os.path.join(
        BASE, "output", "batch", lang, "%s_%s.mp4" % (comp, lang))
    if not master or not os.path.exists(cand):
        sys.exit("missing master or render")

    mask_out = np.ones((h, w), bool)
    for z in zones:
        mask_out[int(z["y0"]):int(z["y1"]), int(z["x0"]):int(z["x1"])] = False

    idxs = [128, 257]
    ref, cnd = grab(master, idxs, w, h), grab(cand, idxs, w, h)
    for idx in idxs:
        if idx not in ref or idx not in cnd:
            print("f%d: could not decode" % idx)
            continue
        d = np.abs(ref[idx] - cnd[idx]).max(axis=2)
        hot = (d > THRESH) & mask_out
        print("f%-4d %d pixel(s) outside zones differ by >%d  (%.3f%% of outside)"
              % (idx, hot.sum(), THRESH, 100.0 * hot.sum() / mask_out.sum()))
        for x0, y0, x1, y1, n in boxes_of(hot)[:8]:
            near = [z["name"] for z in zones
                    if not (z["y1"] < y0 - 40 or z["y0"] > y1 + 40)]
            print("     box x %4d-%4d  y %4d-%4d  %6d px   same rows as: %s"
                  % (x0, x1, y0, y1, n, ", ".join(near[:2]) if near else "(no zone)"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
