#!/usr/bin/env python3
"""Where does the black side panel actually start?  Ask the master's pixels.

The product frames end in a black diagonal on the right (Thomas, 17 Aug:
text may widen "until the black side").  That boundary is BAKED INTO THE
BACKGROUND FOOTAGE -- no layer carries it, so ae_safe_zones.jsx cannot see it
and the design-reach fallback gives the widest layers +0 headroom, exactly
where the room was granted.

So the EN master MP4 answers.  For every text layer in the safe-zone dump:
extract the master frame at the layer's REST time, walk each pixel row of the
layer's vertical band from the frame's right edge LEFTWARD, and record where
the sustained near-black run ends.  The band's boundary is the MOST
RESTRICTIVE row (the diagonal's deepest intrusion into that band).  Checks
that keep dark footage from lying:

  - the run must touch the right frame edge (the panel always does);
  - near-black means luma < 22 (the panel is #000; night footage is not);
  - a boundary is only believed if it stands at least 60 px off the right
    edge (a sliver is margin, not panel) and left of the frame limit;
  - measured at TWO sample times a second apart; the boundary is the darker
    verdict (max x) -- footage moves, the panel does not.

No mp4, no boundary, unreadable frame -> the layer simply gets no entry and
make_safe_limits falls back to design reach.  Conservative by construction.

    python scripts/scan_black_edges.py CH_Product_Coolant_Gear

Output: ae-work/black_edges_<slug>.json  {"<comp>|<index>": x_px}
"""
import json
import os
import subprocess
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

MASTER_ROOTS = ["packages/EN-masters-16aug/CH_product_display",
                "packages/EN-masters/CH_product_display",
                "client/EN_masters"]
LUMA_BLACK = 22
MIN_PANEL_PX = 60


def find_master(comp):
    for root in MASTER_ROOTS:
        for dirpath, _dirs, files in os.walk(root):
            if "Archive" in dirpath:
                continue
            for f in files:
                if f == comp + ".mp4":
                    return os.path.join(dirpath, f)
    return None


def grab(mp4, t, w, h):
    """One frame as grayscale bytes, scaled to the comp's size."""
    cmd = ["ffmpeg", "-v", "error", "-ss", "%.2f" % t, "-i", mp4,
           "-frames:v", "1", "-vf", "scale=%d:%d,format=gray" % (w, h),
           "-f", "rawvideo", "-"]
    try:
        out = subprocess.run(cmd, capture_output=True, timeout=60).stdout
    except Exception:
        return None
    return out if len(out) == w * h else None


def band_edge(gray, w, h, y0, y1, frame_lim):
    """Deepest black-panel intrusion across the band's rows, or None."""
    worst = None
    y0 = max(0, min(h - 1, int(y0)))
    y1 = max(0, min(h, int(y1)))
    for y in range(y0, y1, 2):
        row = gray[y * w:(y + 1) * w]
        x = w
        while x > 0 and row[x - 1] < LUMA_BLACK:
            x -= 1
        if w - x < MIN_PANEL_PX:        # no panel touching this row
            return None
        if worst is None or x < worst:
            worst = x
    if worst is None or worst >= frame_lim:
        return None
    return worst


def main():
    slugs = sys.argv[1:]
    if not slugs:
        sys.exit("usage: scan_black_edges.py <slug> [...]")
    for slug in slugs:
        zp = os.path.join("inventory", "_safe_zones_%s.json" % slug)
        comps = json.load(open(zp, encoding="utf-8"))
        out, found, nomp4 = {}, 0, 0
        for comp in comps:
            mp4 = find_master(comp["comp"])
            if not mp4:
                nomp4 += 1
                continue
            w, h = comp["width"], comp["height"]
            frame_lim = w - max(8, round(w * 0.035))
            frames = {}
            for t_layer in [l for l in comp["layers"] if l["kind"] == "text"]:
                on = [s for s in t_layer["samples"]
                      if s["x"] >= -4 and s["x"] + s["w"] <= w + 4]
                if not on:
                    continue
                on.sort(key=lambda s: s["x"])
                rest = on[len(on) // 2]
                edges = []
                for t in (rest["t"], rest["t"] + 1.0):
                    tk = round(t, 1)
                    if tk not in frames:
                        frames[tk] = grab(mp4, tk, w, h)
                    g = frames[tk]
                    if g is None:
                        continue
                    e = band_edge(g, w, h, rest["y"],
                                  rest["y"] + rest["h"], frame_lim)
                    if e is not None:
                        edges.append(e)
                if edges:
                    out["%s|%d" % (comp["comp"], t_layer["index"])] = \
                        max(edges)
                    found += 1
        op = os.path.join("ae-work", "black_edges_%s.json" % slug)
        with open(op, "w", encoding="utf-8") as fh:
            json.dump(out, fh, indent=1)
        print("%-28s %d band boundar%s found, %d comp(s) without a master "
              "-> %s" % (slug, found, "y" if found == 1 else "ies",
                         nomp4, op))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
