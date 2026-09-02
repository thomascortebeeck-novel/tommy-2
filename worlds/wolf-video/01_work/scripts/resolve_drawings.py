#!/usr/bin/env python3
"""resolve_drawings.py {LANG} - say WHICH LAYER each drawn comment points at.

    python 01_work/scripts/resolve_drawings.py DE

A Frame.io drawing gives a box in comp pixels and no layer. This intersects
that box with the layer rects measured at the SAME frame
({lang}_layer_bounds.json) and names the layer the reviewer meant, with its
text. That is the entire triage bottleneck for the 688 drawn comments here -
"Replace this by that" is unactionable until "this" has a layer index.

Scoring, in order of what actually discriminates:
  * containment - fraction of the DRAWING covered by the layer rect. An
    underline under one text line is mostly inside that line's rect.
  * a penalty for enormous rects. Background plates and adjustment layers span
    the frame and would otherwise "contain" every drawing perfectly; a full
    frame rect is never the answer.
  * a bonus for layers that carry TEXT, since almost every comment here is
    about copy or the box around it.

Prints the top candidates rather than one guess: this is a triage aid, and the
frame (show_annotation.py) remains the arbiter.
"""
import argparse
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes, bbox  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 2160.0, 3840.0


def overlap(a, b):
    x = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    y = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    return x * y


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    ap.add_argument("--top", type=int, default=3)
    a = ap.parse_args()
    lang = a.lang.upper()

    bp = os.path.join(WORK, f"{lang.lower()}_layer_bounds.json")
    if not os.path.exists(bp):
        print(f"no bounds at {bp} - run dump_bounds_{lang.lower()}.jsx first")
        return 2
    bounds = json.load(open(bp, encoding="utf-8"))
    rows = json.load(open(os.path.join(WORK, "frameio_comments_0826_drawings.json"),
                          encoding="utf-8"))

    out = [f"# {lang} CONNECT — drawn comments resolved to layers", "",
           "Each drawing's box is intersected with the layer rects measured at that "
           "same frame. `cover` is how much of the DRAWING the layer contains.", ""]
    n = resolved = 0
    for c in sorted(rows, key=lambda r: (r.get("file") or "", r.get("timestamp") or 0)):
        p = c.get("path") or []
        if not p or p[0] != lang or len(p) < 2 or p[1] != "WOLF service" or "CONNECT" not in p:
            continue
        sh = shapes(c)
        if not sh:
            continue
        m = re.search(r"CAT\+DATA_(.+)\.mp4$", c.get("file") or "")
        ts = c.get("timestamp")
        if not m or not isinstance(ts, (int, float)):
            continue
        comp, fr = m.group(1), str(int(ts))
        layers = (bounds.get(comp) or {}).get(fr) or []
        n += 1

        boxes = [bbox(s, W, H) for s in sh]
        boxes = [b for b in boxes if b]
        if not boxes:
            continue
        dx0 = min(b[0] for b in boxes); dy0 = min(b[1] for b in boxes)
        dx1 = max(b[2] for b in boxes); dy1 = max(b[3] for b in boxes)
        # a hairline underline has zero area; pad so containment is meaningful
        if dx1 - dx0 < 6: dx0, dx1 = dx0 - 3, dx1 + 3
        if dy1 - dy0 < 6: dy0, dy1 = dy0 - 3, dy1 + 3
        draw = (dx0, dy0, dx1, dy1)
        darea = (dx1 - dx0) * (dy1 - dy0)

        scored = []
        for L in layers:
            if not L.get("on"):
                continue
            r = (L["l"], L["t"], L["r"], L["b"])
            # Drop guides and grade layers BY NAME only. An earlier version also
            # dropped anything covering >55 % of the frame, which killed the
            # HEADER_* precomps - they are comp-sized by construction, carry no
            # text of their own, and are exactly what the "top left corner"
            # comments point at. Size alone cannot tell a guide from a target.
            if re.search(r"safe zone|align to this|adjustment layer|hide text|"
                         r"background|\.psd$|_Blue_CMYK", L.get("name") or "", re.I):
                continue
            ov = overlap(draw, r)
            if ov <= 0:
                continue
            cover = ov / darea
            larea = max(1.0, (r[2] - r[0]) * (r[3] - r[1]))
            # a rect covering most of the frame explains nothing
            bloat = min(1.0, larea / (W * H))
            score = cover * (1.0 - 0.85 * bloat) * (1.25 if L.get("text") else 1.0)
            scored.append((score, cover, L))
        scored.sort(key=lambda t: -t[0])

        txt = " ".join((c.get("text") or "").split())
        out.append(f"### {comp} @f{fr}")
        out.append(f"- comment: {txt[:170] if txt else '_(drawing only, no text)_'}")
        out.append(f"- drawing: x {dx0:.0f}–{dx1:.0f}, y {dy0:.0f}–{dy1:.0f} "
                   f"({len(sh)} shape(s): {', '.join(sorted({s.get('tool') for s in sh}))})")
        if scored:
            resolved += 1
            for score, cover, L in scored[:a.top]:
                t = (L.get("text") or "").strip()
                out.append(f"    - **L{L['i']}** cover {cover * 100:.0f}%  "
                           f"`{L['name'][:34]}`" + (f"  — \"{t[:70]}\"" if t else ""))
        else:
            out.append("    - _no visible layer intersects — check the frame_")
        out.append("")

    path = os.path.join(WORK, f"{lang}_DRAWINGS_RESOLVED.md")
    open(path, "w", encoding="utf-8").write("\n".join(out) + "\n")
    print(f"{lang}: {n} drawn comments, {resolved} resolved to a layer "
          f"-> {os.path.basename(path)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
