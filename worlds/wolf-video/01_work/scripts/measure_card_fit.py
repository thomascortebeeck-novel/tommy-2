#!/usr/bin/env python3
"""measure_card_fit.py MP4 SECONDS [--band Y0 Y1] [--edge-from DELIVERED.mp4]

Measure, ON THE RENDERED FRAME, whether the body text stays inside the
translucent card it sits on - the one rule Thomas states absolutely:
"Text should never cross the boundaries of the box around it."

Nothing else in this repo can answer that. The fit report is computed from AE
geometry and has twice said "within bounds" on text that was visibly clipping
its art; the brightness sweep only sees black frames. The card is ART - no comp
geometry marks its edge - so the only place the boundary exists is in pixels.

Finding the card without being told where it is
-----------------------------------------------
The card is a uniform-alpha overlay, so its vertical edges appear as a luminance
step at the SAME x for the card's whole height, while shelves, faces and tools
step at an x that drifts row to row. So every column is scored by how many
text-free probe rows show a step there, and the winner must hold across most of
them - otherwise the edge is reported as UNKNOWN rather than guessed.

Two failure modes already paid for, do not reintroduce:

- the first version took, per row, the first big step going out from the middle.
  Over the FR Co-Visits_2 garage photo it locked onto shelving and reported four
  lines overhanging by up to 789 px. A checker that mis-locates the boundary
  invents defects, which is worse than not measuring.
- the first ink test (`b > r+25 and r < 130`) also matched dark foliage and a
  near-black car showing THROUGH the translucent card on ES P&O Training_4, so it
  measured photo pixels and reported a 62 px overhang that was not text at all.

--edge-from: the reliable way
-----------------------------
On a busy plate the NEW frame often has text running right at (or past) the card
edge, which is exactly when the edge is hardest to see. The DELIVERED cut has the
SAME card art with SHORTER text, so its edge is easy to find. Read the edge from
the delivered clip and the ink from the new one:

    python 01_work/scripts/measure_card_fit.py "02_renders/FR/.../Lubriscan_2.mp4" 3.04 \\
        --band 1080 1620 \\
        --edge-from "00_source/delivered_reference/ENABLE_v2/FR/..._Lubriscan_2.mp4"

That is how FR Lubriscan Oil Analysis_2 was pinned at card edge 1965 / ink 2093 =
128 px outside.

Exit 1 if any line crosses a KNOWN edge; exit 0 with a loud UNKNOWN note if the
edge could not be located (never a silent pass).
"""
import argparse
import collections
import os
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass


def is_ink(p):
    """The body copy is the brand navy (~(20,58,88)) on a light card.

    Keyed on the navy's actual shape - strongly blue-dominant AND clearly
    green-above-red - which dark video is not (foliage/car sample (15,24,26):
    b-r = 11, g-r = 9).
    """
    r, g, b = p
    return b > r + 40 and g > r + 10 and r < 110 and 40 < b < 165


def frame(mp4, secs):
    from PIL import Image
    tmp = os.path.join(os.environ.get("TEMP", "."), "_mcf_%d.png" % (abs(hash(mp4)) % 99999))
    subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{secs:.3f}", "-i", mp4,
                    "-frames:v", "1", "-y", tmp], check=True)
    return Image.open(tmp).convert("RGB")


def text_lines(im, y0, y1):
    """[(ytop, ybot, xleft, xright)] per line of body copy in the band."""
    W, H = im.size
    px = im.load()
    rows = {}
    for y in range(max(0, y0), min(H, y1)):
        xs = [x for x in range(W) if is_ink(px[x, y])]
        if xs:
            rows[y] = (xs[0], xs[-1])
    if not rows:
        return [], rows
    ys = sorted(rows)
    groups, cur = [], [ys[0]]
    for y in ys[1:]:
        if y - cur[-1] <= 4:
            cur.append(y)
        else:
            groups.append(cur)
            cur = [y]
    groups.append(cur)
    # a real line of body copy is tens of px tall; drop specks
    groups = [g for g in groups if len(g) >= 12]
    return [(g[0], g[-1],
             min(rows[y][0] for y in g),
             max(rows[y][1] for y in g)) for g in groups], rows


def card_edges(im, lines):
    """(left, right) or None where no column holds the step across the card."""
    W, H = im.size
    px = im.load()
    if not lines:
        return None, None
    top = lines[0][0]
    bot = lines[-1][1]
    textrows = set()
    for a, b, _, _ in lines:
        textrows.update(range(a, b + 1))
    probe = [y for y in range(max(0, top - 90), min(H, bot + 90))
             if y not in textrows]
    if not probe:
        return None, None

    left_votes, right_votes = collections.Counter(), collections.Counter()
    for y in probe:
        lum = [sum(px[x, y]) / 3 for x in range(W)]
        for x in range(6, W - 6):
            d = lum[x - 3] - lum[x + 3]
            if d > 22:
                right_votes[x] += 1
            elif d < -22:
                left_votes[x] += 1

    ink_l = min(l for _, _, l, _ in lines)
    ink_r = max(r for _, _, _, r in lines)

    def pick(votes, lo, hi):
        best = None
        for x, n in votes.items():
            if lo <= x <= hi and (best is None or n > votes[best]):
                best = x
        if best is None or votes[best] < 0.55 * len(probe):
            return None
        return best

    return pick(left_votes, 0, ink_l + 40), pick(right_votes, ink_r - 40, W - 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mp4")
    ap.add_argument("seconds", type=float)
    ap.add_argument("--band", nargs=2, type=int, default=None,
                    help="y range to search for the text block")
    ap.add_argument("--edge-from", default=None, metavar="MP4",
                    help="read the CARD EDGES from this clip (normally the "
                         "delivered cut, whose shorter text leaves the edge visible)")
    ap.add_argument("--label", default=None)
    a = ap.parse_args()

    im = frame(a.mp4, a.seconds)
    W, H = im.size
    y0, y1 = a.band or (0, H)
    lines, rows = text_lines(im, y0, y1)
    if not lines:
        print("no text lines tall enough to measure in band")
        return 2

    if a.edge_from:
        ref = frame(a.edge_from, a.seconds)
        ref_lines, _ = text_lines(ref, y0, y1)
        card_l, card_r = card_edges(ref, ref_lines or lines)
        src = "delivered"
    else:
        card_l, card_r = card_edges(im, lines)
        src = "this frame"

    name = a.label or os.path.basename(a.mp4)
    print(f"{name} @ {a.seconds:.2f}s  ({W}x{H})")
    print(f"card edges (from {src}): left={card_l}  right={card_r}")
    if card_r is None:
        print("  RIGHT EDGE UNKNOWN -- judge on a native crop, or pass --edge-from "
              "with the delivered clip. NOT a pass.")

    bad = 0
    for (ya, yb, l, r) in lines:
        flag = ""
        if card_r is not None and r > card_r:
            flag += f"  <-- OVERHANGS RIGHT by {r - card_r}px"
            bad += 1
        if card_l is not None and l < card_l:
            flag += f"  <-- OVERHANGS LEFT by {card_l - l}px"
            bad += 1
        pad = (card_r - r) if card_r is not None else None
        print(f"  line y{ya:>5}-{yb:<5} x {l:>5}..{r:<5} w={r - l:<5} "
              f"padR={pad if pad is not None else '?':>5}{flag}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
