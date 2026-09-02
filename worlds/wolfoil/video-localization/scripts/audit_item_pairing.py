#!/usr/bin/env python3
"""Which client cells does `align_items` pair WRONGLY?

`align_items` (import_client_copy) pairs the English cell's items with the
translated cell's items BY POSITION, and accepts the pairing whenever the two
counts agree.  Counts agreeing is not the same as the boundaries meaning the
same thing.  When a translator puts their blank line somewhere else than the
English has it, the counts can still match while every item is off:

    EN   item 0  "Key Benefit"                      (11 chars)
         item 1  "Suitable for 2.2L BlueHDi ... "   (96 chars)
    DE   item 0  "WICHTIGSTE VORTEILE / Geeignet fur / 2,2-Liter- ... "  (79)
         item 1  "- vorwiegend leichte Nutzfahrzeuge."                   (35)

Two items each, so the pairing is accepted, and the red 175pt TITLE layer is
handed 79 characters of body copy.  That is
EN_CH_OEM SPECIFIC 0W-30_7 DE, reported by Thomas from frame.io on 17 Aug.

The tell is arithmetic, not linguistic: a translation is roughly as long as its
source.  Per cell we take the cell's OWN expansion (total TR chars / total EN
chars) as the norm -- German runs long, Russian longer -- and flag any item
whose individual ratio departs from its cell's norm by more than `--dev`.  A
title given a paragraph reads 6.7x; the paragraph given a fragment reads 0.34x.
Real translation noise stays well inside 2x.

    python scripts/audit_item_pairing.py
    python scripts/audit_item_pairing.py --dev 2.5 --csv run-logs/pairing.csv

Reports only cells align_items actually ACTS on (equal counts, >= 2 items).
Cells whose counts disagree already fall through to the older recovery path and
are a different question.
"""
import argparse
import csv
import glob
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import openpyxl
from import_client_copy import cell_items, cell_lines, en_cell_lines, norm

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DECKS = [
    "client/CH_product_display/translations/*.xlsx",
    "client/WL_connect_pillar/translations/*.xlsx",
]
# A client item that ENDS on one of these is grammatically unfinished: it is a
# lead-in whose subject sits in the next item ("Entwickelt fur" / "Designed
# for").  The translator's blank line landed one line too late.  This does not
# show up in the length test -- the two items stay plausibly sized -- so it is
# counted separately.
DANGLING = {
    "de": ("für", "fur", "und", "mit", "von", "zur", "zum", "auf", "in"),
    "nl": ("voor", "en", "met", "van", "op", "in"),
    "fr": ("pour", "et", "avec", "de", "des", "du", "aux", "à", "a"),
    "es": ("para", "y", "con", "de", "del", "en"),
    "it": ("per", "e", "con", "di", "del", "dei", "in"),
    "ru": ("для", "и", "с", "на", "в"),
    "en": ("for", "and", "with", "of", "to", "in"),
}


def lang_of(path):
    return os.path.basename(path)[:2].lower()


def items_text(lines, items):
    return [" ".join(lines[k].strip() for k in idx if lines[k].strip())
            for idx in items]


def blocks_of(ws):
    """Header row + the Section columns, exactly as import_section finds them."""
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        cols = [c.column for c in row if c.value is not None
                and str(c.value).strip().lower() == "section"]
        if cols:
            return row[0].row, cols
    return None, []


def cells(path):
    """(comp label, EN cell, TR cell) for every populated deck row."""
    wb = openpyxl.load_workbook(path, data_only=True)
    for ws in wb.worksheets:
        header, blocks = blocks_of(ws)
        if header is None:
            continue
        bounds = sorted(blocks) + [ws.max_column + 1]
        for col in blocks:
            nxt = bounds[bounds.index(col) + 1]
            en_col, tr_col = col + 1, col + 2
            for c in range(col + 1, min(nxt, ws.max_column + 1)):
                v = ws.cell(row=header, column=c).value
                label = str(v).strip().lower() if v else ""
                if label.startswith("new copy") or label == "en":
                    en_col = c
                elif label.startswith("translation"):
                    tr_col = c
            comp = None
            for r in range(header + 1, ws.max_row + 1):
                a = ws.cell(row=r, column=col).value
                if a is not None and str(a).strip():
                    comp = str(a).strip()
                en = ws.cell(row=r, column=en_col).value
                tr = ws.cell(row=r, column=tr_col).value
                if comp and en and str(en).strip() and tr and str(tr).strip():
                    yield comp, en, tr


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dev", type=float, default=2.0,
                    help="flag an item whose own EN->TR ratio departs from its "
                         "cell's ratio by more than this factor")
    ap.add_argument("--csv", default="run-logs/item_pairing_audit.csv")
    args = ap.parse_args()

    os.chdir(BASE)
    rows, dangle, seen = [], [], 0
    for pat in DECKS:
        for path in sorted(glob.glob(pat)):
            lang = lang_of(path)
            tails = DANGLING.get(lang, ())
            for comp, en, tr in cells(path):
                en_lines, tr_lines = en_cell_lines(en), cell_lines(tr)
                ei, ti = cell_items(en_lines), cell_items(tr_lines)
                if len(ei) != len(ti) or len(ei) < 2:
                    continue        # align_items declines these
                seen += 1
                et, tt = items_text(en_lines, ei), items_text(tr_lines, ti)
                if not all(et) or not all(tt):
                    continue
                cell_ratio = sum(len(x) for x in tt) / \
                    max(1.0, sum(len(x) for x in et))
                for n, (e, t) in enumerate(zip(et, tt)):
                    dev = (len(t) / max(1.0, len(e))) / max(0.01, cell_ratio)
                    if dev > args.dev or dev < 1.0 / args.dev:
                        rows.append(dict(lang=lang.upper(), comp=comp, item=n,
                                         dev=round(dev, 2),
                                         en_chars=len(e), tr_chars=len(t),
                                         en=e[:70], tr=t[:70]))
                    last = norm(t).split()[-1].strip(".,;:").lower() \
                        if norm(t).split() else ""
                    if last in tails and n + 1 < len(tt):
                        dangle.append(dict(lang=lang.upper(), comp=comp,
                                           item=n, tail=last, tr=t[:70]))

    print("cells align_items acts on : %d" % seen)
    print("items flagged by length    : %d  (in %d cells)"
          % (len(rows), len({(r["lang"], r["comp"]) for r in rows})))
    print("items ending on a lead-in  : %d  (in %d cells)"
          % (len(dangle), len({(d["lang"], d["comp"]) for d in dangle})))
    print()
    for r in sorted(rows, key=lambda r: -r["dev"])[:25]:
        print("  %-3s %-42s item %d  dev %5.2fx  EN %3d -> TR %3d"
              % (r["lang"], r["comp"][:42], r["item"], r["dev"],
                 r["en_chars"], r["tr_chars"]))
        print("        EN %r" % r["en"])
        print("        TR %r" % r["tr"])
    if dangle:
        print("\n  -- items that end on a lead-in word --")
        for d in dangle[:15]:
            print("  %-3s %-42s item %d ends %-8s %r"
                  % (d["lang"], d["comp"][:42], d["item"], d["tail"], d["tr"]))

    if rows:
        os.makedirs(os.path.dirname(args.csv), exist_ok=True)
        with open(args.csv, "w", encoding="utf-8-sig", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
            w.writeheader()
            w.writerows(sorted(rows, key=lambda r: (r["lang"], r["comp"])))
        print("\nwrote %s" % args.csv)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
