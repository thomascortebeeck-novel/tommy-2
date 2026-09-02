#!/usr/bin/env python3
"""sweep_containment.py [LANG ...] -- does any edited text cross its card?

Answers, for EVERY on-head comment on an in-scope (Needs Review) ENABLE comp, at
that comment's own timestamp: is every line of body copy inside the translucent
card it sits on? That is Thomas's one absolute rule, it is the single most
repeated thing in Wolf's feedback, and no existing check can see it - the fit
report is AE geometry (it has twice said "within bounds" on text visibly
clipping its art) and the brightness sweep only finds black frames.

Doing it by eye does not scale to 79 frames and cannot resolve 13 px on a
2160-wide portrait comp, which is the size of the real misses here.

Method
------
* text lines: brand-navy ink, keyed on the navy's actual shape so the photo
  behind the translucent card does not register (dark foliage and a near-black
  car both did, in the first version, and produced a 62 px "overhang" made
  entirely of photo).
* blocks: lines separated by a big vertical gap are different cards, and each is
  judged against its OWN card.
* card edges: taken from the DELIVERED cut at the same timestamp. Same card art,
  but shorter text - so the edge is still visible, which is exactly what it is
  not on the new frame when the text is running past it. Edges are voted per
  COLUMN across the card's height: the card is a uniform-alpha overlay so its
  edge holds at one x, while shelving/faces/tools drift row to row.
* an edge that does not hold across >=55% of probe rows is reported UNKNOWN.
  Never a silent pass: mis-locating the boundary invents defects (an early
  version called four lines "789 px over" by locking onto a garage shelf).

    python 01_work/scripts/sweep_containment.py            # all six
    python 01_work/scripts/sweep_containment.py FR NL

Exit 1 if any line overhangs a known edge.
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from measure_card_fit import frame, text_lines, card_edges  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.dirname(HERE)
REPO = os.path.dirname(WORK)
SWEEP = os.path.join(WORK, "frameio", "enable_round3_0831.json")
DELIVERED = os.path.join(REPO, "00_source", "delivered_reference", "ENABLE_v2")

FPS = 25.0
BLOCK_GAP = 130          # px between two different cards' text
PAD_WARN = 25            # padding under this is "grazing", worth reporting


def blocks_of(lines):
    out, cur = [], [lines[0]]
    for ln in lines[1:]:
        if ln[0] - cur[-1][1] > BLOCK_GAP:
            out.append(cur)
            cur = [ln]
        else:
            cur.append(ln)
    out.append(cur)
    return out


def main():
    langs = [a.upper() for a in sys.argv[1:]] or ["ES", "FR", "NL", "IT", "DE", "RU"]
    rows = json.load(open(SWEEP, encoding="utf-8"))
    over = graze = unknown = checked = 0

    for lang in langs:
        files = [r for r in rows if r["lang"] == lang and r["status"] != "Approved"
                 and any(c.get("on_head") for c in r["comments"])]
        for r in sorted(files, key=lambda r: r["name"]):
            name = r["name"]
            comp = os.path.splitext(re.sub(r"^.*?HOME-ENABLE-[^_]*_", "", name))[0]
            new = next(iter(glob.glob(os.path.join(
                REPO, "02_renders", lang, "WL_ENABLE", "*", name))), None)
            dele = os.path.join(DELIVERED, lang, name)
            if not new or not os.path.isfile(dele):
                print(f"{lang} {comp}: no local render or no delivered baseline")
                continue

            for ts in sorted({c["timestamp"] for c in r["comments"]
                              if c.get("on_head") and c.get("timestamp") is not None}):
                secs = ts / FPS
                try:
                    imn = frame(new, secs)
                    imd = frame(dele, secs)
                except Exception as e:
                    print(f"{lang} {comp} f{ts}: extract failed ({e})")
                    continue
                lines, _ = text_lines(imn, 0, imn.size[1])
                if not lines:
                    continue
                for blk in blocks_of(lines):
                    checked += 1
                    dlines, _ = text_lines(imd, blk[0][0] - 60, blk[-1][1] + 60)
                    cl, cr = card_edges(imd, dlines or blk)
                    worst = None
                    for (ya, yb, l, rr) in blk:
                        if cr is None:
                            continue
                        pad = cr - rr
                        if worst is None or pad < worst[0]:
                            worst = (pad, ya, l, rr)
                    if cr is None:
                        unknown += 1
                        print(f"  ?  {lang:2s} {comp:32s} f{ts:<4d} "
                              f"y{blk[0][0]}-{blk[-1][1]}  EDGE UNKNOWN")
                    elif worst and worst[0] < 0:
                        over += 1
                        print(f"XX  {lang:2s} {comp:32s} f{ts:<4d} "
                              f"OVER by {-worst[0]:4d}px  (ink {worst[3]} > card {cr})")
                    elif worst and worst[0] < PAD_WARN:
                        graze += 1
                        print(f" !  {lang:2s} {comp:32s} f{ts:<4d} "
                              f"grazing, padR={worst[0]}px  (card {cr})")

    print(f"\n{checked} text block(s) checked: {over} OVER, {graze} grazing "
          f"(<{PAD_WARN}px), {unknown} edge unknown")
    return 1 if over else 0


if __name__ == "__main__":
    sys.exit(main())
