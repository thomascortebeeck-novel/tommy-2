"""Which deliverable comps have NO translation bound at all?

The worst defect is not a mis-fitted line, it is a frame that never received a
word: it renders identical to the English master, ships as a "localized" video,
and QC calls it NO-CHANGE if the comp has zones and nothing at all if it does
not.  EN_CH_COOLANT_5-COOLANT is one -- zero workbook rows in any language --
and it was only visible by accident.

Counts the workbook rows that reach each tracker comp, through precomps as well
as directly, and reports the empty and the nearly-empty.

    python scripts/fully_english_comps.py
"""
import collections
import csv
import json
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]


def main():
    # layer key -> the deliverable comps it appears in
    key_roots = collections.defaultdict(set)
    layer_count = collections.Counter()
    inv = os.path.join(BASE, "inventory")
    for fn in sorted(os.listdir(inv)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        doc = json.load(open(os.path.join(inv, fn), encoding="utf-8"))
        for lay in doc.get("layers", []):
            if not lay.get("key") or not lay.get("text"):
                continue
            roots = {lay["comp"]} if lay.get("comp") else set()
            for u in (lay.get("usages") or []):
                if isinstance(u, dict) and u.get("root"):
                    roots.add(u["root"])
            for r in roots:
                key_roots[lay["key"]].add(r)
                layer_count[r] += 1

    want = [r["Frame (EN comp)"].strip() for r in
            csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"),
                                encoding="utf-8-sig"))
            if r.get("Frame (EN comp)", "").strip()]

    bound = {lang: collections.Counter() for lang in LANGS}
    for lang in LANGS:
        p = os.path.join(BASE, "workbooks-client", "%s.csv" % lang)
        if not os.path.exists(p):
            continue
        for r in csv.DictReader(open(p, encoding="utf-8-sig")):
            for root in key_roots.get(r["id"], ()):
                if (r.get("translation (%s)" % lang) or "").strip():
                    bound[lang][root] += 1

    empty, thin = [], []
    for comp in want:
        total = layer_count.get(comp, 0)
        per = [bound[l].get(comp, 0) for l in LANGS]
        if total and max(per) == 0:
            empty.append((comp, total))
        elif total and max(per) < total / 2.0:
            thin.append((comp, total, per))

    print("FULLY ENGLISH -- %d comp(s) with text layers and no bound "
          "translation in any language:" % len(empty))
    for comp, total in empty:
        print("    %-50s %2d text layer(s)  = %d video(s)" % (comp, total, len(LANGS)))
    print("\n%d video(s) affected\n" % (len(empty) * len(LANGS)))

    print("THIN -- fewer than half the layers bound (%d):" % len(thin))
    for comp, total, per in thin:
        print("    %-50s %2d layers, bound %s"
              % (comp, total, "/".join(str(x) for x in per)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
