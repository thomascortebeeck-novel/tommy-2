#!/usr/bin/env python3
"""Turn the safe-zone dump into per-layer widen limits (R-V2-4/5/6).

ae_safe_zones.jsx reports geometry: every visible layer of every EN_ root
comp, bounds sampled across its own animation.  This script decides what that
geometry MEANS for each text layer:

  max_right   how far the layer's right edge may travel when the v2 ladder
              widens it: the left edge of the nearest BLOCKER to its right
              (the black side panel, an animated icon's sweep) minus a gap,
              never past the frame margin, never less than the EN design
              already uses.
  backing     a shape/solid whose bounds CONTAIN the text -- the red banner
              of COOLANT_2, the ADDITIVES cards of _3-COMPOSITION.  Not a
              limit: rule R-V2-5 grows these WITH the text.

A blocker is a non-text layer that overlaps the text's vertical band and
starts right of the text's right edge.  Animated layers are judged on the
UNION of their sampled bounds -- a sweeping icon owns everywhere it passes.

    python scripts/make_safe_limits.py CH_Product_Coolant_Gear
    python scripts/make_safe_limits.py --gap 24 --all

Output: ae-work/safe_limits_<slug>.json  {layer key: {...}}, consumed by
make_apply into LIMIT lines for the jsx.
"""
import argparse
import json
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
FRAME_MARGIN_PCT = 0.035        # mirror of the jsx frameLimit rule


def union(samples, need_opacity=True):
    xs, ys, xe, ye = [], [], [], []
    for s in samples:
        if need_opacity and s.get("opacity", 100) <= 1:
            continue
        xs.append(s["x"]); ys.append(s["y"])
        xe.append(s["x"] + s["w"]); ye.append(s["y"] + s["h"])
    if not xs:
        return None
    return (min(xs), min(ys), max(xe), max(ye))


def overlap(a0, a1, b0, b1):
    return max(0.0, min(a1, b1) - max(a0, b0))


