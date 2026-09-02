"""measure_ink.py CUT LANG comp frame y0 y1 x0 x1 [--white]

size_ratio_v1_v2.py finds text by looking for rows DARKER than the band median.
That is right for navy text on a light card and wrong for the cyan pills and
blue blocks, where the text is WHITE on a mid-tone shape: the shape itself is
darker than the surrounding page, so the whole pill registers as one solid band
of "ink" and the measurement silently returns one giant line.

--white flips the polarity: rows are scored on pixels much BRIGHTER than the
band median instead. Restrict x/y to the inside of the shape either way.

    python 01_work/scripts/measure_ink.py v1 RU "Market Analyzer_2" 161 880 1090 700 1500 --white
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
    if not os.path.exists(out):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                        "-vf", f"select=eq(n\\,{frame})", "-vframes", "1", out], check=False)
    return out if os.path.exists(out) else None


def lines(path, y0, y1, x0, x1, white):
    im = Image.open(path).convert("RGB")
    px = im.load()
    W, H = im.size
    x1, y1 = min(x1, W), min(y1, H)
    lums = []
    for y in range(y0, y1, 2):
        for x in range(x0, x1, 4):
            r, g, b = px[x, y]
            lums.append((r + g + b) / 3)
    lums.sort()
    med = lums[len(lums) // 2] if lums else 128
    thr = med + 55 if white else med - 45

    rows = []
    for y in range(y0, y1):
        hit = 0
        for x in range(x0, x1, 2):
            r, g, b = px[x, y]
            v = (r + g + b) / 3
            if (v > thr) if white else (v < thr):
                hit += 1
        rows.append(hit)

    out, cur = [], None
    span = (x1 - x0) // 2
    for i, h in enumerate(rows):
        on = 2 < h < span * 0.95
        if on:
            cur = [y0 + i, y0 + i] if cur is None else [cur[0], y0 + i]
        elif cur is not None:
            if cur[1] - cur[0] >= 7:
                out.append(tuple(cur))
            cur = None
    if cur is not None and cur[1] - cur[0] >= 7:
        out.append(tuple(cur))
    return out, med


def cols(path, y0, y1, x0, x1, white):
    """Ink COLUMNS - the horizontal extent, for 'is it centred in the block'."""
    im = Image.open(path).convert("RGB")
    px = im.load()
    W, H = im.size
    x1, y1 = min(x1, W), min(y1, H)
    lums = []
    for y in range(y0, y1, 2):
        for x in range(x0, x1, 4):
            r, g, b = px[x, y]
            lums.append((r + g + b) / 3)
    lums.sort()
    med = lums[len(lums) // 2] if lums else 128
    thr = med + 55 if white else med - 45
    lo, hi = None, None
    for x in range(x0, x1):
        hit = 0
        for y in range(y0, y1, 2):
            r, g, b = px[x, y]
            v = (r + g + b) / 3
            if (v > thr) if white else (v < thr):
                hit += 1
        if hit > 1:
            lo = x if lo is None else lo
            hi = x
    return lo, hi


def main():
    a = [x for x in sys.argv[1:] if x != "--white"]
    white = "--white" in sys.argv
    if len(a) < 8:
        print(__doc__)
        return 2
    cut, lang, comp, frame = a[0], a[1].upper(), a[2], int(a[3])
    y0, y1, x0, x1 = int(a[4]), int(a[5]), int(a[6]), int(a[7])
    p = grab(cut, lang, comp, frame)
    if not p:
        print(f"no {cut} file for {lang} {comp}")
        return 1
    ls, med = lines(p, y0, y1, x0, x1, white)
    lo, hi = cols(p, y0, y1, x0, x1, white)
    print(f"{cut.upper()} {lang} {comp} @f{frame}  y {y0}..{y1} x {x0}..{x1}  "
          f"{'WHITE' if white else 'DARK'} ink  (median {med:.0f})")
    for i, (t, b) in enumerate(ls, 1):
        print(f"    line {i}: y {t}..{b}  height {b - t}")
    if len(ls) > 1:
        pitches = [ls[i + 1][0] - ls[i][0] for i in range(len(ls) - 1)]
        print(f"    lines={len(ls)}  pitches={pitches}")
    else:
        print(f"    lines={len(ls)}")
    if lo is not None:
        print(f"    ink x {lo}..{hi}  width {hi - lo}  centre {(lo + hi) / 2:.1f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
