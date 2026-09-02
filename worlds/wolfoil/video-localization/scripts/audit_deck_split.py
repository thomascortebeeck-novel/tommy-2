"""Did the import cut the client's copy where the CLIENT cut it?

The Champion product decks put a whole frame's copy in a single cell.  The
client separates the items in that cell with BLANK LINES (and, in the English
column, with leading '-' bullets); the line breaks inside an item are just
their column width, not meaning.  The importer has to re-split that block into
one string per AE text layer, and rule R7 makes the client's own segmentation
the authority for where those cuts fall.

It is not being honoured.  On FR "EN_CH_OEM SPECIFIC 5W-30 UHPD_0" the client
wrote four items; the import produced four rows that each stop short and push
the remainder into the FRONT of the next one:

    client                                   imported
    LE CHOIX INTELLIGENT POUR LES FLOTTES     LE CHOIX INTELLIGENT POUR LES
      MIXTES DE VEHICULES LOURDS                FLOTTES MIXTES
    Simplifie la gestion des stocks pour      DE VEHICULES LOURDS Simplifie la
      les flottes mixtes                        gestion des stocks pour les
    Prolongation des intervalles de vidange   FLOTTES MIXTES Prolongation des
      jusqu'a 200 000 km                        intervalles de vidange jusqu'a
    Homologation officielle Volvo, ...        200 000 KM Homologation officielle

Five of six languages show that same shape on that unit, which is what rules
out a translator slip: no human makes the same word-order error in five
languages.  The client's cell is correct; we cut it in the wrong places.

METHOD.  Per frame, the client's English items and translated items are
parallel lists.  So each imported row is located by its ENGLISH -- which the
importer matched against the .aep and did not invent -- and its translation is
compared with the client item at the same index.  Only frames present in the
loaded workbook are judged; rows belonging to other decks (e-pulse, API Feed,
Reco Tool) are counted as OUT-OF-DECK, never as defects.  An earlier version
of this script skipped that check and reported 929 defects, most of which were
simply rows it had no deck to compare against.

    python scripts/audit_deck_split.py [LANG ...]      # default: all six

Writes run-logs/deck_split_audit.csv -- client item beside imported row, so a
re-import can be diffed against it.
"""
import csv
import os
import re
import sys
import unicodedata

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLIENT = os.path.join(BASE, "client", "CH_product_display", "translations")
WB = os.path.join(BASE, "workbooks-client")
OUT = os.path.join(BASE, "run-logs", "deck_split_audit.csv")
LANGS = ("NL", "FR", "ES", "IT", "DE", "RU")


def fold(s):
    """Accent- and case-insensitive, whitespace-collapsed.

    Comparing raw strings would report false defects: the importer upper-cases,
    normalises quotes, and rejoins the client's soft wraps.  None of that is
    the bug being measured, so all of it is folded away first.
    """
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.replace("’", "'").replace("‘", "'")
    s = re.sub(r"[^0-9A-Za-z']+", " ", s)
    return re.sub(r"\s+", " ", s).strip().upper()


def items(cell):
    """The client's own items in one cell.

    Two conventions appear, sometimes in the same row: blank lines between
    items (the translated columns) and leading '-' bullets with no blank lines
    (the English column).  Both are honoured, blank lines first, because a cell
    that uses blank lines may also contain a hyphenated word at line start.
    """
    if cell is None:
        return []
    raw = [l.strip() for l in
           str(cell).replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    if any(not l for l in raw):
        out, cur = [], []
        for line in raw:
            if not line:
                if cur:
                    out.append(" ".join(cur))
                    cur = []
                continue
            cur.append(line)
        if cur:
            out.append(" ".join(cur))
        return [i.lstrip("-").strip() for i in out if i.strip()]
    out, cur = [], []
    for line in raw:
        if not line:
            continue
        if line.startswith("-") and cur:
            out.append(" ".join(cur))
            cur = [line.lstrip("-").strip()]
        else:
            cur.append(line.lstrip("-").strip() if line.startswith("-") else line)
    if cur:
        out.append(" ".join(cur))
    return [i for i in out if i.strip()]


def frames(lang):
    """comp -> (english items, translated items) from the client's own sheet.

    The sheets lay product blocks out SIDE BY SIDE, so a comp name in one
    column owns the next two populated cells in that row, and the following
    block starts a few columns over.  Walking left to right and remembering the
    last comp name seen pairs them without hard-coding column letters, which
    differ per sheet.
    """
    from openpyxl import load_workbook
    path = None
    for fn in sorted(os.listdir(CLIENT)):
        if fn.upper().startswith(lang + "_") and fn.endswith(".xlsx"):
            path = os.path.join(CLIENT, fn)
            break
    if not path:
        return {}
    wb = load_workbook(path, data_only=True)
    got = {}
    for ws in wb.worksheets:
        for row in ws.iter_rows():
            comp, buf = None, []
            for cell in row:
                v = cell.value
                if v is None or not str(v).strip():
                    continue
                s = str(v).strip()
                if s.upper().startswith("EN_CH") and "\n" not in s:
                    if comp and len(buf) >= 2:
                        got[comp] = (items(buf[0]), items(buf[1]))
                    comp, buf = s, []
                    continue
                if comp is not None:
                    buf.append(v)
            if comp and len(buf) >= 2:
                got[comp] = (items(buf[0]), items(buf[1]))
    return got


def main():
    langs = [a.upper() for a in sys.argv[1:]] or list(LANGS)
    out_rows = []
    print("%-4s %8s %8s %8s %10s %10s"
          % ("LANG", "judged", "correct", "WRONG", "out-of-deck", "no-EN-match"))
    for lang in langs:
        fr = frames(lang)
        # english item -> translated item, across every frame in the deck.
        # An English item that appears in SEVERAL frames ("key benefits" is on
        # most of them) cannot identify which frame a row came from, and
        # keeping the first match made this script blame the importer for its
        # own guess -- 24 of the 79 rows it reported were that.  Ambiguous
        # English is dropped and counted, never judged.
        seen, pair = {}, {}
        for comp, (ens, trs) in fr.items():
            for i, e in enumerate(ens):
                k = fold(e)
                if not k or i >= len(trs):
                    continue
                seen[k] = seen.get(k, 0) + 1
                pair[k] = (comp, trs[i])
        ambiguous = {k for k, n in seen.items() if n > 1}
        pair = {k: v for k, v in pair.items() if k not in ambiguous}
        p = os.path.join(WB, "%s.csv" % lang)
        if not os.path.exists(p):
            continue
        col = "translation (%s)" % lang
        judged = ok = bad = noen = 0
        for r in csv.DictReader(open(p, encoding="utf-8-sig")):
            tr = (r.get(col) or "").replace("**", "").strip()
            en = fold(r.get("english") or "")
            if not tr or not en:
                continue
            if en not in pair:
                noen += 1
                continue
            comp, want = pair[en]
            judged += 1
            if fold(tr) == fold(want):
                ok += 1
            else:
                bad += 1
                out_rows.append({"lang": lang, "frame": comp,
                                 "english": (r.get("english") or "").strip(),
                                 "client_wrote": want, "we_imported": tr})
        print("%-4s %8d %8d %8d %10s %10d"
              % (lang, judged, ok, bad, "-", noen))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["lang", "frame", "english",
                                           "client_wrote", "we_imported"])
        w.writeheader()
        for r in out_rows:
            w.writerow(r)
    print("\nwrote %s (%d mismatching row(s))" % (OUT, len(out_rows)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
