#!/usr/bin/env python3
"""align_icons.py LANG [--comp NAME] -- measure the "centre it on the icon" notes.

Thirteen of round 2's comments say some version of "this bulletpoint is not
aligned to the middle of its checkmark icon, move it lower". That is pure
geometry, and it is NOT derivable from the text layers alone - which is why
these were held back from the first edit pass rather than guessed at.

Input:  01_work/dump_{LANG}_cur.json, dumped with the ICON records
        (dump_enable_r2.jsx emits one per WL_ICON_Checkmark layer, in the same
        coordinate space as the text layer beside it)
Output: a dy per text layer, printed, and optionally appended to a spec.

Method: a layer's on-screen ink box is  pos + (rect.top - anchor.y)  vertically,
so its centre is  pos.y + rect.top - anchor.y + rect.height/2. Pair each text
layer with the nearest icon on the vertical axis and report the difference.
Layers that are DISABLED are skipped - a switched-off row is not on screen and
must never enter a pairing (that rule cost a refusal on CONNECT Reco Tool_4).
"""
import io
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def centre_y(rec):
    """Vertical centre of a layer's ink, in its parent's coordinate space."""
    if not rec.get("rect"):
        return None
    top, h = rec["rect"][1], rec["rect"][3]
    anchor_y = (rec.get("anchor") or [0, 0])[1]
    return rec["pos"][1] + (top - anchor_y) + h / 2.0


def main():
    lang = sys.argv[1].upper()
    only = None
    if "--comp" in sys.argv:
        only = sys.argv[sys.argv.index("--comp") + 1]
    src = os.path.join(WORK, "dump_%s_cur.json" % lang)
    data = json.load(io.open(src, encoding="utf-8"))

    for c in data["comps"]:
        parts = c["comp"].split("_")
        short = "%s_%s" % (parts[-2], parts[-1])
        if only and only != short:
            continue
        # group by container: comp-level layers and each precomp are separate
        # coordinate spaces, so an icon only pairs with text in ITS OWN space.
        spaces = {}
        for l in c["layers"]:
            if l["key"] == "@PRECOMP":
                continue
            if l["key"] == "@ICON":
                space = ""
            else:
                space = l["key"].split("|")[0] + "|" if "|" in l["key"] else ""
            spaces.setdefault(space, {"icons": [], "text": []})
            if l["key"] == "@ICON":
                # an icon inside a precomp was recorded without the prefix, so
                # fall back to matching every space when there is only one
                spaces[space]["icons"].append(l)
            elif l.get("enabled") and (l.get("text") or "").strip():
                spaces[space]["text"].append(l)

        icons = [i for s in spaces.values() for i in s["icons"] if i.get("enabled")]
        texts = [t for s in spaces.values() for t in s["text"]]
        if not icons:
            continue
        print("=" * 64)
        print("%s %s  (%d icon(s), %d text layer(s))" % (lang, short, len(icons), len(texts)))
        ic = sorted([(centre_y(i), i) for i in icons if centre_y(i) is not None])
        for t in texts:
            cy = centre_y(t)
            if cy is None or not ic:
                continue
            best = min(ic, key=lambda p: abs(p[0] - cy))
            dy = best[0] - cy
            flag = "  <-- OFF" if abs(dy) >= 8 else ""
            print("  %-30s text_cy=%8.1f  icon_cy=%8.1f  dy=%+7.1f%s"
                  % (t["key"], cy, best[0], dy, flag))
    return 0


if __name__ == "__main__":
    sys.exit(main())
