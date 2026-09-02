#!/usr/bin/env python3
"""Exactly which deck rows have no composition to localize into.

Answers the question the client will ask: not "51 frames are missing" but
"sheet X, row Y, product Z, frame N".  Two different causes, kept apart because
they need different actions:

  NO PROJECT   the product has no .aep on our side at all -- these live in
               `Engine oil HD` / `OEM Specific`, which were never handed over
               in a form we could inventory.
  NO FRAME     we have the product, but the deck references a frame number
               beyond what the .aep we hold contains -- i.e. their finalized
               master is newer than our copy.

Usage:  python scripts/report_missing_frames.py [LANG]
"""
import io
import os
import re
import sys

import openpyxl

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, "scripts"))

from import_client_copy import (       # noqa: E402
    PROD_RE, build_ch_index, load_inventory, _alnum, cell_lines)

OUT = os.path.join(BASE, "delivery", "_reports")


def main():
    lang = (sys.argv[1] if len(sys.argv) > 1 else "NL").upper()
    comps, slug_of = load_inventory()
    ch_index = build_ch_index(comps)
    known = {t: sorted(f) for t, f in
             ((t, list(f)) for t, f in ch_index.items())}

    deck_dir = os.path.join(BASE, "client", "CH_product_display", "translations")
    hit = [f for f in os.listdir(deck_dir)
           if f.upper().startswith(lang + "_") and f.endswith(".xlsx")
           and not f.startswith("~$")]
    if not hit:
        sys.exit("no %s deck in %s" % (lang, deck_dir))
    path = os.path.join(deck_dir, hit[0])
    wb = openpyxl.load_workbook(path, data_only=True)

    rows = []
    for ws in wb.worksheets:
        header, blocks = None, []
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 6)):
            vals = [(c.column, c.value) for c in row if c.value]
            if any(str(v).strip() == "Frame #" for _, v in vals):
                header = row[0].row
                blocks = [c for c, v in vals if str(v).strip() == "Frame #"]
                break
        if header is None:
            continue
        for col in blocks:
            product = None
            for r in range(1, header):
                v = ws.cell(row=r, column=col).value
                if v and str(v).strip():
                    m = PROD_RE.match(str(v).strip())
                    product = (m.group(1) if m else str(v).strip()).strip()
                    break
            if not product:
                continue
            p = _alnum(product)
            match = [t for t in known
                     if t and (t == p or p.startswith(t) or t.startswith(p))]
            have = sorted(known[match[0]]) if match else []
            for r in range(header + 1, ws.max_row + 1):
                fv = ws.cell(row=r, column=col).value
                if fv is None or not str(fv).strip().isdigit():
                    continue
                frame = int(str(fv).strip())
                if frame in have:
                    continue
                en = ws.cell(row=r, column=col + 3).value
                why = "NO PROJECT" if not match else "NO FRAME"
                rows.append((why, ws.title, product, frame, r,
                             ws.cell(row=r, column=col + 1).value or "",
                             (cell_lines(en)[0] if en else "")[:60],
                             ("frames 0-%d present" % max(have)) if have
                             else "no .aep inventoried"))

    os.makedirs(OUT, exist_ok=True)
    dst = os.path.join(OUT, "missing_frames_%s.csv" % lang)
    with io.open(dst, "w", encoding="utf-8-sig", newline="") as fh:
        import csv
        w = csv.writer(fh)
        w.writerow(["cause", "deck file", "sheet", "product", "frame #",
                    "excel row", "section", "english copy (first line)",
                    "what we hold"])
        for r in rows:
            w.writerow([r[0], hit[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7]])

    # The Windows console is cp1252; the copy is not.  Printing must never be
    # the thing that fails a report.
    def say(s):
        sys.stdout.write(s.encode("ascii", "replace").decode("ascii") + "\n")

    say("deck: %s\n" % hit[0])
    cur = None
    for why, sheet, product, frame, row, _sec, en, hold in sorted(rows):
        key = (why, sheet, product)
        if key != cur:
            cur = key
            say("%-11s sheet %-14s %-32s (%s)" % (why, sheet, product, hold))
        say("              frame %-3d  excel row %-4d  %s" % (frame, row, en))
    print("\n%d rows -> %s" % (len(rows), os.path.relpath(dst, BASE)))
    print("  NO PROJECT: %d   NO FRAME: %d"
          % (sum(1 for r in rows if r[0] == "NO PROJECT"),
             sum(1 for r in rows if r[0] == "NO FRAME")))


if __name__ == "__main__":
    main()
