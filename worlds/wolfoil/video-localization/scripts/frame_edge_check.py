"""Does the rendered text reach the frame edge?

Wolf stated it plainly: text off screen should never be the case (R9.3).  The
apply has a frame-edge guard, but it reasons about layer boxes; this measures
the finished pixels, which is what the client actually sees.

Reports the rightmost and leftmost ink column per sampled frame, and flags any
frame whose ink touches within `--margin` px of the edge.

    python scripts/frame_edge_check.py "EN_CH_OEM SPECIFIC 80W90_0" DE
"""
import json
import os
import sys
import importlib.util

import numpy as np

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
_spec = importlib.util.spec_from_file_location(
    "qc_generic", os.path.join(BASE, "scripts", "qc_generic.py"))
_qg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_qg)

# These frames sit on a dark red radial gradient that reaches every edge, so a
# low threshold measures the BACKGROUND and reports "touches right" on every
# frame of every video -- including ones whose text stops in the middle.  The
# copy is near-white, so require a bright pixel and, additionally, one that is
# not strongly red-dominant.
INK = 200
MARGIN = 8        # this close to the edge counts as touching


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    comp, lang = sys.argv[1], sys.argv[2]
    zp = os.path.join(BASE, "qc_zones", "%s.json" % comp)
    if os.path.exists(zp):
        z = json.load(open(zp, encoding="utf-8"))
        w, h = int(z["width"]), int(z["height"])
    else:
        w, h = 1920, 1707
    # "EN" measures the client's own master, which is the only control that
    # makes the number mean anything: if the approved English artwork already
    # runs to the frame edge, ink at x=1919 in a translation is the design, not
    # an overflow this pipeline introduced.
    if lang.upper() == "EN":
        # Resolve through qc_batch's own index, not a filename walk: it skips
        # Archive/ (designers' old versions) AND carries the renamed-comp
        # aliases, without which EN_CH_OEM SPECIFIC 80W90_0 finds nothing --
        # the client renamed that product to PRO MTF 80W90 and only an archived
        # copy still carries the old name.
        _s = importlib.util.spec_from_file_location(
            "qc_batch", os.path.join(BASE, "scripts", "qc_batch.py"))
        _qb = importlib.util.module_from_spec(_s)
        _s.loader.exec_module(_qb)
        idx = _qb.master_index(os.path.join(BASE, "packages", "EN-masters"))
        path = _qb.find_master(idx, comp)
    else:
        path = os.path.join(BASE, "output", "batch", lang, "%s_%s.mp4" % (comp, lang))
    if not path or not os.path.exists(path):
        sys.exit("no video for %s %s" % (comp, lang))

    idxs = [64, 128, 192, 257, 321, 385]
    frames = _qg.frames(path, idxs, w, h)
    worst = 0
    for i in idxs:
        if i not in frames:
            continue
        f = frames[i]
        bright = f.min(axis=2) > INK          # near-white: all channels high
        cols = np.where(bright.any(axis=0))[0]
        rows = np.where(bright.any(axis=1))[0]
        if not len(cols):
            continue
        l, r = int(cols[0]), int(cols[-1])
        t, b = int(rows[0]), int(rows[-1])
        touch = []
        if l <= MARGIN:
            touch.append("LEFT")
        if r >= w - 1 - MARGIN:
            touch.append("RIGHT")
        if t <= MARGIN:
            touch.append("TOP")
        if b >= h - 1 - MARGIN:
            touch.append("BOTTOM")
        worst = max(worst, r)
        print("  f%-4d ink x %4d-%4d of %d,  y %4d-%4d of %d   %s"
              % (i, l, r, w, t, b, h, ("TOUCHES " + ",".join(touch)) if touch else "ok"))
    print("\nrightmost ink across sampled frames: %d of %d (%d px clear)"
          % (worst, w, w - 1 - worst))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
