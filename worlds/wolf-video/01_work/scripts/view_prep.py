#!/usr/bin/env python3
"""view_prep.py SRC [WIDTH] -- write 01_work/qc/r2_visual/_view.png at WIDTH px.

The Browser pane sizes a bare PNG unpredictably (the same 1532x1385 sheet came
back filling the viewport once and at ~30% another time), and a screenshot is
capped at 800 px wide anyway. Normalising the file to the screenshot width makes
every review frame render 1:1 and legible, instead of depending on how the pane
felt about that particular file.
"""
import os
import sys
from PIL import Image

src = sys.argv[1]
w = int(sys.argv[2]) if len(sys.argv) > 2 else 780
im = Image.open(src)
im = im.resize((w, max(1, round(im.height * w / im.width))), Image.LANCZOS)
dst = os.path.join("01_work", "qc", "r2_visual",
                   (sys.argv[3] if len(sys.argv) > 3 else "_view.png"))
im.save(dst)
print(dst, im.size)
