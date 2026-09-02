"""Merge the per-language zone trees into one set of zones per comp.

qc_generic builds its "outside" mask by clearing every zone rectangle, so a
union needs no clever matching: carrying all six languages' rectangles side by
side gives exactly "anywhere text legitimately appears in any language we
ship".  Rectangles that repeat across languages are dropped so the files stay
readable.

The English zones already in qc_zones/ are kept as one more source -- they are
what the client-approved master shows, and dropping them would shrink coverage
wherever a translation happens to be shorter.

    python scripts/union_zones.py            # dry run: report deltas
    python scripts/union_zones.py --apply    # write qc_zones/, keeping a backup
"""
import datetime
import json
import os
import shutil
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
ZONES = os.path.join(BASE, "qc_zones")
BYLANG = os.path.join(BASE, "run-logs", "_zones_by_lang")


def key(z):
    return (round(float(z["x0"]), 1), round(float(z["y0"]), 1),
            round(float(z["x1"]), 1), round(float(z["y1"]), 1))


def area_pct(zones, w, h):
    """Rough coverage: sum of rectangle areas, clipped, ignoring overlap."""
    if not w or not h:
        return 0.0
    tot = 0.0
    for z in zones:
        x0, y0 = max(0.0, float(z["x0"])), max(0.0, float(z["y0"]))
        x1, y1 = min(float(w), float(z["x1"])), min(float(h), float(z["y1"]))
        if x1 > x0 and y1 > y0:
            tot += (x1 - x0) * (y1 - y0)
    return 100.0 * tot / (w * h)


def main():
    write = "--apply" in sys.argv
    comps = sorted(f[:-5] for f in os.listdir(ZONES) if f.endswith(".json")
                   and not f.startswith("_"))
    seen = set(comps)
    for lang in LANGS:
        d = os.path.join(BYLANG, lang)
        if os.path.isdir(d):
            for f in os.listdir(d):
                if f.endswith(".json") and not f.startswith("_"):
                    seen.add(f[:-5])
    comps = sorted(seen)

    backup = os.path.join(BASE, "run-logs",
                          "_zones_pre_union_" + datetime.datetime.now().strftime("%Y%m%d_%H%M%S"))
    grew = added = same = 0
    for comp in comps:
        base_p = os.path.join(ZONES, comp + ".json")
        doc = None
        merged, keys = [], set()
        if os.path.exists(base_p):
            doc = json.load(open(base_p, encoding="utf-8"))
            for z in doc.get("zones", []):
                if key(z) not in keys:
                    keys.add(key(z))
                    merged.append(z)
        before_n, before_doc = len(merged), doc

        for lang in LANGS:
            p = os.path.join(BYLANG, lang, comp + ".json")
            if not os.path.exists(p):
                continue
            ld = json.load(open(p, encoding="utf-8"))
            if doc is None:
                doc = dict(ld)
                doc["zones"] = []
            for z in ld.get("zones", []):
                z = dict(z)
                z["lang"] = lang
                if key(z) not in keys:
                    keys.add(key(z))
                    merged.append(z)

        if doc is None:
            continue
        w, h = doc.get("width"), doc.get("height")
        pct_before = area_pct(merged[:before_n], w, h) if before_doc else 0.0
        pct_after = area_pct(merged, w, h)
        doc["zones"] = merged
        doc["zone_sources"] = ["EN"] + [l for l in LANGS
                                        if os.path.exists(os.path.join(BYLANG, l, comp + ".json"))]

        if before_doc is None:
            added += 1
            tag = "NEW  "
        elif len(merged) > before_n:
            grew += 1
            tag = "GREW "
        else:
            same += 1
            tag = "same "
        if tag != "same ":
            print("  %s %-52s zones %2d -> %2d   coverage %.1f%% -> %.1f%%"
                  % (tag, comp, before_n, len(merged), pct_before, pct_after))
        if write:
            if before_doc is not None:
                os.makedirs(backup, exist_ok=True)
                shutil.copy2(base_p, os.path.join(backup, comp + ".json"))
            json.dump(doc, open(base_p, "w", encoding="utf-8"), ensure_ascii=False)

    print("\n%d comp(s) gained zones, %d newly created, %d unchanged"
          % (grew, added, same))
    if write:
        print("previous zone files in", backup)
    else:
        print("DRY RUN -- re-run with --apply to write")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
