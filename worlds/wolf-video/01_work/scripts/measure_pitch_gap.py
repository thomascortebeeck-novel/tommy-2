"""measure_pitch_gap.py LANG comp frame y0 y1 [x0 x1] [--white] [--src v2|new]

"There shouldn't be any line spacing between them" has an exact test: the gap
between the two headline layers must equal the leading INSIDE the multi-line
layer. This measures both on the rendered frame and prints the delta to apply.

Why not measure it in After Effects: rect tops are not comparable across lines.
`ZUR DURCHFÜHRUNG` carries an umlaut that sits ABOVE cap height, so its rect top
is ~28 px higher than its cap top, while `ALLES, WAS DIE WERKSTATT` has no
diacritic at all. Equalising rect-top-to-rect-top therefore leaves the VISIBLE
gap uneven - which is exactly how DE's Reco Tool_3 and all five outros came back
still uneven after a pass that believed it had evened them.

So: detect ink bands, discard the thin ones that are diacritic dots, and measure
cap-top to cap-top.

    python 01_work/scripts/measure_pitch_gap.py DE "Reco Tool_3" 73 600 1250 300 1900
    python 01_work/scripts/measure_pitch_gap.py DE "API Feed_6" 470 1850 2300 500 1700 --white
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
TMP = os.path.join(REPO, "01_work", "qc", "_pitch")

# a band shorter than this, sitting just above a real line, is diacritics
DIACRITIC_MAX_H = 38
DIACRITIC_MAX_GAP = 50


def source(lang, comp, which):
    if which == "new":
        root = os.path.join(REPO, "02_renders", lang, "WL_CONNECT")
        want = f"{lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{comp}.mp4"
        for dirpath, _, files in os.walk(root):
            if want in files:
                return os.path.join(dirpath, want)
        return None
    return os.path.join(REPO, "00_source", "delivered_reference", "CONNECT_v2", lang,
                        f"{lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{comp}.mp4")


def grab(lang, comp, frame, which):
    src = source(lang, comp, which)
    if not src or not os.path.exists(src):
        return None
    os.makedirs(TMP, exist_ok=True)
    out = os.path.join(TMP, f"{which}_{comp}_{frame}.png")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src,
                    "-vf", f"select=eq(n\\,{frame})", "-vframes", "1", out], check=False)
    return out if os.path.exists(out) else None


def bands(path, y0, y1, x0, x1, white):
    im = Image.open(path).convert("RGB")
    px = im.load()
    W, H = im.size
    x1, y1 = min(x1, W), min(y1, H)
    out, cur = [], None
    for y in range(y0, y1):
        hit = 0
        for x in range(x0, x1, 3):
            v = sum(px[x, y]) / 3
            if (v > 150) if white else (v < 150):
                hit += 1
        on = hit > 4
        if on:
            cur = [y, y] if cur is None else [cur[0], y]
        elif cur is not None:
            if cur[1] - cur[0] >= 8:
                out.append(tuple(cur))
            cur = None
    if cur is not None and cur[1] - cur[0] >= 8:
        out.append(tuple(cur))
    return out


def drop_diacritics(bs):
    """A thin band immediately above a taller one is an umlaut/accent, not a
    line. Keeping it makes the line above look 28px 'taller' and corrupts every
    gap that crosses it."""
    keep, i = [], 0
    while i < len(bs):
        t, b = bs[i]
        if (i + 1 < len(bs) and (b - t) <= DIACRITIC_MAX_H
                and (bs[i + 1][0] - b) <= DIACRITIC_MAX_GAP
                and (bs[i + 1][1] - bs[i + 1][0]) > (b - t)):
            i += 1          # skip the dots; the next band is the real line
            continue
        keep.append((t, b))
        i += 1
    return keep


def main():
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    white = "--white" in sys.argv
    which = "new"
    for x in sys.argv:
        if x.startswith("--src"):
            which = x.split("=", 1)[1] if "=" in x else "new"
    if len(a) < 5:
        print(__doc__)
        return 2
    lang, comp, frame = a[0].upper(), a[1], int(a[2])
    y0, y1 = int(a[3]), int(a[4])
    x0 = int(a[5]) if len(a) > 5 else 200
    x1 = int(a[6]) if len(a) > 6 else 1960

    for cut in ("v2", "new"):
        p = grab(lang, comp, frame, cut)
        if not p:
            print(f"{cut}: no file")
            continue
        raw = bands(p, y0, y1, x0, x1, white)
        ls = drop_diacritics(raw)
        tops = [t for t, _ in ls]
        gaps = [tops[i + 1] - tops[i] for i in range(len(tops) - 1)]
        label = "delivered" if cut == "v2" else "NEW      "
        print(f"{label} {comp} @f{frame}: {len(raw)} bands -> {len(ls)} lines")
        print(f"    cap tops {tops}")
        print(f"    gaps     {gaps}")
        if len(gaps) >= 2:
            g1, rest = gaps[0], gaps[1:]
            target = sorted(rest)[len(rest) // 2]
            print(f"    gap1={g1}  inner pitch={target}  ->  move line 1 DOWN by {g1 - target} px")
    return 0


if __name__ == "__main__":
    sys.exit(main())
