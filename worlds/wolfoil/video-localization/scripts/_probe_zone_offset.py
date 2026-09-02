"""Are the zones in the same coordinate space as the rendered frame?

EN_CH_COOLANT_0's headline zone is x0=-301, y0=391, x1=1719, y1=623.  A
negative x on a root-level layer, and a y band that does not look like where
the headline renders, both point at a coordinate-space mismatch rather than a
threshold that needs loosening.  If the zones are systematically offset, every
comp fails the same way and no amount of re-rendering or re-measuring helps --
which matches three refuted theories in a row.

This compares, for one comp-language, the bounding box of the pixels that
actually differ against the union of the declared zones.  A consistent
delta is a bug; scattered noise is not.

    python scripts/_probe_zone_offset.py "<comp>" <LANG> [frame]
"""
import json
import os
import subprocess
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)


def main():
    comp = sys.argv[1]
    lang = sys.argv[2]
    frame = sys.argv[3] if len(sys.argv) > 3 else "257"

    # Reuse qc_eyeball's own extraction so the frames match what the gate saw.
    subprocess.run([sys.executable, os.path.join(BASE, "scripts", "qc_eyeball.py"),
                    comp, lang, frame], capture_output=True, text=True)
    safe = comp.replace("/", "_").replace(" ", "_")
    d = os.path.join(BASE, "run-logs", "_qc_eyeball")
    m = os.path.join(d, "%s_%s_f%s_master.png" % (safe, lang, frame))
    r = os.path.join(d, "%s_%s_f%s_render.png" % (safe, lang, frame))
    if not (os.path.exists(m) and os.path.exists(r)):
        sys.exit("missing extracted frames: %s" % m)

    from PIL import Image, ImageChops
    im, ir = Image.open(m).convert("L"), Image.open(r).convert("L")
    if im.size != ir.size:
        print("SIZE MISMATCH master %s vs render %s" % (im.size, ir.size))
    diff = ImageChops.difference(im, ir).point(lambda p: 255 if p > 40 else 0)
    bbox = diff.getbbox()
    print("frame size        : %s" % (im.size,))
    print("differing pixels  : bbox %s" % (bbox,))

    zf = os.path.join(BASE, "qc_zones", comp + ".json")
    zs = json.load(open(zf, encoding="utf-8"))["zones"]
    zx0 = min(z["x0"] for z in zs)
    zy0 = min(z["y0"] for z in zs)
    zx1 = max(z["x1"] for z in zs)
    zy1 = max(z["y1"] for z in zs)
    print("zone union bbox   : (%.0f, %.0f, %.0f, %.0f)  across %d zone(s)"
          % (zx0, zy0, zx1, zy1, len(zs)))
    if bbox:
        print("\ndelta (diff - zones): dx0=%.0f dy0=%.0f dx1=%.0f dy1=%.0f"
              % (bbox[0] - zx0, bbox[1] - zy0, bbox[2] - zx1, bbox[3] - zy1))
    neg = [z for z in zs if z["x0"] < 0 or z["y0"] < 0]
    print("zones starting off-canvas (negative x0/y0): %d of %d" % (len(neg), len(zs)))
    for z in neg[:5]:
        print("   %-44s x0=%.0f y0=%.0f path=%r"
              % (z["name"][:44], z["x0"], z["y0"], z["path"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
