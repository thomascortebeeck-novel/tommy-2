"""Does any localized render push text off the edge of the frame?

Compares each language against the comp's reference render, looking only at
narrow strips down the left and right edges.  Artwork is identical between
languages, so any difference in those strips is translated text that has run
past where the English sat -- which is the R4a widening overshooting the frame.

Cheap on purpose: qc_generic.frames() decodes a file sequentially from frame 0,
so sampling at 75% of a 500-frame comp decodes ~3.7 GB per video.  This seeks
with `-ss` and crops to the edge strips before the pixels ever leave ffmpeg.

    python scripts/scan_frame_edge.py
    python scripts/scan_frame_edge.py --manifest jobs_360tree_manifest.json
"""
import argparse
import collections
import json
import os
import subprocess
import sys

import numpy as np

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EDGE = 16          # px of frame edge to inspect
THR = 60           # 0-255 channel difference that counts as ink


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                        "format=duration", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def edge_strips(path, secs):
    """Left+right edge strips at each timestamp, as one array per time."""
    out = {}
    for s in secs:
        r = subprocess.run(
            ["ffmpeg", "-v", "error", "-ss", "%.3f" % s, "-i", path,
             "-frames:v", "1", "-filter_complex",
             "[0:v]crop=%d:ih:0:0[l];[0:v]crop=%d:ih:iw-%d:0[r];[l][r]hstack"
             % (EDGE, EDGE, EDGE),
             "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
            capture_output=True)
        buf = r.stdout
        if len(buf) < EDGE * 2 * 3:
            continue
        h = len(buf) // (EDGE * 2 * 3)
        out[s] = np.frombuffer(buf[:h * EDGE * 2 * 3], np.uint8) \
                   .reshape(h, EDGE * 2, 3).astype(np.int16)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", default="jobs_first_manifest.json")
    ap.add_argument("--samples", type=int, default=3)
    args = ap.parse_args()

    man = os.path.join(BASE, args.manifest)
    if not os.path.exists(man):
        print("no manifest: %s" % man)
        return 1
    data = json.load(open(man, encoding="utf-8"))

    by_comp = {}
    for v in data.values():
        if v.get("state") == "done" and v.get("output") \
                and os.path.exists(v["output"]):
            by_comp.setdefault(v["comp"], {})[v["lang"]] = v["output"]

    hits, checked, skipped = [], 0, 0
    for comp, langs in sorted(by_comp.items()):
        if len(langs) < 2:
            skipped += 1
            continue
        ref_lang = sorted(langs)[0]
        dur = duration(langs[ref_lang])
        if dur <= 0:
            skipped += 1
            continue
        secs = [dur * (i + 1) / (args.samples + 1) for i in range(args.samples)]
        ref = edge_strips(langs[ref_lang], secs)
        if not ref:
            skipped += 1
            continue
        for lang, path in sorted(langs.items()):
            if lang == ref_lang:
                continue
            checked += 1
            cand = edge_strips(path, secs)
            worst = 0
            for s, a in ref.items():
                b = cand.get(s)
                if b is None or b.shape != a.shape:
                    continue
                worst = max(worst, int(np.abs(a - b).max()))
            if worst > THR:
                hits.append((comp, lang, worst))

    print("compared %d localized renders against their comp's reference "
          "(%d comps skipped: single language or unreadable)"
          % (checked, skipped))
    print("renders with text within %d px of the left/right frame edge: %d"
          % (EDGE, len(hits)))
    if not hits:
        return 0
    print("\nby language: %s"
          % dict(collections.Counter(l for _, l, _ in hits)))
    print("\ncomps affected:")
    for c in sorted({c for c, _, _ in hits}):
        print("  %-54s %s"
              % (c[:54], " ".join(sorted(l for cc, l, _ in hits if cc == c))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
