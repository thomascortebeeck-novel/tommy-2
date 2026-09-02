#!/usr/bin/env python3
"""show_annotation.py - render a Frame.io DRAWING back onto the frame it was drawn on.

    python 01_work/scripts/show_annotation.py NL "API Feed_1" [--pillar CONNECT]
    python 01_work/scripts/show_annotation.py ES "CH_COOLANT_11" --champion

Most reviewer feedback on this project is drawn, not written: DE CONNECT is 158
of 158 comments with a drawing, NL 149 of 173, DE Champion 67 of 127. The text
alone is frequently unactionable ("Replace this by that" with a box round the
"this"), so a pass that reads only `text` is guessing which element was meant.

Frame.io stores each drawing as a JSON string of shapes in NORMALISED frame
coordinates:

    [{"tool":"rect","color":"#F27637","x":0.204,"y":0.063,"w":0.259,"h":0.054,...}]

so x*width / y*height puts the shape straight back over the pixels the reviewer
circled - and the same numbers convert to comp px, which is what the fitter and
the layer positions speak.

For each comment on the file this writes ONE image: the delivered frame at the
comment's own timestamp with the reviewer's shapes drawn on top, next to the
current render of the same frame. That pair is what a layout comment actually
has to be judged against.
"""
import argparse
import glob
import json
import os
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(WORK)
OUT = os.path.join(WORK, "qc", "annotations")


def load_comments():
    """Newest sweep wins per comment id; older sweeps fill gaps (comments do get
    deleted, and Frame.io keeps no history - the sweeps are the only record)."""
    seen = {}
    for p in sorted(glob.glob(os.path.join(WORK, "frameio_comments*.json"))):
        if ".ckpt." in p:
            continue
        try:
            d = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        if isinstance(d, list):
            for c in d:
                if isinstance(c, dict) and c.get("id"):
                    seen.setdefault(c["id"], {}).update(c)
    return list(seen.values())


sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes, points, describe, bbox  # noqa: E402


def frame(mp4, t, dst):
    if not os.path.exists(mp4):
        return False
    subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", mp4,
                    "-frames:v", "1", "-y", dst], check=False)
    return os.path.exists(dst)


def draw(src, dst, shs):
    from PIL import Image, ImageDraw
    im = Image.open(src).convert("RGB")
    W, H = im.size
    d = ImageDraw.Draw(im)
    for s in shs:
        col = s.get("color") or "#F27637"
        # stroke scaled to the frame: these are 4K comps and a 3 px line drawn
        # on a 1080-tall review player is invisible at native resolution
        lw = max(4, int(round(float(s.get("size", 3)) * W / 900.0)))
        tool = (s.get("tool") or "rect").lower()
        xy = [(px * W, py * H) for px, py in points(s)]
        if not xy:
            continue
        if tool in ("ellipse", "circle", "oval"):
            xs = [p[0] for p in xy]
            ys = [p[1] for p in xy]
            d.ellipse([min(xs), min(ys), max(xs), max(ys)], outline=col, width=lw)
        elif tool in ("rect", "square", "box"):
            # points() returns the 4 corners; close the loop
            d.line(xy + [xy[0]], fill=col, width=lw, joint="curve")
        elif len(xy) > 1:
            # line and pen are both just polylines once parsed
            d.line(xy, fill=col, width=lw, joint="curve")
        else:
            x, y = xy[0]
            d.ellipse([x - lw * 2, y - lw * 2, x + lw * 2, y + lw * 2],
                      outline=col, width=lw)
    im.save(dst)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    ap.add_argument("comp", help="substring of the comp/file name, e.g. 'API Feed_1'")
    ap.add_argument("--pillar", default="CONNECT")
    ap.add_argument("--champion", action="store_true",
                    help="Champion product videos (CH product tree) instead of WOLF service")
    a = ap.parse_args()

    lang = a.lang.upper()
    want_pillar = "CH product" if a.champion else "WOLF service"
    rows = [c for c in load_comments()
            if (c.get("path") or [None])[0] == lang
            and len(c.get("path") or []) > 1 and c["path"][1] == want_pillar
            and a.comp.lower() in (c.get("file") or "").lower()]
    if not rows:
        print(f"no comments found for {lang} / {want_pillar} / *{a.comp}*")
        return 2

    os.makedirs(OUT, exist_ok=True)
    rows.sort(key=lambda c: (c.get("file") or "", c.get("timestamp") or 0))
    fps = 25.0
    n_drawn = 0
    for i, c in enumerate(rows):
        shs = shapes(c)
        ts = c.get("timestamp")
        t = (ts / fps) if isinstance(ts, (int, float)) else 0.0
        base = c["file"][:-4] if c["file"].endswith(".mp4") else c["file"]
        tag = f"{base}_f{ts}_{i}"

        delivered = os.path.join(REPO, "00_source", "delivered_reference",
                                 a.pillar if not a.champion else "CHAMPION", lang, c["file"])
        cur = None
        for p in glob.glob(os.path.join(REPO, "02_renders", lang, "**", c["file"]),
                           recursive=True):
            cur = p
            break

        made = []
        for label, src in (("delivered", delivered), ("current", cur)):
            if not src:
                continue
            raw = os.path.join(OUT, f"{tag}_{label}_raw.png")
            if not frame(src, t, raw):
                continue
            dst = os.path.join(OUT, f"{tag}_{label}.png")
            if shs:
                draw(raw, dst, shs)
                os.remove(raw)
            else:
                os.replace(raw, dst)
            made.append(dst)

        mark = "DRAWN" if shs else "text-only"
        if shs:
            n_drawn += 1
        print(f"[{mark}] {c['file']} @f{ts}")
        print(f"    {(c.get('text') or '').strip()[:150]}")
        for m in made:
            print(f"    -> {os.path.relpath(m, REPO)}")
        if shs:
            for s in shs:
                # Only `rect` carries x/y/w/h. A `pen` stroke has xs[]/ys[] and a
                # `line` has x1..y2, so printing s['x'] on those formatted None
                # and killed the whole run part-way through a language - after
                # some images had been written, which reads as a partial success
                # rather than a crash. Report every tool from its own geometry.
                b = bbox(s, 1.0, 1.0)
                if b:
                    print(f"       {s.get('tool')} x{b[0]:.3f}-{b[2]:.3f} "
                          f"y{b[1]:.3f}-{b[3]:.3f}")
                else:
                    print(f"       {s.get('tool')} (no readable geometry)")

    print(f"\n{len(rows)} comment(s), {n_drawn} carrying a drawing -> {os.path.relpath(OUT, REPO)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
