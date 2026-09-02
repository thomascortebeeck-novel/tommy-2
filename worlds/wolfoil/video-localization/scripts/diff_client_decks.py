"""Cell-level diff between the ingested translation decks and a fresh fetch.

File size is not evidence: the 16 Aug decks differ from the ingested ones by
tens of bytes in every language, which xlsx re-zipping alone can produce.  The
question that matters is whether any WORDS changed, because a copy change means
re-import, re-apply and re-render -- and a re-apply regenerates
ae-work/<project>_<LANG>.aep from the master, discarding every outline-heading
rebuild.  So this reads the cells.

    python scripts/diff_client_decks.py <old-dir> <new-dir>
"""
import os
import sys

try:
    from openpyxl import load_workbook
except ImportError:
    sys.exit("openpyxl not available")


def cells(path):
    """{(sheet, row, col): value} for every non-empty string cell."""
    out = {}
    wb = load_workbook(path, data_only=True, read_only=True)
    for ws in wb.worksheets:
        for r, row in enumerate(ws.iter_rows(values_only=True), 1):
            for c, v in enumerate(row, 1):
                if isinstance(v, str) and v.strip():
                    out[(ws.title, r, c)] = v.strip()
    wb.close()
    return out


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    old_dir, new_dir = sys.argv[1], sys.argv[2]
    names = sorted(f for f in os.listdir(new_dir) if f.lower().endswith(".xlsx"))
    grand = 0
    for name in names:
        op = os.path.join(old_dir, name)
        np_ = os.path.join(new_dir, name)
        if not os.path.exists(op):
            print("%-56s NOT INGESTED YET (new file)" % name[:56])
            continue
        a, b = cells(op), cells(np_)
        changed = [(k, a[k], b[k]) for k in a if k in b and a[k] != b[k]]
        addedk = [k for k in b if k not in a]
        gonek = [k for k in a if k not in b]
        grand += len(changed) + len(addedk) + len(gonek)
        print("%-56s %4d changed, %3d added, %3d removed  (of %d cells)"
              % (name[:56], len(changed), len(addedk), len(gonek), len(a)))
        for k, x, y in changed[:12]:
            print("      %s r%-4d c%-3d" % (k[0][:18], k[1], k[2]))
            print("        was: %s" % x[:110])
            print("        now: %s" % y[:110])
        if len(changed) > 12:
            print("      ... and %d more changed cell(s)" % (len(changed) - 12))
        for k in addedk[:6]:
            print("      ADDED %s r%-4d c%-3d  %s" % (k[0][:18], k[1], k[2], b[k][:90]))
    print("\n%d cell-level difference(s) in total" % grand)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
