"""One workbook listing every video that is NOT simply fine.

Thomas, 17 Aug: keep an overview of the exceptions -- the videos with
truncated copy, the videos whose text landed in the wrong place, and the
videos whose copy Wolf has to shorten.

Everything here is generated from the pipeline's own evidence, never typed by
hand, so re-running it after a fix shows the fix.  Three sources:

  A  run-logs/copy_lost.csv        import_client_copy's word-conservation
                                   post-condition: words the client wrote that
                                   no layer received.  These are HELD from
                                   render by drop_paintfail_jobs, so they
                                   cannot reach a delivered video.
  B  run-logs/deck_split_audit.csv  every imported row compared with the
                                   client's own cell -- the rows that carry
                                   the right words in the wrong place.
  C  the FRAMECLIP holds            copy that still runs past the frame edge
                                   at the smallest type we allow (R9.3), so it
                                   needs a shorter line from Wolf.

    python scripts/exceptions_overview.py

Writes run-logs/EXCEPTIONS.xlsx (and a .csv per sheet beside it, because a
spreadsheet is for reading and a CSV is for diffing).
"""
import collections
import csv
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, "scripts"))
OUT_XLSX = os.path.join(BASE, "run-logs", "EXCEPTIONS.xlsx")
LANGS = ("NL", "FR", "ES", "IT", "DE", "RU")


def delivery_name(comp, lang):
    """What the client calls it.  EN_CH_COOLANT_0 + NL -> NL_CH_COOLANT_0."""
    stem = comp[3:] if comp.startswith("EN_") else comp
    return "%s_%s" % (lang, re.sub(r'[\\/:*?"<>|]', "_", stem))


def product_of(comp):
    """The product folder a frame belongs to, for grouping in the sheet."""
    stem = comp[3:] if comp.startswith("EN_") else comp
    stem = stem[3:] if stem.startswith("CH_") else stem
    return re.sub(r"_[0-9]+.*$", "", stem).strip() or stem


def words(s):
    return [w for w in re.split(r"[^0-9A-Za-zЀ-ӿ]+", (s or "").upper()) if w]


