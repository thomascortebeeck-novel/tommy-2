#!/usr/bin/env python3
"""check_containment.py {LANG} - does any text cross the box drawn around it?

    python 01_work/scripts/check_containment.py DE

Thomas's hard rule: "Text should never cross the boundaries of the box around
it." Wolf repeat it constantly ("white text needs to be fully inside a cyan blue
box", "text in blue text boxes next to oil canisters needs to fit within blue
boxes").

This is worth checking on its own because it is an ABSOLUTE question - a text
rect either sticks out of its container or it does not - so unlike every other
layout note it needs no delivered baseline to answer. It runs off
{lang}_layer_bounds.json, measured at the frames reviewers drew on.

Container = the smallest shape/box layer that encloses most of the text layer.
Reported only when the text escapes by more than a tolerance, because antialias
and the ink-vs-box distinction make a couple of pixels meaningless.

NB this can only see containers that EXIST as layers. Many of the cards in these
comps are baked artwork with no layer of their own, and nothing here can find
those - a clean report is "no layer-bounded overflow", not "no overflow".
"""
import argparse
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CONTAINER_RE = re.compile(r"box|shape|rect|rounded|pill|card|bg|chip", re.I)
SKIP_RE = re.compile(r"safe zone|align to this|adjustment|hide text|background|"
                     r"\.psd$|_Blue_CMYK|\.mov$|\.mp4$", re.I)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    ap.add_argument("--tol", type=float, default=8.0,
                    help="px a text rect may exceed its container before it counts")
    a = ap.parse_args()
    lang = a.lang.upper()

    p = os.path.join(WORK, f"{lang.lower()}_layer_bounds.json")
    if not os.path.exists(p):
        print(f"no bounds at {p}")
        return 2
    bounds = json.load(open(p, encoding="utf-8"))

    hits = []
    n_text = 0
    for comp, frames in sorted(bounds.items()):
        for fr in sorted(frames, key=lambda x: int(x)):
            layers = frames[fr]
            vis = [L for L in layers if L.get("on") and not SKIP_RE.search(L.get("name") or "")]
            texts = [L for L in vis if (L.get("text") or "").strip()]
            boxes = [L for L in vis if CONTAINER_RE.search(L.get("name") or "")
                     and not (L.get("text") or "").strip()]
            for t in texts:
                n_text += 1
                tl, tt, tr, tb = t["l"], t["t"], t["r"], t["b"]
                best = None
                for b in boxes:
                    bl, bt, br, bb = b["l"], b["t"], b["r"], b["b"]
                    # overlap fraction of the TEXT that this box covers
                    ox = max(0.0, min(tr, br) - max(tl, bl))
                    oy = max(0.0, min(tb, bb) - max(tt, bt))
                    ta = max(1.0, (tr - tl) * (tb - tt))
                    frac = (ox * oy) / ta
                    # A box is this text's CONTAINER only if it holds nearly all
                    # of it. At 0.55 the check reported DE chips "escaping left
                    # by 97px" from a popup they merely sit beside - 58 % overlap
                    # is adjacency, not containment, and a checker that cannot
                    # tell those apart invents defects.
                    if frac < 0.88:
                        continue
                    area = (br - bl) * (bb - bt)
                    if best is None or area < best[1]:
                        best = (b, area)
                if not best:
                    continue
                b = best[0]
                over = {
                    "left": b["l"] - tl, "right": tr - b["r"],
                    "top": b["t"] - tt, "bottom": tb - b["b"],
                }
                bad = {k: round(v, 1) for k, v in over.items() if v > a.tol}
                if bad:
                    hits.append((comp, fr, t, b, bad))

    out = [f"# {lang} CONNECT — text crossing its container", "",
           f"Checked {n_text} visible text layers at the frames carrying a drawing. "
           f"Tolerance {a.tol:.0f} px.", "",
           "> Only containers that exist as LAYERS can be seen here. Many cards in "
           "these comps are baked artwork with no layer, so a clean result means "
           "*no layer-bounded overflow*, not *no overflow*.", ""]
    for comp, fr, t, b, bad in hits:
        out.append(f"### {comp} @f{fr}")
        out.append(f"- **L{t['i']}** \"{(t.get('text') or '')[:70]}\"")
        out.append(f"  - text  x {t['l']:.0f}–{t['r']:.0f}, y {t['t']:.0f}–{t['b']:.0f}")
        out.append(f"  - box   `{b['name'][:34]}` x {b['l']:.0f}–{b['r']:.0f}, "
                   f"y {b['t']:.0f}–{b['b']:.0f}")
        out.append(f"  - **escapes: " +
                   ", ".join(f"{k} by {v:.0f}px" for k, v in bad.items()) + "**")
        out.append("")
    path = os.path.join(WORK, f"{lang}_CONTAINMENT.md")
    open(path, "w", encoding="utf-8").write("\n".join(out) + "\n")
    print(f"{lang}: {n_text} text layers checked, {len(hits)} escaping their box "
          f"-> {os.path.basename(path)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
