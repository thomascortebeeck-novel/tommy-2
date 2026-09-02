"""Did the item-alignment fix BREAK anything the old importer got right?

A fix that repairs one class and quietly damages another is worse than the bug,
so this compares two generations of workbooks-client row by row and reports the
four things that would constitute a regression:

  LOST         a row that HAD a translation and now has none.  Rule R8 leaves
               an unmatched line in English, so a lost row is a frame that
               ships English -- the exact failure the old proportional recovery
               was written to prevent (14 NL / 23 ES / 30 RU frames, with
               EN_CH_COOLANT_0 the client-visible one).
  EMPH LOST    a row that carried ** emphasis and now carries none.  Emphasis
               is derived from the EN master's own run structure, so losing it
               means a bold heading rendering light.
  SHORTER      a row that lost more than a quarter of its words.  Words do not
               evaporate; a big drop means text went missing rather than moving.
  ROWS         the row count itself, which must not fall.

CHANGED rows are expected and are the point of the exercise -- they are counted,
not judged, because audit_deck_split.py already judges them against the client's
own cells.

    python scripts/regress_import.py <before-dir> [after-dir]
"""
import csv
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ("NL", "FR", "ES", "IT", "DE", "RU")


def load(path, lang):
    col = "translation (%s)" % lang
    out = {}
    with open(path, encoding="utf-8-sig") as fh:
        for r in csv.DictReader(fh):
            out[r["id"]] = (r.get(col) or "").strip()
    return out


def main():
    before_dir = sys.argv[1]
    after_dir = sys.argv[2] if len(sys.argv) > 2 else os.path.join(
        BASE, "workbooks-client")
    print("%-4s %6s %6s %7s %6s %8s %9s %8s"
          % ("LANG", "rows", "rows'", "changed", "LOST", "gained", "EMPH LOST",
             "SHORTER"))
    tot = dict(lost=0, emph=0, short=0)
    detail = []
    for lang in LANGS:
        pb = os.path.join(before_dir, "%s.csv" % lang)
        pa = os.path.join(after_dir, "%s.csv" % lang)
        if not (os.path.exists(pb) and os.path.exists(pa)):
            continue
        b, a = load(pb, lang), load(pa, lang)
        changed = lost = gained = emph = short = 0
        for uid, tb in b.items():
            ta = a.get(uid, "")
            if tb and not ta:
                lost += 1
                detail.append(("LOST", lang, uid, tb, ta))
                continue
            if ta and not tb:
                gained += 1
                continue
            if not tb and not ta:
                continue
            if ta != tb:
                changed += 1
                if "**" in tb and "**" not in ta:
                    emph += 1
                    detail.append(("EMPH", lang, uid, tb, ta))
                wb_, wa = len(tb.split()), len(ta.split())
                if wa < wb_ * 0.75:
                    short += 1
                    detail.append(("SHORT", lang, uid, tb, ta))
        for uid in a:
            if uid not in b and a[uid]:
                gained += 1
        print("%-4s %6d %6d %7d %6d %8d %9d %8d"
              % (lang, len(b), len(a), changed, lost, gained, emph, short))
        tot["lost"] += lost
        tot["emph"] += emph
        tot["short"] += short

    print("\nregressions: %d lost, %d emphasis lost, %d markedly shorter"
          % (tot["lost"], tot["emph"], tot["short"]))
    for kind, lang, uid, tb, ta in detail[:14]:
        print("\n  %-5s %s  %s" % (kind, lang, uid[:78]))
        print("    was : %s" % tb[:130])
        print("    now : %s" % (ta[:130] or "(empty)"))
    if len(detail) > 14:
        print("\n  ... %d more" % (len(detail) - 14))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
