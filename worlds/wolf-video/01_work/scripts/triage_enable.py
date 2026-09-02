#!/usr/bin/env python3
"""triage_enable.py [LANG ...] - turn each ENABLE comment into a LAYER + a number.

    python 01_work/scripts/triage_enable.py            # all six
    python 01_work/scripts/triage_enable.py ES

Phase 0 of WL_ENABLE_FEEDBACK_PLAN_0827.md. A comment says "mineria is coming
off the light box"; an edit needs a layer index and how many pixels. This joins:

  * the work list          (status-scoped comps, open comments)
  * the layer rects        ({lang}_enable_layer_bounds.json, measured at the
                            comment's OWN frame - these are animated reveals)
  * the drawing, if any    (normalised shapes -> comp px)

and reports, per comment:

  * OVERFLOW - text layers crossing the card art they sit on. The card is a real
    LAYER here ("Rounded box shape" / "Tab shape"), so containment is measurable
    rather than inferred: no need to guess where the designer drew the edge.
  * DRAWN AT - layers the reviewer's shape covers, best first.

Writes 01_work/{LANG}_ENABLE_TRIAGE.md and 01_work/enable_triage.json.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes, bbox  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 2160.0, 3840.0
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]

# The visible card art. Containment is judged against THESE, not against the
# comp margin - "text should never cross the boundaries of the box around it".
CARD = re.compile(r"^(rounded box shape|tab shape|tab)\b", re.I)
# Never a target: guides, grades, full-frame plates, the nav button.
NOISE = re.compile(r"safe zone|align to this|adjustment layer|hide text|"
                   r"_WL_BG|background|\.psd$|_Blue_CMYK|button_main menu|"
                   r"progress bar|^null |logo_wolf", re.I)
# The bullet icons. Wolf's acceptance rule: a bullet's text is centred on its
# icon. That is measurable - both are layers with a rect - so it does not have
# to be judged by eye on a 4K frame.
ICON = re.compile(r"WL_ICON|_icon\b|icon_", re.I)


def area(r):
    return max(0.0, r[2] - r[0]) * max(0.0, r[3] - r[1])


def overlap(a, b):
    return (max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
            * max(0.0, min(a[3], b[3]) - max(a[1], b[1])))


def visible(L):
    """A layer outside its in/out range still measures a rect. Judging a comment
    against a block that is not on screen at that frame is how a fix ends up
    applied to the wrong one - it cost a mis-centred paragraph on ES
    Lubriscan_2."""
    return L.get("on") and L.get("vis", True)


def rect(L):
    return (L["l"], L["t"], L["r"], L["b"])


def lid(L):
    """The key the surgical applier speaks: 'L7', or 'Precomp_EN|L3' one level
    down. Printing a bare index for a nested layer names the wrong layer."""
    return L.get("key") or ("L%d" % L["i"])


def card_for(L, layers):
    """The smallest enabled card rect that this text layer mostly sits inside.

    'Mostly', not 'entirely': the whole point is that the text is sticking OUT,
    so an all-in test would find no card exactly when it matters."""
    r = rect(L)
    best = None
    for c in layers:
        if not visible(c) or c["i"] == L["i"] or not CARD.match(c.get("name") or ""):
            continue
        cr = rect(c)
        if area(r) and overlap(r, cr) / area(r) >= 0.55:
            if best is None or area(cr) < area(best[1]):
                best = (c, cr)
    return best


def main():
    langs = [a.upper() for a in sys.argv[1:] if not a.startswith("-")] or LANGS
    work = json.load(open(os.path.join(WORK, "enable_worklist.json"), encoding="utf-8"))
    allrows = json.load(open(os.path.join(WORK, "frameio_comments_enable_0827.json"),
                             encoding="utf-8"))
    draw_by_id = {c.get("id"): c for c in allrows}

    every = {}
    for lang in langs:
        bp = os.path.join(WORK, f"{lang.lower()}_enable_layer_bounds.json")
        if not os.path.exists(bp):
            print(f"{lang}: no bounds - run dump_bounds_enable.jsx first")
            continue
        bounds = json.load(open(bp, encoding="utf-8"))
        rows = [r for r in work if r["lang"] == lang]

        md = [f"# {lang} — WL ENABLE feedback triage", "",
              "Layer rects measured in the delivered "
              f"`{lang}_WL_AMF_2026_360 Tree_Enable pillar.aep` at each comment's "
              "own frame. `OVERFLOW` is text crossing the card art it sits on, in "
              "comp px (2160×3840).", ""]
        out_rows = []
        n_over = n_drawn = 0

        for r in rows:
            md.append(f"## {r['short']}  ({r['status']}"
                      + (", FORCED all-languages" if r["forced"] else "") + ")")
            if not r["comments"]:
                md.append("_no open comment — included by the all-languages "
                          "instruction; check against the flagged language._\n")
                continue
            frames = bounds.get(r["file"][:-4]) or {}   # bounds are keyed by the LOCALIZED comp name
            for c in r["comments"]:
                fr = str(c["t"]) if c["t"] is not None else None
                layers = frames.get(fr) or []
                md.append(f"\n**@f{c['t']}** — {c['author']}: {c['text']}")

                # --- containment ------------------------------------------------
                hits = []
                for L in layers:
                    if not visible(L) or not (L.get("text") or "").strip():
                        continue
                    if NOISE.search(L.get("name") or ""):
                        continue
                    cf = card_for(L, layers)
                    if not cf:
                        continue
                    cl, cr = cf
                    lr = rect(L)
                    o = {"right": lr[2] - cr[2], "left": cr[0] - lr[0],
                         "bottom": lr[3] - cr[3], "top": cr[1] - lr[1]}
                    bad = {k: round(v) for k, v in o.items() if v > 2}
                    if bad:
                        hits.append((L, cl, bad))
                if hits:
                    n_over += 1
                    for L, cl, bad in sorted(hits, key=lambda h: -max(h[2].values())):
                        t = " / ".join((L.get("text") or "").split("\r"))[:80]
                        md.append(f"  - **OVERFLOW {lid(L)} `{L['name'][:32]}`** "
                                  + ", ".join(f"{k} +{v}px" for k, v in bad.items())
                                  + f"  (card `{cl['name'][:24]}` "
                                    f"{cl['l']:.0f}–{cl['r']:.0f} × "
                                    f"{cl['t']:.0f}–{cl['b']:.0f})"
                                  + f"\n      \"{t}\"")

                # --- bullet icons: centring, and text running into the icon -----
                icons = [L for L in layers
                         if visible(L) and ICON.search(L.get("name") or "")]
                bullets = []
                for L in layers:
                    if not visible(L) or not (L.get("text") or "").strip():
                        continue
                    if NOISE.search(L.get("name") or ""):
                        continue
                    lr = rect(L)
                    # the icon this text belongs to: to its LEFT, sharing rows
                    cand = [ic for ic in icons
                            if rect(ic)[2] <= lr[2]
                            and min(lr[3], rect(ic)[3]) - max(lr[1], rect(ic)[1]) > 0]
                    if not cand:
                        continue
                    ic = min(cand, key=lambda ic: abs(((rect(ic)[1] + rect(ic)[3]) / 2)
                                                      - ((lr[1] + lr[3]) / 2)))
                    ir = rect(ic)
                    dy = ((lr[1] + lr[3]) / 2) - ((ir[1] + ir[3]) / 2)
                    gap = lr[0] - ir[2]     # negative = text runs into the icon
                    bullets.append((L, ic, dy, gap))
                # A text block colliding with something to its RIGHT is a
                # different defect from being off its own icon, and the metric
                # above cannot see it: shrinking a left-justified block never
                # moves its LEFT edge, so "gap" stays put while the collision
                # is real. ES Technical Services_3 - "NEERLANDES is overlapping
                # with the icon" - is a collision with the NEXT COLUMN's icon.
                # Measure against the drawn CIRCLE, not the icon layer rect:
                # the rect includes the checkmark's overshoot and reads ~80px
                # wider than anything visible.
                circles = [L for L in layers
                           if visible(L) and "Checkmark|L2" in (L.get("key") or "")]
                right_collide = []
                for L in layers:
                    if not visible(L) or not (L.get("text") or "").strip():
                        continue
                    if NOISE.search(L.get("name") or ""):
                        continue
                    lr = rect(L)
                    for ic in (circles or icons):
                        ir = rect(ic)
                        if ir[0] <= lr[0]:
                            continue
                        if min(lr[3], ir[3]) - max(lr[1], ir[1]) <= 0:
                            continue
                        if lr[2] > ir[0]:
                            md.append(f"  - **{lid(L)} `{L['name'][:26]}` RUNS INTO "
                                      f"the icon on its RIGHT by {lr[2] - ir[0]:.0f}px** "
                                      f"(text ends {lr[2]:.0f}, circle starts {ir[0]:.0f})")
                            right_collide.append({"key": lid(L), "icon": lid(ic),
                                                   "px": round(lr[2] - ir[0], 1),
                                                   "iconLeft": round(ir[0], 1)})
                            break

                if bullets:
                    worst = max(abs(b[2]) for b in bullets)
                    collide = [b for b in bullets if b[3] < 0]
                    if worst > 12 or collide:
                        md.append("  - icons:")
                        for L, ic, dy, gap in sorted(bullets,
                                                     key=lambda b: rect(b[0])[1]):
                            t = " / ".join((L.get("text") or "").split("\r"))[:44]
                            flag = ""
                            if gap < 0:
                                flag += f"  **RUNS INTO ICON {-gap:.0f}px**"
                            if abs(dy) > 12:
                                flag += f"  **off-centre {dy:+.0f}px**"
                            md.append(f"      - {lid(L)} `{L['name'][:26]}` "
                                      f"dy {dy:+.0f}, gap {gap:.0f}{flag}"
                                      + (f'  "{t}"' if t.strip() else ""))

                # --- drawing ----------------------------------------------------
                sh = shapes(draw_by_id.get(c["id"], {}))
                if sh:
                    n_drawn += 1
                    bs = [b for b in (bbox(s, W, H) for s in sh) if b]
                    if bs:
                        d = (min(b[0] for b in bs), min(b[1] for b in bs),
                             max(b[2] for b in bs), max(b[3] for b in bs))
                        if d[2] - d[0] < 6:
                            d = (d[0] - 3, d[1], d[2] + 3, d[3])
                        if d[3] - d[1] < 6:
                            d = (d[0], d[1] - 3, d[2], d[3] + 3)
                        da = max(1.0, area(d))
                        scored = []
                        for L in layers:
                            if not visible(L) or NOISE.search(L.get("name") or ""):
                                continue
                            ov = overlap(d, rect(L))
                            if ov <= 0:
                                continue
                            cover = ov / da
                            bloat = min(1.0, area(rect(L)) / (W * H))
                            scored.append((cover * (1 - 0.85 * bloat)
                                           * (1.25 if (L.get("text") or "").strip() else 1.0),
                                           cover, L))
                        scored.sort(key=lambda t: -t[0])
                        md.append(f"  - drawing x {d[0]:.0f}–{d[2]:.0f} "
                                  f"y {d[1]:.0f}–{d[3]:.0f} "
                                  f"({', '.join(sorted({s.get('tool') for s in sh}))})")
                        for _, cover, L in scored[:3]:
                            t = " / ".join((L.get("text") or "").split("\r"))[:70]
                            md.append(f"      - {lid(L)} cover {cover*100:.0f}% "
                                      f"`{L['name'][:30]}`"
                                      + (f' — "{t}"' if t.strip() else ""))
                        if not scored:
                            md.append("      - _no layer intersects — look at the frame_")

                out_rows.append({
                    "lang": lang, "comp": r["comp"], "short": r["short"],
                    "frame": c["t"], "id": c["id"], "text": c["text"],
                    "author": c["author"], "drawn": bool(sh),
                    "overflow": [{"i": L["i"], "key": lid(L), "name": L["name"],
                                  "text": L.get("text"), "px": bad,
                                  "card": cl["name"]} for L, cl, bad in hits],
                    "bullets": [{"key": lid(L), "icon": lid(ic), "dy": round(dy, 1),
                                 "gap": round(gap, 1)} for L, ic, dy, gap in bullets],
                    "rightCollide": right_collide,
                })
            md.append("")

        path = os.path.join(WORK, f"{lang}_ENABLE_TRIAGE.md")
        open(path, "w", encoding="utf-8").write("\n".join(md) + "\n")
        every[lang] = out_rows
        print(f"{lang}: {len(out_rows)} comments, {n_over} with a measured overflow, "
              f"{n_drawn} drawn -> {os.path.basename(path)}")

    json.dump(every, open(os.path.join(WORK, "enable_triage.json"), "w",
                          encoding="utf-8"), indent=1, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
