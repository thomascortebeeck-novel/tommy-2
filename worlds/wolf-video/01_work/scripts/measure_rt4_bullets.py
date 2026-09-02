"""Measure Reco Tool_4's four benefit rows on the DELIVERED frame.

Julissa's note is about what she can see, so measure the frame, not the project:
per row, the icon's cyan bbox and the text's navy bbox, plus a cap-height proxy
so the "is bullet 2 a different size" question is answered with pixels instead
of an impression.
"""
import sys
from PIL import Image

sys.stdout.reconfigure(encoding="utf-8")

SRC = r"01_work/qc/DE_R2C/Reco Tool_4_f348.png"
im = Image.open(SRC).convert("RGB")
W, H = im.size
px = im.load()

# Row bands (native px). They MUST clear the whole gear or the icon centre comes
# out biased upward - the first pass clipped three of the four and made bullet 3
# look centred when it is not.
BANDS = [(1150, 1520), (1560, 1900), (1930, 2270), (2300, 2650)]

ICON_X = (330, 700)     # gear icon column
TEXT_X = (700, 2000)    # text column


def is_cyan(r, g, b):
    return b > 120 and b - r > 45 and g > 90 and g - r > 20


def is_navy(r, g, b):
    # dark blue body text on a light grey card
    return r < 130 and g < 150 and b < 190 and b > r + 15 and (r + g + b) < 430


def bbox(x0, x1, y0, y1, test):
    xs, ys = [], []
    for y in range(y0, y1):
        for x in range(x0, x1, 2):
            r, g, b = px[x, y]
            if test(r, g, b):
                xs.append(x)
                ys.append(y)
    if not xs:
        return None
    return min(xs), min(ys), max(xs), max(ys)


def rows_with_ink(x0, x1, y0, y1, test):
    """y ranges that contain text ink - gives per-line extents, hence cap height."""
    runs, cur = [], None
    for y in range(y0, y1):
        hit = 0
        for x in range(x0, x1, 2):
            r, g, b = px[x, y]
            if test(r, g, b):
                hit += 1
                if hit > 3:
                    break
        if hit > 3:
            if cur is None:
                cur = [y, y]
            else:
                cur[1] = y
        else:
            if cur is not None and cur[1] - cur[0] > 4:
                runs.append(tuple(cur))
            cur = None
    if cur is not None and cur[1] - cur[0] > 4:
        runs.append(tuple(cur))
    return runs


print(f"frame {W}x{H}")
for i, (y0, y1) in enumerate(BANDS, 1):
    icon = bbox(ICON_X[0], ICON_X[1], y0, y1, is_cyan)
    text = bbox(TEXT_X[0], TEXT_X[1], y0, y1, is_navy)
    lines = rows_with_ink(TEXT_X[0], TEXT_X[1], y0, y1, is_navy)
    if not icon or not text:
        print(f"bullet {i}: icon={icon} text={text}  (band may be off)")
        continue
    icy = (icon[1] + icon[3]) / 2
    tcy = (text[1] + text[3]) / 2
    print(f"bullet {i}:")
    print(f"   icon  x {icon[0]:5d}..{icon[2]:5d}  y {icon[1]:5d}..{icon[3]:5d}  cy={icy:7.1f}")
    print(f"   text  x {text[0]:5d}..{text[2]:5d}  y {text[1]:5d}..{text[3]:5d}  cy={tcy:7.1f}")
    print(f"   text left={text[0]}   icon-centre offset={tcy - icy:+.1f}")
    for j, (a, b) in enumerate(lines, 1):
        print(f"      line {j}: y {a}..{b}  height={b - a}")
