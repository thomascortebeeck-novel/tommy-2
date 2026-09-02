#!/usr/bin/env python3
"""drift_map_es.py -- where does the CURRENT aep differ from the DELIVERED
video, per comp, per comment frame?

The surgical rule is "only the commented thing may change". For ES that matters
twice over: 16 of the 31 comps are approved CONTINGENT on the header alone, so
any other difference in them is an unapproved change that must be reverted
before they are re-rendered. Eyeballing 40+ side-by-sides to find those is slow
and unreliable; this locates them.

Method: both frames are the same comp at the same frame with identical footage
behind them, so a difference is text/art, not noise. Diff, threshold, and report
connected row-bands with their x-extent, split into:
  HEADER  y < 260   (expected to differ - that IS the fix)
  BODY    y >= 260  (anything here is drift, unless a comment asked for it)

Prints a per-comp verdict. Bands are the places to LOOK - the frame is still
the arbiter, this only says where to point it.
"""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(REPO, "01_work")
SBS = (r"C:/Users/THOMAS~1/AppData/Local/Temp/claude/"
       r"C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/"
       r"scratchpad/sbs_es")
HEADER_Y = 470          # comp-space bottom of the top-left service header block
                        # (measured on the frames: the block runs ~190-420 px
                        #  in the 2160x3840 original, so 260 cut INSIDE it and
                        #  reported the header itself as body drift)
THRESH = 42             # per-pixel luma delta counted as a real difference
MIN_ROW = 12            # pixels in a row before it counts as part of a band
WIDTH = 620             # composite half-width


def bands(mask):
    rows = mask.sum(axis=1)
    out, in_b, s = [], False, 0
    for i, r in enumerate(rows):
        if r > MIN_ROW and not in_b:
            s, in_b = i, True
        elif r <= MIN_ROW and in_b:
            out.append((s, i))
            in_b = False
    if in_b:
        out.append((s, len(rows)))
    res = []
    for a, b in out:
        seg = mask[a:b]
        cols = np.where(seg.sum(axis=0) > 0)[0]
        if len(cols) == 0:
            continue
        res.append((a, b, int(cols.min()), int(cols.max()), int(seg.sum())))
    return res


def main():
    frames = json.load(open(os.path.join(WORK, "es_comment_frames.json"), encoding="utf-8"))
    report = {}
    for comp in sorted(frames):
        tagbase = comp.replace(" ", "").replace("+", "")
        for f in frames[comp]:
            tag = f"{tagbase}_f{f}"
            d = glob.glob(os.path.join(SBS, f"D_{tag}.png"))
            hits = glob.glob(os.path.join(SBS, f"CMP_{tag}__*.png"))
            if not d or not hits:
                continue
            cmp_img = Image.open(hits[0]).convert("L")
            w2, h = cmp_img.size
            half = (w2 - 16) // 2
            a = np.asarray(cmp_img.crop((0, 0, half, h)), dtype=np.int16)
            b = np.asarray(cmp_img.crop((half + 16, 0, w2, h)), dtype=np.int16)
            n = min(a.shape[0], b.shape[0])
            diff = np.abs(a[:n] - b[:n]) > THRESH
            # composites are 620x1102; scale the header cut to that
            hy = int(HEADER_Y / 3840 * n)
            hdr = diff[:hy].sum()
            body = bands(diff[hy:])
            body = [(s + hy, e + hy, x0, x1, px) for s, e, x0, x1, px in body]
            report.setdefault(comp, []).append((f, int(hdr), body))

    # A band spanning nearly the full width is the live-action plate behind the
    # card moving (the two sides can sit a frame apart, and people move), not a
    # text change: MA_1 read as "24 comps drifted" until this was separated out,
    # when its body is in fact pixel-identical to delivered. Text sits inside
    # the card, so a real text band is inset on at least one side.
    def is_background(bd):
        _, _, x0, x1, _ = bd
        return (x1 - x0) > 0.90 * WIDTH

    hdr_only, drifted = [], []
    for comp, entries in report.items():
        allbody = [bd for _, _, bds in entries for bd in bds]
        big = [bd for bd in allbody if bd[4] > 900 and not is_background(bd)]
        if big:
            drifted.append((comp, entries))
        else:
            hdr_only.append(comp)
    print(f"=== HEADER-ONLY DIFFERENCE ({len(hdr_only)} comps) - body matches delivered")
    for c in hdr_only:
        print(f"    {c}")
    print(f"\n=== BODY DIFFERENCES ({len(drifted)} comps) - inspect these frames")
    for comp, entries in drifted:
        print(f"  {comp}")
        for f, hdr, bds in entries:
            big = [bd for bd in bds if bd[4] > 900 and not is_background(bd)]
            if not big:
                continue
            for s, e, x0, x1, px in big[:6]:
                print(f"      f{f:<4d} y {s:4d}-{e:<4d} x {x0:4d}-{x1:<4d} ({px} px)")
    print("\n(coords are in the 620x1102 composite, ~3.5x smaller than the 2160x3840 frame)")


if __name__ == "__main__":
    main()
