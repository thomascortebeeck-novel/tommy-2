#!/usr/bin/env python3
"""linecount_drift.py [LANG]  -- did the re-fit change the NUMBER OF LINES?

Julissa's font-size note carries its own qualifier, and it is the qualifier that
matters here:

    "Font size needs to increase as original version.
     ALWAYS DO THIS IF THE TRANSLATION FITS THE SAME NUMBER OF LINES."

So a bigger font is the requested fix only while the line structure survives.
Where the 0826 re-fit enlarged a block until it took an EXTRA line, it broke her
rule rather than satisfying it (TecDoc_3's headline went 3 -> 4 lines; Reco
Tool_3's paragraph 2 -> 3; TecDoc_1 stranded a bold word at the end of a
non-bold line). Those are the regressions to pull back.

Counting lines by eye across 43 composites is exactly the kind of judgement that
went wrong twice already in this pass, so count them instead: ink rows on each
half of the composite, grouped into bands, with a gap tolerance that separates
LINES (a few blank rows) without splitting a line's own ascenders/descenders.

Reports, per comment frame, the delivered line count vs the current one in each
vertical zone. Equal counts = the enlargement kept the structure, leave it.
A current count HIGHER than delivered = an extra line was taken, look at it.

This is a triage signal, not a verdict: text that legitimately changed (a
removed sentence, a re-split headline the client ASKED for) moves the count for
a good reason. The frame is still the arbiter -- this says which frames.
"""
import glob
import os
import sys

import numpy as np
from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SBS = (r"C:/Users/THOMAS~1/AppData/Local/Temp/claude/"
       r"C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/"
       r"scratchpad/sbs_{lang}")
HEADER_Y = 135      # composite rows; below this is body (470/3840 * 1102)
MIN_INK = 6         # ink pixels in a row before the row counts as text
GAP = 3             # blank rows that still belong to the same line
MIN_H = 5           # a band shorter than this is noise, not a line


def ink_rows(img):
    """Rows carrying text ink. Text is high-contrast against its plate either
    way round (dark on light card, light on dark video), so take the rows whose
    LOCAL contrast is high rather than picking a brightness direction -- a
    single threshold reads a white headline on a dark still as one solid band."""
    a = np.asarray(img.convert("L"), dtype=np.int16)
    grad = np.abs(np.diff(a, axis=1))
    return (grad > 45).sum(axis=1)


def lines(img, y0):
    rows = ink_rows(img)
    rows[:y0] = 0
    out, in_b, s, gap = [], False, 0, 0
    for i, r in enumerate(rows):
        if r > MIN_INK:
            if not in_b:
                s, in_b = i, True
            gap = 0
        elif in_b:
            gap += 1
            if gap > GAP:
                if i - gap - s >= MIN_H:
                    out.append((s, i - gap))
                in_b = False
    if in_b and len(rows) - s >= MIN_H:
        out.append((s, len(rows)))
    return out


def main():
    lang = (sys.argv[1] if len(sys.argv) > 1 else "es").lower()
    root = SBS.format(lang=lang)
    flagged = same = 0
    for p in sorted(glob.glob(os.path.join(root, "CMP_*.png"))):
        tag = os.path.basename(p)[4:].split("__")[0]
        img = Image.open(p)
        w2, h = img.size
        half = (w2 - 16) // 2
        d = lines(img.crop((0, 0, half, h)), HEADER_Y)
        c = lines(img.crop((half + 16, 0, w2, h)), HEADER_Y)
        if len(d) == len(c):
            same += 1
            continue
        flagged += 1
        arrow = "MORE" if len(c) > len(d) else "fewer"
        print(f"{arrow:5s} {tag:28s} delivered {len(d):2d} lines -> current {len(c):2d}")
        # show where they diverge, so the frame check knows the zone
        for i in range(max(len(d), len(c))):
            dy = f"{d[i][0]:4d}-{d[i][1]:<4d}" if i < len(d) else "   --    "
            cy = f"{c[i][0]:4d}-{c[i][1]:<4d}" if i < len(c) else "   --    "
            if i >= min(len(d), len(c)) or abs(d[i][0] - c[i][0]) > 8:
                print(f"          line {i + 1:2d}   D {dy}   C {cy}")
    print(f"\n{same} frames keep their line structure, {flagged} changed it")
    print("MORE = the re-fit took an extra line; check it against the EN design.")


if __name__ == "__main__":
    main()
