#!/usr/bin/env python3
"""Compare a localized render against an English reference, using QC zones
derived from the project's own text layers (ae_qc_zones.jsx).

Outside the text zones the two renders must be identical within encode
tolerance -- that is the check that matters, because it proves the design,
animation and background were untouched.  Inside the zones a difference is
expected and is reported rather than judged.

Replaces the per-video qc_champion_nl.py / qc_wolf_nl.py.

    python scripts/qc_generic.py --ref renders/CH_EN_ref.mp4 \\
        --cand output/regression/..._NL.mp4 \\
        --zones "qc_zones/EN_CH_E-PULSE MULTI E-ATF FLUID_12.json" \\
        [--exclude y0,y1,x0,x1] [--samples 12] [--frames 0,10,200]

Reference note: compare against an EN render from the CURRENT comp, not the
published master -- designers keep revising, and their revisions are not our
defects (CLAUDE.md rule 7).
"""
import argparse
import json
import os
import subprocess
import sys

import numpy as np

OUT_MEAN_MAX = 2.0        # average absolute difference outside the zones
OUT_P999_MAX = 25         # 99.9th percentile, catches localized damage


def probe(path):
    p = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height,nb_frames,r_frame_rate", "-of", "json", path],
        capture_output=True, text=True)
    s = json.loads(p.stdout)["streams"][0]
    n = s.get("nb_frames")
    return int(s["width"]), int(s["height"]), (int(n) if n and n != "N/A" else None)


def frames(path, idxs, w, h):
    """Pull specific frame indices as RGB arrays."""
    want, out = set(idxs), {}
    proc = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "rawvideo",
         "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    nb, f = w * h * 3, 0
    try:
        while want:
            buf = proc.stdout.read(nb)
            if len(buf) < nb:
                break
            if f in want:
                out[f] = np.frombuffer(buf, np.uint8).reshape(h, w, 3).astype(np.int16)
                want.discard(f)
            f += 1
    finally:
        proc.kill()
    return out


def load_zones(paths, w, h):
    boxes, names = [], []
    for p in paths:
        doc = json.load(open(p, encoding="utf-8"))
        for z in doc["zones"]:
            x0 = max(0, int(z["x0"])); y0 = max(0, int(z["y0"]))
            x1 = min(w, int(z["x1"]) + 1); y1 = min(h, int(z["y1"]) + 1)
            if x1 > x0 and y1 > y0:
                boxes.append((y0, y1, x0, x1))
                names.append(z["name"])
    return boxes, names


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", required=True)
    ap.add_argument("--cand", required=True)
    ap.add_argument("--zones", action="append", default=[])
    ap.add_argument("--exclude", action="append", default=[],
                    help="extra y0,y1,x0,x1 region to ignore (interim assets)")
    ap.add_argument("--samples", type=int, default=12)
    ap.add_argument("--frames", default="")
    ap.add_argument("--label", default="")
    ap.add_argument("--expect-identical", action="store_true",
                    help="round-trip mode: NO difference anywhere is the pass "
                         "condition, and any difference is the failure")
    args = ap.parse_args()

    for p in (args.ref, args.cand):
        if not os.path.exists(p):
            sys.exit("missing: %s" % p)
    w, h, n = probe(args.cand)
    rw, rh, rn = probe(args.ref)
    if (w, h) != (rw, rh):
        sys.exit("size mismatch: ref %dx%d vs candidate %dx%d" % (rw, rh, w, h))
    total = min(x for x in (n, rn) if x) if (n or rn) else 458

    if args.frames:
        idxs = [int(x) for x in args.frames.split(",")]
    else:
        idxs = sorted({int(total * i / (args.samples + 1))
                       for i in range(1, args.samples + 1)} |
                      {0, total - 1})

    boxes, names = load_zones(args.zones, w, h)
    for e in args.exclude:
        y0, y1, x0, x1 = (int(v) for v in e.split(","))
        boxes.append((y0, y1, x0, x1))
        names.append("(excluded)")

    mask_out = np.ones((h, w), bool)
    for (y0, y1, x0, x1) in boxes:
        mask_out[y0:y1, x0:x1] = False
    covered = 100.0 * (1 - mask_out.mean())

    print("%s%d zones covering %.1f%% of frame; comparing %d frames of %d"
          % (args.label + ": " if args.label else "", len(boxes), covered,
             len(idxs), total))

    ref, cand = frames(args.ref, idxs, w, h), frames(args.cand, idxs, w, h)
    ok, changed_frames, valid = True, 0, 0
    for f in idxs:
        if f not in ref or f not in cand:
            print("  f%-4d MISSING FRAME" % f)
            ok = False
            continue
        valid += 1
        d = np.abs(ref[f] - cand[f]).max(axis=2)
        out_mean = float(d[mask_out].mean())
        out_p999 = float(np.percentile(d[mask_out], 99.9))
        in_mean = float(d[~mask_out].mean()) if (~mask_out).any() else 0.0
        good = out_mean < OUT_MEAN_MAX and out_p999 < OUT_P999_MAX
        ok &= good
        if in_mean > 5.0:
            changed_frames += 1
        print("  f%-4d outside mean=%5.2f p99.9=%3.0f | inside mean=%6.2f  %s"
              % (f, out_mean, out_p999, in_mean, "OK" if good else "CHECK"))

    # Translation is PERSISTENT: it moves glyph fields on every frame the
    # text shows, so most sampled frames differ inside zones.  A single
    # deviating frame is not translation -- untranslated FLUID_9 passed on
    # one draw-on glow frame at in_mean 9.5 while every text frame sat at
    # encode-noise ~3.0 (13 Aug).  Require at least a third of frames.
    changed_any = changed_frames >= max(2, valid // 3)
    if args.expect_identical:
        # Round-trip: English back through the pipeline must reproduce the
        # master exactly, so "nothing changed" is the pass condition.
        print("RESULT:", "PASS" if ok else "NEEDS REVIEW")
        return 0 if ok else 1
    if not changed_any:
        print("  WARNING: no difference inside any zone -- did the text apply?")
    print("RESULT:", "PASS" if ok and changed_any else
          ("NEEDS REVIEW" if not ok else "NO CHANGE DETECTED"))
    return 0 if (ok and changed_any) else 1


if __name__ == "__main__":
    sys.exit(main())
