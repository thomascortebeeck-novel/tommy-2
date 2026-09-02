#!/usr/bin/env python3
"""Collect OVERFLOW lines from apply reports into one list for the client.

Rule R6 forbids shrinking for the first exports, so a translation that does not
fit is reported rather than scaled.  This turns those reports into a single CSV
the client can work from: which screen, which text, how much too big.

`ratio` is the localized block's height over the English block's height at the
same type size, so 2.20 means the text needs 2.2x the vertical space the design
allows.  That is the number that decides whether the answer is shorter copy or
a smaller size.

Usage:  python scripts/make_overflow_report.py [LANG ...]
"""
import csv
import glob
import io
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPLY = os.path.join(BASE, "ae-work", "apply")
OUT = os.path.join(BASE, "delivery", "_reports")


def collect(lang):
    rows = []
    for path in sorted(glob.glob(os.path.join(APPLY, "*_%s_report.txt" % lang))):
        proj = os.path.basename(path).replace("_%s_report.txt" % lang, "")
        for line in io.open(path, encoding="utf-8", errors="replace"):
            if not line.startswith("OVERFLOW|"):
                continue
            f = line.rstrip("\n").split("|")
            if len(f) < 9:
                continue
            comp, idx, name, used, enl, h, enh, text = f[1:9]
            try:
                ratio = float(h) / float(enh) if float(enh) else 0.0
            except ValueError:
                ratio = 0.0
            rows.append({
                "language": lang, "project": proj, "comp": comp,
                "layer": name, "text": text,
                "lines_used": used, "lines_english": enl,
                "height": h, "height_english": enh,
                "ratio": "%.2f" % ratio,
            })
    rows.sort(key=lambda r: -float(r["ratio"]))
    return rows


def say(*parts):
    """Print through the Windows console without dying on the copy.

    The console here is cp1252, so a single Cyrillic character in a Russian
    headline raises UnicodeEncodeError and takes the whole report with it --
    after five languages have already been collected and none written.  The
    CSV is UTF-8 regardless; only this progress line is degraded.
    """
    line = " ".join(str(p) for p in parts)
    enc = getattr(sys.stdout, "encoding", None) or "utf-8"
    print(line.encode(enc, "replace").decode(enc, "replace"))


def main():
    langs = [a.upper() for a in sys.argv[1:]] or ["NL", "FR", "ES", "IT",
                                                  "DE", "RU"]
    os.makedirs(OUT, exist_ok=True)
    allrows = []
    for lang in langs:
        rows = collect(lang)
        if not rows:
            continue
        allrows += rows
        worst = rows[0]
        say("%-3s %3d overflowing layers, worst %sx  (%s)"
            % (lang, len(rows), worst["ratio"], worst["text"][:44]))
    if not allrows:
        print("no overflow reported -- run the apply step first")
        return
    path = os.path.join(OUT, "overflow.csv")
    with io.open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(allrows[0].keys()))
        w.writeheader()
        w.writerows(allrows)
    print("\n%d rows -> %s" % (len(allrows), os.path.relpath(path, BASE)))

    # the same phrase overflowing on many screens is ONE copy decision
    by_text = {}
    for r in allrows:
        by_text.setdefault((r["language"], r["text"]), []).append(r)
    print("\nmost repeated (fix once, fixes many):")
    for (lang, text), lst in sorted(by_text.items(),
                                    key=lambda kv: -len(kv[1]))[:8]:
        say("  %-3s x%-3d %-5s  %s" % (lang, len(lst),
                                       lst[0]["ratio"], text[:52]))


if __name__ == "__main__":
    main()
