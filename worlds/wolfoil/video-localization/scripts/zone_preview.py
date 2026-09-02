"""Show what widening the zones actually changes -- on one real frame.

Widening zones does NOT change the video.  The mp4 is identical either way;
what changes is which part of the frame the gate is willing to see differ.
So the thing to look at is the CHECK, not a new render:

  BLUE   the zone as declared today, from the text layer's layout bounds
  GREEN  the same zone grown by the margin, to cover the ink AE really paints
  RED    pixels that differ from the English master AND fall outside the green

Red is what the gate would still object to.  If the red disappears while the
green boxes stay tight around the text -- rather than swallowing the product
shot or the logo -- the margin is doing its job and nothing else.

    python scripts/zone_preview.py "<comp>" <LANG> [margin] [frame]
"""
import json
import os
import subprocess
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
EYE = os.path.join(BASE, "run-logs", "_qc_eyeball")


def flagged(diff, zones, margin, W, H):
    from PIL import Image, ImageDraw
    mask = Image.new("L", (W, H), 0)
    dr = ImageDraw.Draw(mask)
    for z in zones:
        dr.rectangle([z["x0"] - margin, z["y0"] - margin,
                      z["x1"] + margin, z["y1"] + margin], fill=255)
    px, mk = diff.load(), mask.load()
    n = out = 0
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            if not mk[x, y]:
                out += 1
                if px[x, y]:
                    n += 1
    return n, out, mask


def main():
    comp = sys.argv[1]
    lang = sys.argv[2]
    margin = int(sys.argv[3]) if len(sys.argv) > 3 else 160
    frame = sys.argv[4] if len(sys.argv) > 4 else "257"

    subprocess.run([sys.executable, os.path.join(BASE, "scripts", "qc_eyeball.py"),
                    comp, lang, frame], capture_output=True, text=True)
    safe = comp.replace("/", "_").replace(" ", "_")
    m = os.path.join(EYE, "%s_%s_f%s_master.png" % (safe, lang, frame))
    r = os.path.join(EYE, "%s_%s_f%s_render.png" % (safe, lang, frame))
    if not (os.path.exists(m) and os.path.exists(r)):
        sys.exit("no extracted frames for %s %s" % (comp, lang))

    from PIL import Image, ImageChops, ImageDraw
    im = Image.open(m).convert("L")
    ir = Image.open(r).convert("RGB")
    W, H = im.size
    diff = ImageChops.difference(im, Image.open(r).convert("L")) \
        .point(lambda p: 255 if p > 40 else 0)

    zones = json.load(open(os.path.join(BASE, "qc_zones", comp + ".json"),
                           encoding="utf-8"))["zones"]

    n0, out0, _ = flagged(diff, zones, 0, W, H)
    n1, out1, mask1 = flagged(diff, zones, margin, W, H)
    print("zones                     : %d" % len(zones))
    print("flagged as declared today : %d px sampled (%.2f%% of outside)"
          % (n0, 100.0 * n0 / out0 if out0 else 0))
    print("flagged with +%-4d px      : %d px sampled (%.2f%% of outside)"
          % (margin, n1, 100.0 * n1 / out1 if out1 else 0))

    canvas = ir.copy()
    dr = ImageDraw.Draw(canvas)
    px, mk = diff.load(), mask1.load()
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            if px[x, y] and not mk[x, y]:
                dr.rectangle([x, y, x + 1, y + 1], fill=(255, 0, 0))
    for z in zones:
        dr.rectangle([z["x0"] - margin, z["y0"] - margin,
                      z["x1"] + margin, z["y1"] + margin], outline=(0, 255, 0), width=3)
    for z in zones:
        dr.rectangle([z["x0"], z["y0"], z["x1"], z["y1"]],
                     outline=(80, 160, 255), width=2)

    out = os.path.join(EYE, "%s_%s_ZONEPREVIEW_%d.png" % (safe, lang, margin))
    canvas.save(out)
    print("wrote %s" % out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