def settled(samples, w):
    """A text layer's REST bounds: the median on-frame sample.

    The union over samples is right for blockers (a sweeping icon owns its
    whole path) and wrong for the text being fitted: entrances slide in from
    off-frame left, exits slide back out, and both the union and the final
    sample then report a right edge of -238 px for a label that rests at 271.
    Rest is where the layer spends most of its span, so of the samples that
    lie on frame, the median-x one is the design the viewer actually reads."""
    on = [s for s in samples
          if s["x"] >= -4 and s["x"] + s["w"] <= w + 4]
    if not on:
        return None
    on.sort(key=lambda s: s["x"])
    return on[len(on) // 2]


def limits_for(comp, gap, override=None, black=None):
    w = comp["width"]
    frame_lim = w - max(8, round(w * FRAME_MARGIN_PCT))
    texts = [l for l in comp["layers"] if l["kind"] == "text"]
    others = [l for l in comp["layers"] if l["kind"] != "text"]
    # The widest settled EN text in this comp: the design's own proof of how
    # far the usable column extends.  Boundaries baked into FOOTAGE (the
    # black diagonal of the product frames) have no layer geometry at all,
    # so without this cap "no blocker found" would mean "widen to the frame
    # margin" -- straight into the artwork.  A per-comp override
    # (ae-work/safe_overrides.json) grants more room after a human look.
    en_max = 0
    for t in texts:
        s = settled(t["samples"], w)
        if s and s["x"] + s["w"] > en_max:
            en_max = s["x"] + s["w"]
    if override:
        en_max = max(en_max, override)
    out = {}
    for t in texts:
        s = settled(t["samples"], w)
        # No trustworthy rest position (COOLANT_2's banner text is at
        # x=-873 in every sample -- the group's choreography never shows it
        # on frame at the sampled times).  Cross-layer geometry is
        # meaningless then, but CONTAINMENT is position-relative: the shape
        # travels with its text, so the backed flag and the design's padding
        # still hold.  Emit backing only; max_right 0 = no widen constraint.
        trusted = s is not None
        if not trusted:
            ss = sorted(t["samples"], key=lambda q: q["x"])
            if not ss:
                continue
            s = ss[len(ss) // 2]
        tx0, ty0 = s["x"], s["y"]
        tx1, ty1 = s["x"] + s["w"], s["y"] + s["h"]
        th = max(1.0, ty1 - ty0)
        best, blocker, backing = frame_lim, "frame", None
        for o in others:
            ob = union(o["samples"])
            if ob is None:
                continue
            ox0, oy0, ox1, oy1 = ob
            # backing: contains the text almost entirely -> grows, not limits
            if (ox0 <= tx0 + 12 and ox1 >= tx1 - 12 and
                    oy0 <= ty0 + 12 and oy1 >= ty1 - 12):
                # prefer the TIGHTEST containing layer (the card, not a
                # section panel behind the whole column)
                if backing is None or (ox1 - ox0) < backing[1]:
                    backing = (o["name"], ox1 - ox0, ox1)
                continue
            # blocker: right of the text, sharing its vertical band
            if overlap(ty0, ty1, oy0, oy1) < min(th * 0.30, 20):
                continue
            if ox0 < tx1 - 8:
                continue
            cand = ox0 - gap
            if cand < best:
                best, blocker = cand, o["name"]
        # The black side panel, measured from the master's own pixels
        # (scan_black_edges.py).  A real boundary outranks the design-reach
        # heuristic below -- it IS the thing that heuristic approximates.
        pe = (black or {}).get("%s|%d" % (comp["comp"], t["index"]))
        if pe is not None:
            if pe - gap < best:
                best, blocker = pe - gap, "black side (pixels)"
        elif en_max > 0 and best > en_max and blocker == "frame":
            # No measured boundary: never widen past the widest EN text of
            # the comp (or the human override) -- the design's own proof of
            # how far the usable column extends.
            best, blocker = en_max, "EN design reach"
        best = max(best, tx1)
        if not trusted:
            # cross-layer geometry is unusable off frame: keep only the
            # position-relative facts (backing + padding), no widen limit
            best, blocker = 0, "unsampled rest"
        out[(comp["comp"], t["index"], t["name"])] = {
            "max_right": round(best, 1),
            "blocker": blocker,
            "backing": backing[0] if backing else None,
            # the design's own padding between text and its artwork's right
            # edge -- what R-V2-5 preserves when the artwork grows
            "backing_right": round(backing[2], 1) if backing else None,
            "en_right": round(tx1, 1),
            "headroom": round(best - tx1, 1) if trusted else 0,
        }
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="*", help="project slugs (default: every "
                    "inventory/_safe_zones_*.json present)")
    ap.add_argument("--gap", type=float, default=24.0,
                    help="px kept clear between widened text and a blocker")
    args = ap.parse_args()

    slugs = args.slugs
    if not slugs:
        slugs = [f[len("_safe_zones_"):-len(".json")]
                 for f in os.listdir("inventory")
                 if f.startswith("_safe_zones_") and f.endswith(".json")]
    if not slugs:
        sys.exit("no inventory/_safe_zones_*.json -- run ae_safe_zones.jsx")

    for slug in slugs:
        zp = os.path.join("inventory", "_safe_zones_%s.json" % slug)
        comps = json.load(open(zp, encoding="utf-8"))
        inv = json.load(open(os.path.join("inventory", "%s.json" % slug),
                             encoding="utf-8"))
        # (comp, index) -> canonical layer key, so limits land on the same
        # keys the apply files use.
        keymap = {(l["comp"], l["index"]): l["key"] for l in inv["layers"]}
        opath = os.path.join("ae-work", "safe_overrides.json")
        overrides = json.load(open(opath, encoding="utf-8")) \
            if os.path.exists(opath) else {}
        bpath = os.path.join("ae-work", "black_edges_%s.json" % slug)
        black = json.load(open(bpath, encoding="utf-8")) \
            if os.path.exists(bpath) else {}
        result, misses = {}, 0
        for comp in comps:
            for (cname, idx, name), lim in limits_for(
                    comp, args.gap, overrides.get(comp["comp"]),
                    black).items():
                key = keymap.get((cname, idx))
                if key is None:
                    misses += 1
                    continue
                result[key] = lim
        op = os.path.join("ae-work", "safe_limits_%s.json" % slug)
        with open(op, "w", encoding="utf-8") as fh:
            json.dump(result, fh, ensure_ascii=False, indent=1)
        capped = sum(1 for v in result.values() if v["blocker"] != "frame")
        backed = sum(1 for v in result.values() if v["backing"])
        print("%-28s %3d layer(s): %d blocker-capped, %d backed, "
              "%d not in inventory -> %s"
              % (slug, len(result), capped, backed, misses, op))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
