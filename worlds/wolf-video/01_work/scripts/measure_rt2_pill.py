"""Measure Reco Tool_2's cyan pill and its white label, from the delivered frames.

AE's sourceRectAtTime returns stale bounds for this shape layer - it reported an
identical rect at f150 and f180 while the Size keyframes differ by 44% - so the
project cannot tell us how wide the pill actually renders. The frame can.

f150 KENNZEICHEN (short label, 1 line)
f180 FAHRZEUG-IDENTIFIKATIONSNUMMER (the complaint: 2 lines, poking out the top)
f250 MANUELLER AUSWAHL (long label, 1 line - the padding reference)
f330 DROPDOWN-MENUE (1 line)
"""
import sys
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")

BAND = (820, 1200)          # the pill's vertical neighbourhood, native px


def is_cyan(r, g, b):
    return b > 150 and b - r > 70 and g > 110


def is_white(r, g, b):
    return r > 215 and g > 215 and b > 215


def bbox(px, x0, x1, y0, y1, test, minhits=1):
    xs, ys = [], []
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b = px[x, y]
            if test(r, g, b):
                xs.append(x)
                ys.append(y)
    if not xs:
        return None
    return min(xs), min(ys), max(xs), max(ys)


for f in (150, 180, 250, 330):
    im = Image.open(f"01_work/qc/DE_R2C/rt2_full_{f}.png").convert("RGB")
    px = im.load()
    pill = bbox(px, 100, 2060, BAND[0], BAND[1], is_cyan)
    if not pill:
        print(f"f{f}: no pill found in band")
        continue
    # the label is white ink INSIDE the pill
    txt = bbox(px, pill[0] + 4, pill[2] - 4, pill[1] + 4, pill[3] - 4, is_white)
    pw, ph = pill[2] - pill[0], pill[3] - pill[1]
    print(f"f{f}:")
    print(f"   pill x {pill[0]}..{pill[2]} (w={pw})   y {pill[1]}..{pill[3]} (h={ph})   cx={(pill[0]+pill[2])/2:.1f}")
    if txt:
        tw, th = txt[2] - txt[0], txt[3] - txt[1]
        print(f"   text x {txt[0]}..{txt[2]} (w={tw})   y {txt[1]}..{txt[3]} (h={th})")
        print(f"   padX left={txt[0]-pill[0]} right={pill[2]-txt[2]}   padTop={txt[1]-pill[1]} padBot={pill[3]-txt[3]}")
    else:
        print("   text: none detected")
