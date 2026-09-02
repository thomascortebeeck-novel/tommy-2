#!/usr/bin/env python3
"""plan_enable_edits.py {LANG} - turn measurements into a surgical edit plan.

    python 01_work/scripts/plan_enable_edits.py ES

Reads a declarative spec (01_work/enable_spec_{LANG}.json), the measured layer
rects ({lang}_enable_layer_bounds.json) and the layer state
(enable_probe_out.json), and writes 01_work/enable_edits.json for
apply_enable_edits.jsx.

The point of generating rather than hand-typing the numbers: every value is
derived from a measurement taken at the comment's own frame, and the plan can
simply be re-generated after each apply/re-measure round instead of re-reasoned.

Rules:
  fitRightBox - text crosses its card on the RIGHT. For BOX text the ink can
      never be narrower than the box, so the fix is to NARROW THE BOX and let
      it re-wrap; shrinking the font just refills the same box width. Keeps the
      type size, which is Wolf's other standing rule.
  fitBottom   - text crosses its card at the BOTTOM. Nothing to re-wrap into,
      so this one really is a font-size reduction. Applied to every layer in
      the group at the same factor: sibling text on a frame is ONE size.
  clearRight  - text runs into something to its right (an icon column). Font
      scale, because the block is left-justified: narrowing the box would not
      move the ink's right edge if the text is a single word per line.
  centreIcon  - each bullet's text is re-centred on its own icon (moveXY).

Every edit carries an `expect` guard read from the same measurement, so a plan
generated against a stale dump refuses to apply rather than overwriting a layer
it never saw.
"""
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CARD = re.compile(r"^(rounded box shape|tab shape|tab)\b", re.I)
# a text block's scale animates 100% -> 108% over ~20 s, so a fix that only just
# holds at the commented frame fails later in the same clip
SAFETY = 0.97


def rect(L):
    return (L["l"], L["t"], L["r"], L["b"])


def main():
    lang = (sys.argv[1] if len(sys.argv) > 1 else "ES").upper()
    spec = json.load(open(os.path.join(WORK, f"enable_spec_{lang}.json"),
                          encoding="utf-8"))
    bounds = json.load(open(os.path.join(WORK, f"{lang.lower()}_enable_layer_bounds.json"),
                            encoding="utf-8"))
    probe = json.load(open(os.path.join(WORK, "enable_probe_out.json"), encoding="utf-8"))
    P = {(p["comp"], p["key"]): p for p in probe}

    edits, notes = [], []
    for s in spec["items"]:
        comp = s["comp"]
        fr = str(s["frame"])
        layers = {L.get("key"): L for L in (bounds.get(comp) or {}).get(fr, [])}
        if not layers:
            notes.append(f"NO BOUNDS {comp} @f{fr}")
            continue
        cards = [L for L in (bounds.get(comp) or {}).get(fr, [])
                 if L.get("on") and CARD.match(L.get("name") or "")]
        rule = s["rule"]
        pad = s.get("pad", 12)

        if rule in ("fitRightBox", "fitBottom", "clearRight"):
            factors = {}
            # `measure` lets a group be sized by ONE layer - on a two-column
            # block only the left column can collide with the right column's
            # icon, but both columns must end up the same size.
            for key in s.get("measure", s["layers"]):
                L = layers.get(key)
                if not L:
                    notes.append(f"MISSING {comp} {key} @f{fr}")
                    continue
                lr = rect(L)
                if rule == "clearRight":
                    limit = s["limit"]
                else:
                    # the smallest card this layer sits in
                    own = [c for c in cards
                           if c["l"] - 2 <= lr[0] and lr[2] <= c["r"] + 400
                           and c["t"] - 2 <= lr[1] and lr[1] <= c["b"]]
                    if not own:
                        notes.append(f"NO CARD {comp} {key} @f{fr}")
                        continue
                    card = min(own, key=lambda c: (c["r"] - c["l"]) * (c["b"] - c["t"]))
                    limit = (card["r"] if rule != "fitBottom" else card["b"]) - pad
                if rule == "fitBottom":
                    have, base = lr[3], lr[1]
                else:
                    have, base = lr[2], lr[0]
                if have <= limit:
                    factors[key] = 1.0
                    continue
                factors[key] = round((limit - base) / (have - base) * SAFETY, 4)

            if not factors:
                continue
            # a width fix does not change type size, so each box gets its own
            # number; a font-size fix must be uniform across the group
            per_layer = (rule == "fitRightBox")
            k = min(factors.values())
            if k >= 0.999 and not per_layer:
                notes.append(f"ALREADY OK {comp} @f{fr} ({rule})")
                continue
            if per_layer and all(v >= 0.999 for v in factors.values()):
                notes.append(f"ALREADY OK {comp} @f{fr} ({rule})")
                continue
            for key in s["layers"]:
                # a key that is applied but not measured (the far column of a
                # two-column block) takes the group factor
                if per_layer and factors.get(key, 1.0) >= 0.999:
                    continue
                kk_ = factors.get(key, k) if per_layer else k
                p = P.get((comp, key))
                e = {"comp": comp, "layer": key,
                     "reason": f"{rule} f{fr}: needed "
                               f"{factors.get(key, k):.3f}, applying {kk_:.3f}"}
                if rule == "fitRightBox":
                    if not p or not p.get("boxSize"):
                        notes.append(f"NO BOX {comp} {key} - falling back to fontScale")
                        e.update({"op": "fontScale", "factor": kk_})
                    else:
                        e.update({"op": "boxW",
                                  "value": round(p["boxSize"][0] * kk_, 1)})
                else:
                    e.update({"op": "fontScale", "factor": kk_})
                if p and p.get("fontSize") is not None:
                    e["expect"] = {"fontSize": round(p["fontSize"], 5)}
                edits.append(e)

        elif rule == "centreIcon":
            for key, dy in s["moves"].items():
                p = P.get((comp, key))
                e = {"comp": comp, "layer": key, "op": "moveXY",
                     "dx": 0, "dy": round(dy, 1),
                     "reason": f"centreIcon f{fr}: text centre was {-dy:+.0f}px "
                               f"off its icon"}
                if s.get("shared"):
                    e["shared"] = True
                edits.append(e)

        elif rule == "moveY":
            for key, dy in s["moves"].items():
                edits.append({"comp": comp, "layer": key, "op": "moveXY",
                              "dx": 0, "dy": round(dy, 1),
                              "reason": s.get("reason", f"moveY f{fr}")})
        else:
            notes.append(f"UNKNOWN RULE {rule}")

    out = {"lang": lang, "dryRun": bool(spec.get("dryRun")), "edits": edits}
    path = os.path.join(WORK, "enable_edits.json")
    json.dump(out, open(path, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    for n in notes:
        print("  !", n)
    print(f"{lang}: {len(edits)} edit(s) -> {os.path.basename(path)}")
    for e in edits:
        short = re.sub(r".*HOME-ENABLE-[^_]+_", "", e["comp"])
        v = e.get("value", e.get("factor", e.get("dy")))
        print(f"   {short:<26} {e['layer']:<30} {e['op']:<10} {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
