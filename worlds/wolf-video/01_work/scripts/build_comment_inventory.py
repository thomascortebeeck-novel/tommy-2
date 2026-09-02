#!/usr/bin/env python3
"""build_comment_inventory.py {LANG} [--champion] [--pillar CONNECT] [--out FILE]

Turn a comment sweep into a triage-ready inventory, WITH the drawings.

    python 01_work/scripts/build_comment_inventory.py ES --champion

Writes one markdown section per comp: every comment as an unchecked box, tagged
by lane, and - the point of this script - carrying the geometry of whatever the
reviewer DREW, converted from Frame.io's normalised coordinates into comp pixels.

Why the geometry matters more than the text: reviewers box the element and then
write "Replace this by that" or "here as well". More than half of all comments
on this project carry a shape (DE CONNECT 158/158, IT CH product 18/18, ES CH
product 36/54), so the drawing is frequently the ONLY thing that says which
layer is meant. `x*W`, `y*H` land in the same comp px the layer positions and
the fitter use, so the shape also says where the element should sit.

Lanes, in the order they should be worked:
  header   - mechanically provable with check_totem_headers.py
  wording  - mechanically provable against the project's text dump
  layout   - decidable only on a delivered-vs-current frame, and for a drawn
             comment only WITH the drawing on it (show_annotation.py)
"""
import argparse
import glob
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# comp size per brand: Champion product displays are 1920x1707 (AE exports 1706),
# WL 360-tree videos are 2160x3840.
SIZE = {"champion": (1920, 1707), "wl": (2160, 3840)}

WORDING = ("replace", "change", "remove", "typo", "translat", "spelling",
           "wording", "vertaal", "copy")
HEADER = ("top left", "linksboven", "oben links", "en haut à gauche")


def load(sweep=None):
    """Newest sweep wins per id, older ones fill gaps. Comments DO get deleted
    and Frame.io keeps no history, so the union of sweeps is the only record."""
    paths = [sweep] if sweep else sorted(glob.glob(os.path.join(WORK, "frameio_comments*.json")))
    seen = {}
    for p in paths:
        if not p or ".ckpt." in p:
            continue
        try:
            d = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        if isinstance(d, list):
            for c in d:
                if isinstance(c, dict) and c.get("id"):
                    seen.setdefault(c["id"], {}).update(c)
    return list(seen.values())


sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes, describe  # noqa: E402


def lane(text):
    t = (text or "").lower()
    if any(h in t for h in HEADER):
        return "header"
    if any(w in t for w in WORDING):
        return "wording"
    return "layout"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    ap.add_argument("--champion", action="store_true")
    ap.add_argument("--pillar", default=None, help="e.g. CONNECT / ENABLE")
    ap.add_argument("--sweep", default=None, help="use one sweep file only")
    ap.add_argument("--out", default=None)
    a = ap.parse_args()

    lang = a.lang.upper()
    tree = "CH product" if a.champion else "WOLF service"
    W, H = SIZE["champion" if a.champion else "wl"]

    rows = []
    for c in load(a.sweep):
        p = c.get("path") or []
        if not p or p[0] != lang or len(p) < 2 or p[1] != tree:
            continue
        if a.pillar and not any(a.pillar.lower() == s.lower() for s in p):
            continue
        rows.append(c)
    if not rows:
        print(f"no comments for {lang} / {tree}"
              + (f" / {a.pillar}" if a.pillar else ""))
        return 2

    rows.sort(key=lambda c: (c.get("file") or "", c.get("timestamp") or 0,
                             c.get("created_at") or ""))

    out = a.out or os.path.join(
        WORK, f"{'CH' if a.champion else 'WL'}_{lang}_COMMENTS_INVENTORY.md")
    L = []
    n_drawn = sum(1 for c in rows if shapes(c))
    stale = sum(1 for c in rows if c.get("annotation") and not shapes(c))

    L.append(f"# {lang} — {tree}{(' / ' + a.pillar) if a.pillar else ''}")
    L.append("")
    L.append(f"{len(rows)} comments across "
             f"{len(set(c.get('file') for c in rows))} files; "
             f"**{n_drawn} carry a drawing**.")
    L.append("")
    if stale:
        L.append(f"> **{stale} comments are flagged as annotated but their geometry is "
                 f"missing** — that sweep predates 2026-08-26, when `comments.py` began "
                 f"keeping `annotation_raw`. Re-fetch before triaging these, or they get "
                 f"worked from text alone, which is guessing.")
        L.append("")
    L.append("Drawn coordinates are converted from Frame.io's normalised values into "
             f"comp pixels for a {W}x{H} comp — the same units the layer positions and "
             "the fitter use. Render them onto the frame with:")
    L.append("")
    L.append("```bash")
    L.append(f"python 01_work/scripts/show_annotation.py {lang} \"<comp>\""
             + (" --champion" if a.champion else ""))
    L.append("```")
    L.append("")

    cur = None
    for c in rows:
        f = c.get("file") or "?"
        if f != cur:
            cur = f
            L.append("")
            L.append(f"### {f}")
            if c.get("view_url"):
                L.append(f"<{c['view_url']}>")
        ts = c.get("timestamp")
        txt = " ".join((c.get("text") or "").split())
        sh = shapes(c)
        mark = "`DRAWN`" if sh else "`text`"
        L.append(f"- [ ] {mark} `{lane(txt).upper()}` [f{ts}] {txt}")
        for s in sh:
            L.append(f"      - {describe(s, W, H)}")
        if c.get("attachments"):
            L.append(f"      - {len(c['attachments'])} attachment(s) on this comment")

    open(out, "w", encoding="utf-8").write("\n".join(L) + "\n")
    print(f"{len(rows)} comments, {n_drawn} drawn"
          + (f", {stale} MISSING geometry (re-fetch)" if stale else "")
          + f" -> {os.path.relpath(out, os.path.dirname(WORK))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
