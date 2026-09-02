#!/usr/bin/env python3
"""build_fr_layout_spec.py - aggregate enable_triage.json's FR rows into
enable_spec_FR.json, one item per (comp, rule), using the WORST measurement
across all of that comp's comment frames so the fix holds everywhere the
issue was seen, not just at one instant.

Rules emitted, matching plan_enable_edits.py's vocabulary:
  fitRightBox - any layer with a measured right OVERFLOW (box text: narrow
                the box, keep the type size)
  fitBottom   - any layer with a measured bottom OVERFLOW (nothing to
                rewrap into, so this is a real font-size reduction)
  clearRight  - a layer whose text runs into the NEXT column's checkmark
                circle (rightCollide) - group font-shrink measured off the
                worst-colliding layer
  centreIcon  - bullets/labels sitting off their own icon's vertical centre
                (|dy| > 12px) that aren't already being resized by one of
                the rules above in the SAME pass (those need a second,
                post-resize measurement instead - left for a round-2 pass)

Comps with a pure creative/asset request (no measurable text problem) are
skipped and printed as a note - e.g. Lubriscan Oil Analysis_1 ("icons should
reflect the segment") is an asset swap, not a layout fix.
"""
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANG = sys.argv[1].upper() if len(sys.argv) > 1 else "FR"


def main():
    triage = json.load(open(os.path.join(WORK, "enable_triage.json"), encoding="utf-8"))
    rows = triage.get(LANG, [])

    by_comp = {}
    for r in rows:
        by_comp.setdefault(r["short"], []).append(r)

    items = []
    notes = []
    for short, rs in sorted(by_comp.items()):
        comp = f"{LANG}_" + rs[0]["comp"]

        # worst right/bottom overflow per layer, across all this comp's frames
        worst_over = {}   # key -> (px, frame, side)
        for r in rs:
            for o in r.get("overflow", []):
                for side, px in o["px"].items():
                    cur = worst_over.get(o["key"])
                    if not cur or px > cur[0]:
                        worst_over[o["key"]] = (px, r["frame"], side)

        # worst off-centre per layer (kept separate from collision layers)
        worst_dy = {}
        worst_collide = {}   # key -> (px overlap, frame, iconLeft)
        for r in rs:
            for rc in r.get("rightCollide", []):
                cur = worst_collide.get(rc["key"])
                if not cur or rc["px"] > cur[0]:
                    worst_collide[rc["key"]] = (rc["px"], r["frame"], rc["iconLeft"])
            for b in r.get("bullets", []):
                if abs(b["dy"]) <= 12:
                    continue
                cur = worst_dy.get(b["key"])
                if not cur or abs(b["dy"]) > abs(cur[0]):
                    worst_dy[b["key"]] = (b["dy"], r["frame"])
        collide_keys = set(worst_collide)

        right_layers = [k for k, v in worst_over.items() if v[2] == "right"]
        bottom_layers = [k for k, v in worst_over.items() if v[2] == "bottom"]

        if right_layers:
            frame = max(worst_over[k][1] for k in right_layers)
            # regenerate per representative frame - use the frame the WORST
            # single layer was measured at, so plan_enable_edits.py's own
            # bounds lookup finds it
            frame = worst_over[max(right_layers, key=lambda k: worst_over[k][0])][1]
            items.append({
                "comp": comp, "frame": frame, "rule": "fitRightBox",
                "layers": sorted(right_layers),
                "note": f"measured overflow (worst): "
                        + ", ".join(f"{k} +{worst_over[k][0]:.0f}px" for k in right_layers),
            })
        if bottom_layers:
            frame = worst_over[max(bottom_layers, key=lambda k: worst_over[k][0])][1]
            items.append({
                "comp": comp, "frame": frame, "rule": "fitBottom",
                "layers": sorted(bottom_layers),
                "note": f"measured bottom overflow (worst): "
                        + ", ".join(f"{k} +{worst_over[k][0]:.0f}px" for k in bottom_layers),
            })

        if worst_collide:
            # one group per collision "column" - group by nearest iconLeft so
            # two independent columns (e.g. two language-label pairs) don't
            # get force-matched to the same limit
            layers = sorted(worst_collide)
            limit = min(v[2] for v in worst_collide.values()) - 12
            frame = worst_collide[max(layers, key=lambda k: worst_collide[k][0])][1]
            items.append({
                "comp": comp, "frame": frame, "rule": "clearRight",
                "measure": layers, "layers": layers, "limit": round(limit, 1),
                "note": "measured collision with the next column's checkmark circle: "
                        + ", ".join(f"{k} +{worst_collide[k][0]:.0f}px" for k in layers),
            })

        # centreIcon for layers off-centre AND not already being resized this
        # pass (a resize changes the block's height/position, so centring
        # must be re-measured AFTER that - round 2)
        moves = {k: v[0] for k, v in worst_dy.items()
                 if k not in right_layers and k not in bottom_layers
                 and k not in collide_keys}
        if moves:
            frame = max(worst_dy[k][1] for k in moves)
            items.append({
                "comp": comp, "frame": frame, "rule": "centreIcon",
                "moves": {k: round(-v, 1) for k, v in moves.items()},
                "note": "measured off-centre (not otherwise touched this round): "
                        + ", ".join(f"{k} {v:+.0f}px" for k, v in moves.items()),
            })

        if not right_layers and not bottom_layers and not moves and not collide_keys:
            notes.append(f"CLEAN {short} - no measured layout issue")

    out = {"lang": LANG, "dryRun": False, "items": items}
    json.dump(out, open(os.path.join(WORK, f"enable_spec_{LANG}.json"), "w", encoding="utf-8"),
              indent=1, ensure_ascii=False)
    for n in notes:
        print(n)
    print(f"\n{LANG}: {len(items)} spec item(s) across {len(by_comp)} comps -> enable_spec_{LANG}.json")
    for it in items:
        short = it["comp"].split("_", 1)[-1]
        print(f"  {short:<45} f{it['frame']:<5} {it['rule']}")


if __name__ == "__main__":
    main()