def read(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8-sig") as fh:
        return list(csv.DictReader(fh))


def sheet_a():
    """Videos missing copy, split by WHY -- the two look identical on screen.

    TRUNCATED   a line the importer matched, then cut short.
    LINE MISSING  a line nothing matched at all (rule R8 leaves it in English).
    """
    rows = []
    for r in read(os.path.join(BASE, "run-logs", "copy_lost.csv")):
        comp, lang = r.get("comp", ""), r.get("lang", "")
        if not comp.startswith("EN_CH"):
            continue                    # Wolf Lubricants / 360Tree: task #34
        miss = collections.Counter(r.get("missing", "").split())
        kind = "LINE MISSING"
        for item in (r.get("client_wrote") or "").split(" / "):
            iw = words(item)
            gone = sum(1 for w in iw if miss.get(w))
            if iw and 0 < gone < len(iw):
                kind = "TRUNCATED"      # part of a line arrived, part did not
                break
        rows.append({
            "product": product_of(comp),
            "video": delivery_name(comp, lang),
            "lang": lang,
            "frame": comp,
            "problem": kind,
            "words missing": r.get("words_lost", ""),
            "the missing words": r.get("missing", ""),
            "the client wrote": r.get("client_wrote", ""),
            "status": "HELD -- will not render until fixed",
        })
    rows.sort(key=lambda r: (r["problem"], r["product"], r["frame"], r["lang"]))
    return rows


def sheet_b():
    """Right words, wrong place -- the client's line beside the one we made."""
    rows = []
    for r in read(os.path.join(BASE, "run-logs", "deck_split_audit.csv")):
        rows.append({
            "product": product_of(r.get("frame", "")),
            "video": delivery_name(r.get("frame", ""), r.get("lang", "")),
            "lang": r.get("lang", ""),
            "frame": r.get("frame", ""),
            "The client wrote": r.get("client_wrote", ""),
            "What we imported": r.get("we_imported", ""),
        })
    rows.sort(key=lambda r: (r["product"], r["frame"], r["lang"]))
    return rows


def sheet_c():
    """R9.3: copy that cannot fit at the smallest type we allow.

    Wolf, 13 Aug: text off screen "should never be the case".  The fitter
    shrinks as little as it can and these still cross the frame edge, so the
    answer is a shorter line from Wolf, not a smaller font.
    """
    import drop_paintfail_jobs as d
    rows = []
    for comp, lang in sorted(d.frameclip_pairs(os.path.join(BASE, "ae-work",
                                                            "apply"))):
        rows.append({
            "product": product_of(comp),
            "video": delivery_name(comp, lang),
            "lang": lang,
            "frame": comp,
            "problem": "text runs past the frame edge at the smallest allowed size",
            "we need": "a shorter line from Wolf Oil",
            "status": "HELD -- will not render until the copy is shortened",
        })
    return rows


def write_csv(path, rows):
    if not rows:
        return
    with open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        w.writeheader()
        for r in rows:
            w.writerow(r)


def main():
    a, b, c = sheet_a(), sheet_b(), sheet_c()
    base = os.path.join(BASE, "run-logs")
    write_csv(os.path.join(base, "EXCEPTIONS_A_missing_copy.csv"), a)
    write_csv(os.path.join(base, "EXCEPTIONS_B_wrong_layout.csv"), b)
    write_csv(os.path.join(base, "EXCEPTIONS_C_shorter_copy.csv"), c)

    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
        from openpyxl.utils import get_column_letter
    except ImportError:
        print("openpyxl not available -- CSVs written, no .xlsx")
        return 0

    wb = Workbook()
    head = Font(bold=True, color="FFFFFF")
    fill = PatternFill("solid", fgColor="C00000")
    wrap = Alignment(vertical="top", wrap_text=True)

    ws = wb.active
    ws.title = "Summary"
    trunc = [r for r in a if r["problem"] == "TRUNCATED"]
    miss = [r for r in a if r["problem"] == "LINE MISSING"]
    for row in [
        ["Champion video exceptions", ""],
        ["", ""],
        ["A  copy truncated (line cut short)", len(trunc)],
        ["A  whole line never matched (renders in English)", len(miss)],
        ["B  right words, wrong place", len(b)],
        ["C  needs shorter copy from Wolf (R9.3)", len(c)],
        ["", ""],
        ["frames affected, A", len({r["frame"] for r in a})],
        ["frames affected, B", len({r["frame"] for r in b})],
        ["", ""],
        ["Everything in sheet A and sheet C is HELD: those videos do not", ""],
        ["render, so a truncated or off-frame frame cannot be delivered.", ""],
        ["Sheet B renders -- the words are all present, the layout is wrong.", ""],
        ["", ""],
        ["Regenerate with: python scripts/exceptions_overview.py", ""],
    ]:
        ws.append(row)
    ws["A1"].font = Font(bold=True, size=14)
    ws.column_dimensions["A"].width = 66
    ws.column_dimensions["B"].width = 12

    for title, rows, widths in (
            ("A missing copy", a, [22, 30, 6, 40, 14, 10, 46, 60, 34]),
            ("B wrong layout", b, [22, 30, 6, 40, 62, 62]),
            ("C shorter copy needed", c, [22, 30, 6, 40, 54, 26, 44])):
        ws = wb.create_sheet(title)
        if not rows:
            ws.append(["none"])
            continue
        cols = list(rows[0].keys())
        ws.append(cols)
        for cell in ws[1]:
            cell.font = head
            cell.fill = fill
        for r in rows:
            ws.append([r[c] for c in cols])
        for i, w in enumerate(widths[:len(cols)], start=1):
            ws.column_dimensions[get_column_letter(i)].width = w
        for row in ws.iter_rows(min_row=2):
            for cell in row:
                cell.alignment = wrap
        ws.freeze_panes = "A2"

    wb.save(OUT_XLSX)
    print("A  truncated            %4d video(s)" % len(trunc))
    print("A  whole line missing   %4d video(s)" % len(miss))
    print("B  wrong layout         %4d row(s)" % len(b))
    print("C  needs shorter copy   %4d video(s)" % len(c))
    print("\nwrote %s" % os.path.relpath(OUT_XLSX, BASE))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
