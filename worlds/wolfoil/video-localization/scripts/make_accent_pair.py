#!/usr/bin/env python3
"""R9.6 evidence: a full-size BEFORE/AFTER pair with the measured row ink gaps.

The accent-leading fix is invisible in a report and obvious on a frame, so the
evidence is the frame -- rendered twice from the SAME applied project, once
with AE_NO_ACCENTLEAD=1 (the leading the EN master sets) and once without.

The numbers in the header are not the plan, they are the PIXELS: each frame is
thresholded at mid-grey, projected onto the vertical axis, and the runs of ink
are the rendered rows.  The gaps between consecutive runs are what the eye
reads as line spacing, and that is what R9.6 constrains.  Measuring the render
rather than reading the leading back out of the aep is deliberate -- a
harmonization repaint can drop a leading span, and then the report would claim
a spacing the video does not have.

Note the runs are INK, not glyph rows: an acute or an umlaut sits far enough
above its capital that the projection separates it, which is why a healthy
accented row shows a small gap (the accent to its own letters) followed by a
large one (the letters to the next row).  That small number is the diacritic,
not a defect.

    python scripts/make_accent_pair.py <lang> <comp> [--label 1-PURPOSE]

Reads   delivery/_reports/accent_leading/_frames/{before,after}__<comp>_<lang>.tif
Writes  delivery/_reports/accent_leading/pair_<lang>_<label>.png
"""
import argparse
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, "delivery", "_reports", "accent_leading")
FRAMES = os.path.join(OUT, "_frames")

# Layout, matched to the ES/FR pairs already delivered so the set reads as one.
BG = (22, 22, 22)
RED = (232, 126, 126)
GREEN = (126, 223, 145)
GREY = (142, 142, 142)
PANEL_W = 877
MARGIN = 12
TOP = 46
GUTTER = 13
# Ink threshold: mid-grey.  Calibrated, not chosen -- it is the value that
# reproduces the row gaps printed on the two pairs delivered before this
# script existed (ES 1-PURPOSE [5,5,34,34] -> [5,34,5,35,35]; FR
# 14-TECHNICALITIES [5,13] -> [6,38]).
IINK = 128
Y_FIRST = 340          # above this is the product lockup, not body design


def bands(path):
    im = np.asarray(Image.open(path).convert("L"))
    on = (im > IINK).sum(axis=1) > 1
    out, s = [], None
    for y, v in enumerate(on):
        if v and s is None:
            s = y
        elif not v and s is not None:
            out.append((s, y - 1))
            s = None
    if s is not None:
        out.append((s, len(on) - 1))
    return [b for b in out if b[0] >= Y_FIRST]


def gaps(bs):
    return [bs[i][0] - bs[i - 1][1] - 1 for i in range(1, len(bs))]


def font(size):
    for name in ("segoeuisl.ttf", "segoeui.ttf", "arial.ttf", "tahoma.ttf"):
        p = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", name)
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    return ImageFont.load_default()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    ap.add_argument("comp", help="comp name as it appears in the frame filename")
    ap.add_argument("--label", default=None, help="short name for the output file")
    ap.add_argument("--note", default="", help="extra text on the BEFORE subtitle")
    a = ap.parse_args()

    src = {t: os.path.join(FRAMES, "%s__%s_%s.tif" % (t, a.comp, a.lang))
           for t in ("before", "after")}
    for t, p in src.items():
        if not os.path.exists(p):
            print("MISSING %s" % p)
            return 1

    ims = {t: Image.open(p).convert("RGB") for t, p in src.items()}
    g = {t: gaps(bands(p)) for t, p in src.items()}
    w, h = ims["before"].size
    ph = int(round(PANEL_W * h / float(w)))

    canvas = Image.new("RGB", (MARGIN * 2 + PANEL_W * 2 + GUTTER, TOP + ph + 7), BG)
    canvas.paste(ims["before"].resize((PANEL_W, ph), Image.LANCZOS), (MARGIN, TOP))
    canvas.paste(ims["after"].resize((PANEL_W, ph), Image.LANCZOS),
                 (MARGIN + PANEL_W + GUTTER, TOP))

    d = ImageDraw.Draw(canvas)
    f1, f2 = font(12), font(11)
    label = a.label or a.comp
    d.text((MARGIN, 7), "BEFORE  %s %s" % (a.lang, label), RED, f1)
    x = MARGIN + d.textlength("BEFORE  %s %s" % (a.lang, label), f1) + 14
    d.text((x, 7), "row ink gaps: %s px" % g["before"], RED, f2)
    d.text((MARGIN, 25),
           "(leading as the EN master sets it)" +
           (("   " + a.note) if a.note else ""), GREY, f2)

    x0 = MARGIN + PANEL_W + GUTTER
    d.text((x0, 7), "AFTER  R9.6", GREEN, f1)
    d.text((x0 + d.textlength("AFTER  R9.6", f1) + 14, 7),
           "row ink gaps: %s px" % g["after"], GREEN, f2)
    d.text((x0, 25), "(each row cleared to the EN design's own gap)", GREY, f2)

    name = "pair_%s_%s.png" % (a.lang, (a.label or a.comp).replace(" ", "_"))
    canvas.save(os.path.join(OUT, name))
    print("%s\n   before %s\n   after  %s" % (os.path.join(OUT, name),
                                              g["before"], g["after"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
