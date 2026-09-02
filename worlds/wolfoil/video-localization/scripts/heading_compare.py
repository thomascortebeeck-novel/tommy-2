"""Side-by-side heading comparison for the outline-heading rebuild.

Builds one PNG per pair: master heading zone on top, rebuilt below, and an
amplified difference under both -- the difference is what decides whether a
sub-pixel geometry delta is invisible or not, and an amplified image is the
only honest way to look at it.

    python scripts/heading_compare.py <master.tif> <rebuilt.tif> <out.png> [label]
"""
import sys

import numpy as np
from PIL import Image, ImageDraw

ZONE = (110, 455, 1430, 925)          # l, t, r, b -- the heading band


def load(p):
    return np.asarray(Image.open(p).convert("RGB")).astype(np.int16)


def main():
    a_path, b_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
    label = sys.argv[4] if len(sys.argv) > 4 else ""
    A, B = load(a_path), load(b_path)
    l, t, r, b = ZONE
    ca, cb = A[t:b, l:r], B[t:b, l:r]
    d = np.abs(ca - cb)
    amp = np.clip(d * 6, 0, 255).astype(np.uint8)

    h, w = ca.shape[:2]
    pad = 34
    canvas = Image.new("RGB", (w, h * 3 + pad * 3), (0, 0, 0))
    canvas.paste(Image.fromarray(ca.astype(np.uint8)), (0, pad))
    canvas.paste(Image.fromarray(cb.astype(np.uint8)), (0, h + pad * 2))
    canvas.paste(Image.fromarray(amp), (0, h * 2 + pad * 3))
    dr = ImageDraw.Draw(canvas)
    dr.text((8, 10), "EN MASTER (designer's outline artwork)  %s" % label,
            fill=(255, 255, 255))
    dr.text((8, h + pad + 10), "REBUILT (regenerated glyph masks + copied FX)",
            fill=(255, 255, 255))
    dr.text((8, h * 2 + pad * 2 + 10),
            "DIFFERENCE x6   mean %.2f  max %d  px>8: %.2f%%"
            % (d.mean(), d.max(), 100.0 * (d.max(axis=2) > 8).sum() / (h * w)),
            fill=(255, 255, 255))
    canvas.save(out)
    print("%s  mean %.3f  max %d  px>8 %.3f%%"
          % (out, d.mean(), d.max(), 100.0 * (d.max(axis=2) > 8).sum() / (h * w)))


if __name__ == "__main__":
    main()
