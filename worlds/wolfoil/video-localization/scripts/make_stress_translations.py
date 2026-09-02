#!/usr/bin/env python3
"""Fill a workbook with length-expanded pseudo-translations.

The point of the full-product dry run is to find layouts that break when the
copy grows -- specs tables, QR slides, application lists -- not to produce
deliverable text.  Real translations arrive from Wolf Oil on Friday; waiting
for them to discover a broken layout would mean discovering it on the client's
time instead of ours.

Words are lengthened using their own letters so the result still looks like
running text and can be judged by eye.  Markup and break marks are preserved
exactly, because the importer's handling of them is part of what is under
test.

German is the usual worst case for expansion against English, around +30%.

    python scripts/make_stress_translations.py workbooks-pilot NL 1.30
"""
import csv
import io
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOKEN = re.compile(r"(\*\*|⏎|\s+)")          # kept verbatim
VOWELS = "aeiouAEIOU"


def expand_word(w, factor):
    """Lengthen one word to roughly `factor` x its length, using its own letters."""
    target = max(len(w), int(round(len(w) * factor)))
    if target <= len(w) or len(w) < 3:
        return w
    out = list(w)
    # Double interior vowels first -- that is what long compounds look like.
    i = 1
    while len("".join(out)) < target and i < len(out) - 1:
        if out[i] in VOWELS:
            out[i] = out[i] * 2
        i += 1
    s = "".join(out)
    if len(s) < target:                       # still short: repeat a syllable
        mid = w[1:min(4, len(w) - 1)] or w[1:2]
        while len(s) < target:
            s = s[:2] + mid + s[2:]
    return s[:target + 1]


def expand(text, factor):
    parts = TOKEN.split(text)
    return "".join(p if (TOKEN.fullmatch(p) or not p) else
                   " ".join(expand_word(w, factor) for w in p.split(" "))
                   for p in parts)


def main():
    wb = sys.argv[1] if len(sys.argv) > 1 else "workbooks-pilot"
    lang = (sys.argv[2] if len(sys.argv) > 2 else "NL").upper()
    factor = float(sys.argv[3]) if len(sys.argv) > 3 else 1.30
    if not os.path.isabs(wb):
        wb = os.path.join(BASE, wb)
    path = os.path.join(wb, "%s.csv" % lang)
    col = "translation (%s)" % lang

    with io.open(path, encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    cols = list(rows[0].keys())

    filled = grew = 0
    for r in rows:
        if r[col].strip():                    # never overwrite real copy
            continue
        src = r["english"]
        r[col] = expand(src, factor)
        filled += 1
        grew += len(r[col]) - len(src)
    with io.open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, lineterminator="\r\n")
        w.writeheader()
        w.writerows(rows)
    print("%s: filled %d empty rows at x%.2f (+%d characters overall)"
          % (lang, filled, factor, grew))


if __name__ == "__main__":
    main()
