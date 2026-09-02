"""Verdict counts, and what each non-PASS class actually means.

The raw counter is not self-explanatory: NEEDS-REVIEW and NO-ZONES are gaps in
the QC net, HEADING-EN and NO-CHANGE are defects in the video, NO-MASTER means
there is nothing to judge against.  Printing them side by side without saying
which is which is how "353 flagged" got read as "353 broken videos".

    python scripts/qc_summary.py
"""
import collections
import csv
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSVP = os.path.join(BASE, "delivery", "_reports", "qc_en_diff.csv")
TRACKER = os.path.join(BASE, "CH_VIDEO_TRACKER.csv")


def deliverables():
    """The 147 comps the tracker actually lists.

    qc_batch judges everything in output/batch, which includes Wolf files and
    renders of comps the client has since renamed -- EN_CH_OEM SPECIFIC 80W90_0
    is one, superseded by PRO MTF 80W90 and surviving only as an orphan file.
    Their verdicts read as Champion failures and are not: an hour went into
    chasing a frame-edge breach on one of them before the tracker said it is
    not delivered.  So the counts are split.
    """
    if not os.path.exists(TRACKER):
        return set()
    return {r["Frame (EN comp)"].strip() for r in
            csv.DictReader(open(TRACKER, encoding="utf-8-sig"))
            if r.get("Frame (EN comp)", "").strip()}

MEANING = {
    "PASS":        "ships",
    "NEEDS-REVIEW": "differs outside the text zones",
    "NO-ZONES":    "no zones derived for this comp -- net gap, not a defect",
    "NO-MASTER":   "no EN master of that name -- nothing to compare against",
    "HEADING-EN":  "DEFECT: heading renders English",
    "NO-CHANGE":   "DEFECT (or protected copy): nothing changed inside any zone",
    "HEADING-UNCHECKED": "heading check could not run -- net gap",
    "ERROR":       "the comparison itself failed",
}


def main():
    if not os.path.exists(CSVP):
        print("no ledger at", CSVP)
        return 1
    rows = list(csv.DictReader(open(CSVP, encoding="utf-8")))
    want = deliverables()
    mine = [r for r in rows if r["comp"] in want]
    other = [r for r in rows if r["comp"] not in want]

    counts = collections.Counter(r["verdict"] for r in mine)
    total = sum(counts.values())
    print("CHAMPION DELIVERABLES -- %d of 882 judged" % total)
    for verdict, n in counts.most_common():
        print("  %-20s %4d  %s" % (verdict, n, MEANING.get(verdict, "")))
    ship = counts.get("PASS", 0)
    print("\n%d of %d judged would reach delivery/ today (%.0f%%)"
          % (ship, total, 100.0 * ship / total if total else 0))

    if other:
        oc = collections.Counter(r["verdict"] for r in other)
        print("\nNOT IN THE TRACKER -- %d row(s), not part of the 882: %s"
              % (len(other), ", ".join("%s=%d" % kv for kv in oc.most_common())))
        comps = sorted({r["comp"] for r in other})
        for c in comps[:12]:
            print("    %s" % c)
        if len(comps) > 12:
            print("    ... and %d more comp(s)" % (len(comps) - 12))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
