#!/usr/bin/env python3
"""Which deck lines do NOT match the video, and what does each one cost?

`import_client_copy.py` refuses to put the translation of one English sentence
onto a layer that says something else (rule R8, Wolf Oil's own).  When the deck
and the .aep have drifted, the layer keeps its English and the client sees an
untranslated video.  That is correct behaviour and a terrible deliverable, so
the drift has to become a short, specific question rather than a silent gap.

This turns `workbooks-client/_import_<LANG>.txt` into that question: every
unmatched line, the video it belongs to, the deck's English, and the English
that is actually on screen, so Wolf Oil can say which one is right.

    python scripts/report_copy_drift.py            # NL, the reference language
    python scripts/report_copy_drift.py --lang FR
"""
import argparse
import collections
import csv
import io
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, "scripts"))
from import_client_copy import norm                       # noqa: E402

INV = os.path.join(BASE, "inventory")
OUT = os.path.join(BASE, "delivery", "_reports")
FRAME_NAMED = re.compile(r"_\d+(-[A-Za-z0-9&+ ]+)?$")


def layers_by_comp():
    """comp -> [visible text of each layer], across the Champion projects."""
    out = collections.defaultdict(list)
    for fn in os.listdir(INV):
        if not fn.startswith("CH_") or not fn.endswith(".json"):
            continue
        doc = json.load(open(os.path.join(INV, fn), encoding="utf-8"))
        for ly in doc["layers"]:
            segs = ly.get("segments") or []
            text = " ".join(s["text"] if isinstance(s, dict) else str(s)
                            for s in segs).strip()
            if not text:
                continue
            for u in ly["usages"]:
                out[u["root"]].append(text)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", default="NL")
    args = ap.parse_args()

    upath = os.path.join(BASE, "workbooks-client",
                         "_unmatched_%s.csv" % args.lang)
    if not os.path.exists(upath):
        print("no %s -- run import_client_copy.py first" % upath)
        return 1

    by_comp = layers_by_comp()
    rows = []
    with io.open(upath, encoding="utf-8-sig") as fh:
        for r in csv.DictReader(fh):
            comp, deck_en = r["comp"], r["deck english (full)"]
            # Only deliverable frames matter to the client.  A REVIEWCOMP
            # that never renders is our bookkeeping, not their decision.
            if not FRAME_NAMED.search(comp):
                continue
            on_screen = by_comp.get(comp, [])
            # the closest layer, by shared words -- enough to show the drift
            want = set(norm(deck_en).split())
            best, score = "", 0
            for t in on_screen:
                s = len(want & set(norm(t).split()))
                if s > score:
                    best, score = t, s
            rows.append((comp, deck_en, best))

    rows.sort()
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "copy_drift_%s.csv" % args.lang)
    with io.open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["video", "text in your copy deck", "text in the video",
                    "which is correct?"])
        for comp, deck_en, screen in rows:
            w.writerow([comp, deck_en, screen, ""])

    print("%d drifted line(s) on deliverable videos" % len(rows))
    prods = collections.Counter(re.sub(r"_\d+[A-Za-z-]*$", "", c)
                                .replace("EN_CH_", "") for c, _, _ in rows)
    for p, n in prods.most_common():
        print("   %3d  %s" % (n, p))
    print("-> %s" % os.path.relpath(path, BASE))
    return 0


if __name__ == "__main__":
    sys.exit(main())
