#!/usr/bin/env python3
"""What did Peter's 17 Aug "Final Packages" actually change?

Compares inventory/NEW17_<slug>.json (the new package walk) against
inventory/<slug>.json (the sources v1 rendered from), per project:

  comps    added / removed, size or duration changes
  layers   added / removed text layers, and for layers present in both:
           TEXT changed, STYLE changed (font/size of first run), GEOMETRY
           changed (box or rect moved/resized beyond 1px)

A byte-diff already proved all five .aeps differ; this answers whether the
DIFFERENCE is artwork we must re-derive zones/bindings for, or a re-save.

    python scripts/diff_new17_inventory.py            # summary to stdout
    python scripts/diff_new17_inventory.py --full     # + every changed key

Writes run-logs/new17_diff.json with the complete lists either way.
"""
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
PROJECTS = ["CH_Product_Coolant_Gear", "CH_e_pulse", "CH_Product_Engine_oil_HD",
            "CH_Product_OEM_Specific", "CH_Product_Pro_Racing"]


def load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def geom(l):
    return tuple(round(l.get(k) or 0) for k in
                 ("box_w", "box_h", "box_x", "box_y",
                  "rect_w", "rect_h", "rect_x", "rect_y"))


def style(l):
    r = (l.get("runs") or [{}])[0]
    return (r.get("font"), r.get("size"))


def main():
    full = "--full" in sys.argv
    out = {}
    for proj in PROJECTS:
        old_p, new_p = "inventory/%s.json" % proj, "inventory/NEW17_%s.json" % proj
        if not (os.path.exists(old_p) and os.path.exists(new_p)):
            print("%-28s SKIPPED (missing %s)" % (proj, old_p if not os.path.exists(old_p) else new_p))
            continue
        old, new = load(old_p), load(new_p)

        oc = {c["name"]: c for c in old["comps"]}
        nc = {c["name"]: c for c in new["comps"]}
        comps_added = sorted(set(nc) - set(oc))
        comps_removed = sorted(set(oc) - set(nc))
        comps_resized = sorted(n for n in set(oc) & set(nc)
                               if (oc[n]["width"], oc[n]["height"],
                                   round(oc[n]["duration"], 2)) !=
                                  (nc[n]["width"], nc[n]["height"],
                                   round(nc[n]["duration"], 2)))

        ol = {l["key"]: l for l in old["layers"]}
        nl = {l["key"]: l for l in new["layers"]}
        lay_added = sorted(set(nl) - set(ol))
        lay_removed = sorted(set(ol) - set(nl))
        text_chg, style_chg, geom_chg = [], [], []
        for k in sorted(set(ol) & set(nl)):
            a, b = ol[k], nl[k]
            if (a.get("text") or "") != (b.get("text") or ""):
                text_chg.append(k)
            if style(a) != style(b):
                style_chg.append(k)
            elif any(abs(x - y) > 1 for x, y in zip(geom(a), geom(b))):
                geom_chg.append(k)

        out[proj] = dict(comps_added=comps_added, comps_removed=comps_removed,
                         comps_resized=comps_resized, layers_added=lay_added,
                         layers_removed=lay_removed, text_changed=text_chg,
                         style_changed=style_chg, geometry_changed=geom_chg,
                         old_counts=dict(comps=len(oc), layers=len(ol)),
                         new_counts=dict(comps=len(nc), layers=len(nl)))

        flat = sum(len(v) for v in (comps_added, comps_removed, comps_resized,
                                    lay_added, lay_removed, text_chg,
                                    style_chg, geom_chg))
        verdict = "RE-SAVE ONLY (no structural change)" if flat == 0 else \
                  "%d change(s)" % flat
        print("%-28s comps %d->%d  layers %d->%d   %s"
              % (proj, len(oc), len(nc), len(ol), len(nl), verdict))
        for label, items in (("comp +", comps_added), ("comp -", comps_removed),
                             ("comp resized", comps_resized),
                             ("layer +", lay_added), ("layer -", lay_removed),
                             ("text changed", text_chg),
                             ("style changed", style_chg),
                             ("geom changed", geom_chg)):
            if not items:
                continue
            shown = items if full else items[:6]
            for it in shown:
                print("    %-13s %s" % (label, it))
            if len(items) > len(shown):
                print("    %-13s ... %d more" % (label, len(items) - len(shown)))

    with open("run-logs/new17_diff.json", "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)
    print("\nwrote run-logs/new17_diff.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
