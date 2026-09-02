"""Will re-measuring the zones actually turn NEEDS-REVIEW into PASS?

The wave spends about two hours re-deriving zones from 30 language projects on
the theory that the current ones describe where the ENGLISH text sits, so
longer translations fall outside them.  One sample supports it -- EN_CH_E-PULSE
LC COOLANT_0 DE flips at +120 px -- but one sample is not a forecast, and if
the theory is wrong those two hours are wasted and the real cause is still
unfound.

So: take a spread of NEEDS-REVIEW videos across decks and languages, re-judge
each against zones grown by a margin, and count how many flip.  A dilated zone
is a crude stand-in for a properly measured one (it over-covers, where the real
union covers exactly where each language's text goes), so this is an upper
bound on what the zone work can achieve -- which is the number worth knowing
before committing to it.

    python scripts/predict_zone_fix.py [margin] [sample size]
"""
import collections
import csv
import os
import subprocess
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
CSVP = os.path.join(BASE, "delivery", "_reports", "qc_en_diff.csv")


def main():
    margin = int(sys.argv[1]) if len(sys.argv) > 1 else 120
    want = int(sys.argv[2]) if len(sys.argv) > 2 else 8

    rows = [r for r in csv.DictReader(open(CSVP, encoding="utf-8"))
            if r["verdict"] == "NEEDS-REVIEW"
            and os.path.exists(os.path.join(BASE, "qc_zones", r["comp"] + ".json"))
            and os.path.exists(os.path.join(BASE, "output", "batch", r["lang"],
                                            "%s_%s.mp4" % (r["comp"], r["lang"])))]
    # spread the sample across decks AND languages rather than taking the first
    # N, which would all be COOLANT in DE and prove nothing about the rest
    by_deck = collections.defaultdict(list)
    for r in rows:
        stem = r["comp"][6:] if r["comp"].startswith("EN_CH_") else r["comp"]
        by_deck[stem.rsplit("_", 1)[0]].append(r)
    sample, i = [], 0
    while len(sample) < want and any(by_deck.values()):
        for deck in sorted(by_deck):
            if by_deck[deck] and len(sample) < want:
                sample.append(by_deck[deck].pop(i % max(1, len(by_deck[deck]))))
        i += 1

    print("margin=%d px, %d video(s)\n" % (margin, len(sample)))
    flipped = 0
    for r in sample:
        out = subprocess.run(
            [sys.executable, os.path.join(BASE, "scripts", "qc_margin_probe.py"),
             r["comp"], r["lang"], str(margin)],
            capture_output=True, text=True, timeout=1800).stdout
        before = after = "?"
        for line in out.splitlines():
            if "margin=0" in line:
                before = line.split()[2]
            elif "margin=%d " % margin in line.replace("margin=%d" % margin,
                                                       "margin=%d " % margin):
                after = line.split()[2]
        if after == "PASS":
            flipped += 1
        print("  %-46s %-3s  %-13s -> %s" % (r["comp"][:46], r["lang"], before, after))

    print("\n%d of %d flipped to PASS with a %d px allowance"
          % (flipped, len(sample), margin))
    if len(sample):
        print("upper bound on the zone fix: about %.0f%% of NEEDS-REVIEW"
              % (100.0 * flipped / len(sample)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
