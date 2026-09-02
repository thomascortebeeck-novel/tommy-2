"""size_ratio_v1_v2.py LANG comp frame y0 y1 [x0 x1]

"Change it back to the previous version" needs a NUMBER, and V1's font sizes are
not recoverable from the project - the 2026-08-26 re-localize overwrote them.
So measure them off the two delivered cuts instead: find the text ink rows in
the same region of V1 and V2, and report per-line heights plus the V1/V2 ratio.

That ratio is what gets applied to the layer's fontSize. Line COUNT comes out of
the same pass, which is usually the other half of the note.

    python 01_work/scripts/size_ratio_v1_v2.py IT "Market Analyzer_4" 89 1100 1600
    python 01_work/scripts/size_ratio_v1_v2.py IT "TecDoc_5" 170 500 1200 400 1800
"""
import os
import subprocess
import sys

from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TMP = os.path.join(REPO, "01_work", "qc", "_ratio")


def grab(cut, lang, comp, frame):
    src = os.path.join(REPO, "00_source", "delivered_reference", f"CONNECT_{cut}", lang,
                       f"{lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{comp}.mp4")
    if not os.path.exists(src):
        return None
    os.makedirs(TMP, exist_ok=True)
    out = os.path.join(TMP, f"{cut}_{comp}_{frame}.png")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                    "-vf", f"select=eq(n\\,{frame})", "-vframes", "1", out], check=False)
    return out if os.path.exists(out) else None


def ink_rows(path, y0, y1, x0, x1):
    """Rows carrying text ink, grouped into lines. Text here is always darker
    than its card, so a per-row count of 'much darker than this band's median'
    separates glyphs from both the card and the photography behind it."""
    im = Image.open(path).convert("RGB")
    px = im.load()
    W, H = im.size
    x1 = min(x1, W)
    y1 = min(y1, H)
    lums = []
    for y in range(y0, y1, 3):
        for x in range(x0, x1, 6):
            r, g, b = px[x, y]
            lums.append((r + g + b) / 3)
    lums.sort()
    med = lums[len(lums) // 2] if lums else 128
    thr = med - 45

    rows = []
    for y in range(y0, y1):
        hit = 0
        for x in range(x0, x1, 2):
            r, g, b = px[x, y]
            if (r + g + b) / 3 < thr:
                hit += 1
        rows.append(hit)

    lines, cur = [], None
    span = (x1 - x0) // 2
    for i, h in enumerate(rows):
        on = h > 4 and h < span            # ignore full-width bands (bars, edges)
        if on:
            cur = [y0 + i, y0 + i] if cur is None else [cur[0], y0 + i]
        elif cur is not None:
            if cur[1] - cur[0] >= 8:
                lines.append(tuple(cur))
            cur = None
    if cur is not None and cur[1] - cur[0] >= 8:
        lines.append(tuple(cur))
    return lines, med


def main():
    if len(sys.argv) < 6:
        print(__doc__)
        return 2
    lang, comp, frame = sys.argv[1].upper(), sys.argv[2], int(sys.argv[3])
    y0, y1 = int(sys.argv[4]), int(sys.argv[5])
    x0 = int(sys.argv[6]) if len(sys.argv) > 6 else 150
    x1 = int(sys.argv[7]) if len(sys.argv) > 7 else 2010

    out = {}
    for cut in ("v1", "v2"):
        p = grab(cut, lang, comp, frame)
        if not p:
            print(f"{cut.upper()}: no file for {lang} {comp}")
            continue
        lines, med = ink_rows(p, y0, y1, x0, x1)
        hs = [b - a for a, b in lines]
        out[cut] = hs
        print(f"{cut.upper()} {comp} @f{frame}  band y {y0}..{y1}  (bg median {med:.0f})")
        for i, (a, b) in enumerate(lines, 1):
            print(f"    line {i}: y {a}..{b}  height {b - a}")
        if len(lines) > 1:
            pitches = [lines[i + 1][0] - lines[i][0] for i in range(len(lines) - 1)]
            out[cut + "_pitch"] = pitches
            print(f"    lines={len(lines)}  pitches={pitches}")
        else:
            print(f"    lines={len(lines)}")

    if "v1" in out and "v2" in out and out["v1"] and out["v2"]:
        # PITCH is the reliable ratio: it is the leading, which scales exactly
        # with font size. Line HEIGHT depends on which glyphs happen to carry
        # ascenders or descenders, so it only agrees by luck.
        def med_pitch(key):
            p = out.get(key + "_pitch") or []
            return sorted(p)[len(p) // 2] if p else None
        p1, p2 = med_pitch("v1"), med_pitch("v2")
        if p1 and p2:
            print(f"\nV1 median pitch {p1}px, V2 {p2}px  ->  apply x{p1 / p2:.3f} to V2")
        a, b = max(out["v1"]), max(out["v2"])
        print(f"(tallest-line cross-check: {a} vs {b} -> x{a / b:.3f})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
