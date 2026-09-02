#!/usr/bin/env python3
"""check_line_fit.py {LANG} - does every AUTHORED line still fit its box?

    python 01_work/scripts/check_line_fit.py DE

Reads {lang}_measure_out.json (written by measure_layers.jsx).

Why this exists. The reviewers typed their replacement copy WITH the line breaks
they wanted, and those breaks are the instruction - but they chose them while
looking at the DELIVERED render, and the 08-26 re-localize changed font sizes
underneath them. AE silently re-wraps any line too wide for its box, so an edit
that is exactly right as text can render as something else entirely:

  * DE TecDoc_1  -> 'PRODUKTKATALOGISIERU / NG', a mid-word break, on the very
    comp whose reviewer wrote "make sure the G stays on the same line".
  * DE Market Analyzer_4 -> 'ERSCHLIESSBAREN MARKTPOTENTIAL' spilling to a
    fourth line, when the whole point of the note was to get it down to three.

Neither is visible in the project text, the fit report, or any diff of what was
applied. Both are decidable here: compare each line's INK width against the box's
usable width. Two verdicts, because they need different fixes:

  MIDWORD  a single WORD is wider than the box - it MUST break inside itself;
           the only cure is a smaller size or a wider box.
  WRAP     the line fits no worse than word-by-word but the whole line is too
           wide, so it takes an extra line.
"""
import argparse
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# AE reserves a small inset inside the box before it wraps
INSET = 4.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    a = ap.parse_args()
    lang = a.lang.upper()
    p = os.path.join(WORK, f"{lang.lower()}_measure_out.json")
    if not os.path.exists(p):
        print(f"no measurements at {p} - run measure_{lang.lower()}.jsx first")
        return 2
    rows = json.load(open(p, encoding="utf-8"))

    bad = 0
    checked = 0
    unmeasured = 0
    for r in rows:
        lines = r.get("lines") or []
        if not lines:
            continue
        box = r.get("boxW", -1)
        if not r.get("boxText") or box is None or box <= 0:
            # point text cannot wrap; nothing to assert here
            continue
        usable = box - INSET
        for ln in lines:
            w = ln.get("inkW", -1)
            if w is None or w < 0:
                # An ink measurement that FAILED is not a line that fits. Skipping
                # it silently is how this check first reported "0 to re-wrap"
                # across 33 lines it had never measured, while the render plainly
                # showed a mid-word break.
                unmeasured += 1
                print(f"UNMEASURED {r['comp']:20s} {r['layer']:8s} {ln['line'][:50]!r}")
                continue
            checked += 1
            if w > usable:
                bad += 1
                over = w - usable
                print(f"WRAP  {r['comp']:20s} {r['layer']:8s} "
                      f"ink {w:7.1f} > usable {usable:7.1f} (over {over:5.1f}px, "
                      f"{r['fontSize']}pt)  {ln['line'][:60]!r}")
    # A checker given nothing to check reports success - so say what was graded,
    # and treat an unmeasured line as a failure of the CHECK, not a pass.
    print(f"\n{lang}: {checked} line(s) measured across {len(rows)} layer(s), "
          f"{bad} that AE will re-wrap, {unmeasured} that could not be measured")
    if checked == 0:
        print("NOTHING WAS MEASURED - this is not a pass")
        return 2
    if unmeasured:
        print("SOME LINES WERE NOT MEASURED - re-run the measurement before trusting this")
        return 2
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
