"""Print the text the .aep actually holds for a deliverable comp.

The unmatched report says a deck line found no home, but not what the artwork
says instead -- and without that the two possible causes are indistinguishable:
the importer failing to match text that IS there, or the deck describing a
frame that does not exist.

Layer text is in the inventory's top-level `layers` array, and a layer's own
`comp` is the precomp it sits in, not the deliverable; the deliverable is in
`usages[].root`, stored as a Python repr string rather than JSON.

    python scripts/show_comp_text.py "EN_CH_PRO MTF 80W90_5"
"""
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
ROOT_RE = re.compile(r"'root':\s*'((?:[^'\\]|\\.)*)'")


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    want = sys.argv[1]
    hits = []
    inv = os.path.join(BASE, "inventory")
    for fn in sorted(os.listdir(inv)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        doc = json.load(open(os.path.join(inv, fn), encoding="utf-8"))
        for lay in doc.get("layers", []):
            roots = set()
            if lay.get("comp"):
                roots.add(lay["comp"])
            u = lay.get("usages")
            if isinstance(u, str):
                roots.update(m.group(1) for m in ROOT_RE.finditer(u))
            elif isinstance(u, list):
                roots.update(x.get("root") for x in u if isinstance(x, dict))
            if want in roots and lay.get("text"):
                hits.append((fn[:-5], lay))

    print("%s -- %d text layer(s)" % (want, len(hits)))
    for proj, lay in hits:
        txt = lay["text"].replace("\r", " / ").replace("\n", " / ")
        print("  [%s] %s idx %s" % (proj, lay.get("comp"), lay.get("index")))
        print("      %s" % txt[:220])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
