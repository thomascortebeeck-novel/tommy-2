#!/usr/bin/env python3
"""Summarize an ae_apply_workbook.jsx report: what fitted, what needed help.

Fitting is where a translation meets a layout that was drawn for English, so
this is the earliest and cheapest place to catch trouble -- before rendering,
which costs minutes per video.  The batch orchestrator uses the same summary
to decide which videos a human should look at.

    python scripts/analyze_fit.py ae-work/apply/CH_e_pulse_NL_report.txt
"""
import collections
import io
import os
import re
import sys

LINE = re.compile(
    r"^\s*(SMALL\s+)?(?P<comp>.+?)\[(?P<idx>\d+)\]\s+(?P<name>.*?)\s+"
    r"x(?P<f>[01]\.\d+)\s+h=(?P<h>\d+)/EN\s+(?P<en>\d+)\s+(?P<fonts>.*)$")


def main():
    path = sys.argv[1]
    small, floored, failed, ok = [], [], [], 0
    factors = []
    over = []
    for ln in io.open(path, encoding="utf-8", errors="ignore"):
        m = LINE.match(ln.rstrip("\n"))
        if not m:
            continue
        f = float(m.group("f"))
        h, en = int(m.group("h")), int(m.group("en"))
        rec = (m.group("comp"), m.group("name")[:34], f, h, en)
        factors.append(f)
        if "FAIL:" in m.group("fonts"):
            failed.append(rec + (m.group("fonts"),))
        if f <= 0.401:
            floored.append(rec)
        elif f < 0.60:
            small.append(rec)
        else:
            ok += 1
        if en and h > en * 1.06:
            over.append(rec)

    n = len(factors)
    if not n:
        sys.exit("no fit lines found in %s" % path)
    factors.sort()
    print("%s" % os.path.basename(path))
    print("  layers fitted        %d" % n)
    print("  scale factor         median %.2f   worst %.2f   at 1.00: %d"
          % (factors[n // 2], factors[0], sum(1 for x in factors if x > 0.999)))
    print("  comfortable (>=0.60) %d" % ok)
    print("  small (<0.60)        %d   <- readable, but visibly smaller than EN"
          % len(small))
    print("  at the floor (0.40)  %d   <- could NOT be made to fit" % len(floored))
    print("  still over EN height %d   <- layout will differ from the master"
          % len(over))
    print("  font substitutions   %d" % len(failed))

    for label, group in (("AT FLOOR", floored), ("OVER EN HEIGHT", over),
                         ("FONT FAILED", failed), ("SMALL", small)):
        if not group:
            continue
        print("\n  %s:" % label)
        by_layer = collections.Counter(g[1] for g in group)
        for name, count in by_layer.most_common(8):
            ex = next(g for g in group if g[1] == name)
            print("    %-36s x%d   e.g. %s  (h=%d vs EN %d, x%.2f)"
                  % (name, count, ex[0][:30], ex[3], ex[4], ex[2]))
        if len(by_layer) > 8:
            print("    ... and %d more layer names" % (len(by_layer) - 8))


if __name__ == "__main__":
    main()
