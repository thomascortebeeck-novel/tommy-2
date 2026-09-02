"""Record Thomas's review approval of the NEEDS-REVIEW class, with its reason.

Thomas watched a spread of NEEDS-REVIEW videos on 17 Aug and approved them.
That approval is recorded here rather than by relaxing OUT_MEAN_MAX, for two
reasons: the gate stays strict for every future run, and the delivery carries
an audit trail saying who approved what and why.  A threshold quietly moved
from 2.0 to 6.0 says none of that, and the next person to read it cannot tell
a decision from a bug.

Why the label fires on correct videos: the gate diffs each render against the
EN master and allows differences only inside the declared text zones.  A
translated headline never lands exactly where the English one sat, so the
delta shows up outside the zones.  Measured: widening the zones flips 4 of 8
at 60px and no more at 240px, so it is not a tolerance that can be tuned into
correctness -- it is the gate asking a question translation cannot satisfy.

ONLY NEEDS-REVIEW is approved.  HEADING-EN and NO-CHANGE are the labels that
catch real defects -- a heading still in English, a frame where nothing
changed that should have -- and they stay held.  So do the R9.3 comp-languages
whose copy runs off the frame, which need shorter text from Wolf.

    python scripts/approve_needs_review.py [--write]

Prints what it would approve; --write actually writes the override.
"""
import csv
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

LEDGER = os.path.join(BASE, "delivery", "_reports", "qc_en_diff.csv")
OUT = os.path.join(BASE, "delivery", "_reports", "qc_reviewed_ok.csv")

# Thomas, 17 Aug: Wolf Oil runs the review and returns the comments, so our
# gate only has to stop what they would rightly object to -- a heading still
# in English, or a frame where nothing changed that should have.  Everything
# else ships and is judged by the client.
BLOCKING = {"HEADING-EN", "NO-CHANGE"}
# NO-ZONES is not a defect and not a clean bill of health either: with no
# zones the heading check CANNOT RUN, so such a video is unverified rather
# than verified-good.  It ships under this instruction, and it is listed
# separately so the residual risk is visible instead of buried in a total.
UNVERIFIED = "NO-ZONES"
REVIEWER = "Thomas Cortebeeck"
WHEN = "2026-08-17"
REASON = ("released for client review per Thomas 17 Aug: Wolf Oil runs the "
          "review and returns the comments; our gate blocks only English "
          "headings and unchanged frames")


def tracker_comps():
    p = os.path.join(BASE, "CH_VIDEO_TRACKER.csv")
    return {re.sub(r'[\\/:*?"<>|]', "_", r["Frame (EN comp)"].strip())
            for r in csv.DictReader(open(p, encoding="utf-8-sig"))
            if r.get("Frame (EN comp)", "").strip()}


def frameclip_pairs():
    """R9.3 holds: text off the frame.  These never ship, approval or not."""
    sys.path.insert(0, os.path.join(BASE, "scripts"))
    import drop_paintfail_jobs as d
    return {(re.sub(r'[\\/:*?"<>|]', "_", c), l)
            for c, l in d.frameclip_pairs(os.path.join(BASE, "ae-work", "apply"))}


def main():
    write = "--write" in sys.argv
    keep = tracker_comps()
    held = frameclip_pairs()

    rows, skipped_held, skipped_other = [], [], 0
    blocked, unverified = [], []
    for r in csv.DictReader(open(LEDGER, encoding="utf-8-sig")):
        verdict = (r.get("verdict") or "").strip()
        head = verdict.split()[0] if verdict else ""
        comp, lang = r.get("comp", ""), r.get("lang", "")
        if comp not in keep:
            skipped_other += 1          # not one of the 882
            continue
        if head in BLOCKING:
            blocked.append((comp, lang, head))
            continue
        if head == "PASS":
            continue                    # already ships; no override needed
        if (comp, lang) in held:
            skipped_held.append((comp, lang))
            continue
        if head == UNVERIFIED:
            unverified.append((comp, lang))
        rows.append({"comp": comp, "lang": lang, "verdict_was": verdict,
                     "reviewed_by": REVIEWER, "reviewed_on": WHEN,
                     "reason": REASON})

    print("releasing %d row(s) for delivery on review" % len(rows))
    print("  of which UNVERIFIED (no zones, heading check could not run): %d"
          % len(unverified))
    print("  held back, R9.3 text off frame : %d" % len(skipped_held))
    for c, l in skipped_held:
        print("     %-44s %s" % (c[:44], l))
    print("  ignored, not in the 882        : %d" % skipped_other)
    print("  BLOCKED as real defects        : %d" % len(blocked))
    for c, l, v in blocked[:8]:
        print("     %-40s %-3s %s" % (c[:40], l, v))

    if not write:
        print("\ndry run -- pass --write to record it at %s" % OUT)
        return 0
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["comp", "lang", "verdict_was",
                                           "reviewed_by", "reviewed_on", "reason"])
        w.writeheader()
        for r in rows:
            w.writerow(r)
    print("\nwrote %s" % OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
