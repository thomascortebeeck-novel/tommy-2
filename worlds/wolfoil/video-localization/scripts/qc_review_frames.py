#!/usr/bin/env python3
"""Side-by-side EN-master / localized frame pairs for AI (or human) review.

Wall 3 (`qc_batch.py`) says WHERE pixels deviate; it cannot say WHY.  The
round-5 icon gap and the RU half-sentence were both found by putting a
rendered frame NEXT TO the EN master and looking.  This script makes that
look a standing, scriptable step: for every non-PASS video in
`delivery/_reports/qc_en_diff.csv` (or an explicit --comps list) it writes
half-size hstacked PNGs -- EN master on the left, localized render on the
right -- ready to be read and judged.

    python scripts/qc_review_frames.py                     # all flagged
    python scripts/qc_review_frames.py --comps "EN_CH_COOLANT_8:NL" ...
    python scripts/qc_review_frames.py --sample-pass 5     # spot-check PASSes

Output: delivery/_reports/review/<comp>_<lang>/t<sec>.png (+ index.txt).
Success output is one line per video; details only on failure.
"""
import argparse
import csv
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qc_batch import master_index, find_master           # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = os.path.join(BASE, "output", "batch")
REPORT = os.path.join(BASE, "delivery", "_reports", "qc_en_diff.csv")
REVIEW = os.path.join(BASE, "delivery", "_reports", "review")


def duration(path):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path], capture_output=True, text=True, timeout=60)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def extract(master, cand, dest, samples):
    dur = min(duration(master), duration(cand))
    if dur <= 0:
        return 0, "no duration (unreadable video?)"
    os.makedirs(dest, exist_ok=True)
    made = 0
    # spread through the middle 90% -- first/last frames are often fades
    for i in range(samples):
        t = dur * (0.05 + 0.90 * i / max(1, samples - 1))
        out = os.path.join(dest, "t%06.2f.png" % t)
        if os.path.exists(out):
            made += 1
            continue
        r = subprocess.run(
            ["ffmpeg", "-y", "-v", "error",
             "-ss", "%.3f" % t, "-i", master,
             "-ss", "%.3f" % t, "-i", cand,
             "-filter_complex",
             "[0:v]scale=960:-2[a];[1:v]scale=960:-2[b];[a][b]hstack",
             "-frames:v", "1", out],
            capture_output=True, text=True, timeout=120)
        if r.returncode == 0 and os.path.exists(out):
            made += 1
        else:
            return made, (r.stderr or "ffmpeg failed").strip()[-120:]
    return made, ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--masters",
                    default=os.path.join(BASE, "packages", "EN-masters"))
    ap.add_argument("--samples", type=int, default=5)
    ap.add_argument("--comps", nargs="*", default=[],
                    help='explicit "comp:LANG" pairs, judged or not')
    ap.add_argument("--sample-pass", type=int, default=0,
                    help="also review every Nth PASS video (spot check)")
    a = ap.parse_args()

    idx = master_index(a.masters)
    targets = []                                  # (comp, lang, why)
    if a.comps:
        for spec in a.comps:
            comp, _, lang = spec.rpartition(":")
            targets.append((comp, lang.upper(), "requested"))
    if not a.comps or a.sample_pass:
        if not os.path.exists(REPORT):
            sys.exit("no %s -- run qc_batch.py first" % REPORT)
        passes = 0
        for row in csv.DictReader(open(REPORT, encoding="utf-8")):
            if row["verdict"] == "PASS":
                passes += 1
                if a.sample_pass and passes % a.sample_pass == 0:
                    targets.append((row["comp"], row["lang"], "PASS spot-check"))
            elif not a.comps and row["verdict"] != "NO-MASTER":
                targets.append((row["comp"], row["lang"], row["verdict"]))

    made, problems = 0, []
    for comp, lang, why in targets:
        master = find_master(idx, comp)      # honours the renamed-comp aliases
        cand = os.path.join(OUTDIR, lang, "%s_%s.mp4" % (comp, lang))
        dest = os.path.join(REVIEW, "%s_%s" % (comp, lang))
        if not master:
            problems.append((comp, lang, "no EN master"))
            continue
        if not os.path.exists(cand):
            problems.append((comp, lang, "no rendered mp4"))
            continue
        n, err = extract(master, cand, dest, a.samples)
        made += n
        tag = "OK " if not err else "ERR"
        print("%s %-4s %-42s %d frame pair(s)  [%s]%s"
              % (tag, lang, comp, n, why, ("  " + err) if err else ""))
        if err:
            problems.append((comp, lang, err))
        with open(os.path.join(dest, "index.txt"), "w", encoding="utf-8") as fh:
            fh.write("master: %s\ncandidate: %s\nreason: %s\n"
                     % (master, cand, why))
    print("qc_review_frames: %d pair(s) for %d video(s), %d problem(s) -> %s"
          % (made, len(targets), len(problems), REVIEW))
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
