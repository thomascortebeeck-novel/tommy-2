"""For each unmatched Champion deck line, find the artwork layer it belongs to.

"Genuinely different" was too blunt a verdict.  Looking at the artwork shows
two recoverable shapes behind most of the 27:

  ARROW-JOINED   EN_CH_PRO MTF 80W90_5 idx 7 holds all four bullets in ONE
                 layer, separated by the EmojiOneColor arrow run
                 "➡↘↗   m".  The deck lists them as four rows,
                 so no single row equals the layer and no pair concatenates
                 cleanly either -- the separator has to be recognised first.

  DECK-SPLIT     the artwork says "ready to use coolant (diluted)" in one
                 layer while the deck gives "READY TO USE" and
                 "COOLANT (DILUTED)" as separate rows; likewise "antifreeze /
                 (concentrate)".  Two deck rows join to one layer.

This reports which shape each line fits and what the artwork actually holds, so
the importer change can be written against evidence instead of a guess -- and
so the genuinely-drifted remainder is a short list to send the client.

    python scripts/unmatched_candidates.py [LANG]
"""
import csv
import json
import os
import re
import sys
import unicodedata

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
ROOT_RE = re.compile(r"'root':\s*'((?:[^'\\]|\\.)*)'")
# the arrow run the designer uses as a bullet: two or three arrow glyphs, some
# spaces, then the EmojiOneColor 'm'
ARROW = re.compile(r"[←-⇿➔-➿⬀-⯿]+\s*m?\s*")


def norm(s):
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"[\r\n]+", " ", s)
    s = re.sub(r"\s+", " ", s)
    # the deck writes bullets as "- fewer replacements" where the artwork
    # carries the dash as an arrow glyph run instead
    s = re.sub(r"^[-–—*•]\s*", "", s.strip())
    return s.strip().upper()


def pieces(text):
    """A layer's text split on arrow bullets and hard line breaks."""
    parts = []
    for chunk in re.split(r"[\r\n]+", text or ""):
        for bit in ARROW.split(chunk):
            bit = bit.strip(" \t/")
            if bit:
                parts.append(bit)
    return parts


def index():
    idx = {}
    inv = os.path.join(BASE, "inventory")
    for fn in sorted(os.listdir(inv)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        doc = json.load(open(os.path.join(inv, fn), encoding="utf-8"))
        for lay in doc.get("layers", []):
            if not lay.get("text"):
                continue
            roots = set()
            if lay.get("comp"):
                roots.add(lay["comp"])
            # usages is a LIST of dicts.  Handling only the str form silently
            # drops every precomp layer -- which is most product copy, and left
            # EN_CH_COOLANT_3-COMPOSITION with a 5-layer pool that held none of
            # the drum labels the deck lines were looking for.
            u = lay.get("usages")
            if isinstance(u, list):
                roots.update(x.get("root") for x in u
                             if isinstance(x, dict) and x.get("root"))
            elif isinstance(u, str):
                roots.update(m.group(1) for m in ROOT_RE.finditer(u))
            for r in roots:
                idx.setdefault(r, []).append(lay)
    return idx


def main():
    lang = (sys.argv[1] if len(sys.argv) > 1 else "NL").upper()
    idx = index()
    rows = [r for r in csv.DictReader(
        open(os.path.join(BASE, "workbooks-client", "_unmatched_%s.csv" % lang),
             encoding="utf-8-sig"))
        if str(r.get("comp", "")).startswith("EN_CH")]

    shapes = {"arrow-joined": [], "deck-split": [], "no candidate": []}
    for r in rows:
        comp, en = r["comp"], norm(r["deck english (full)"])
        best = None
        for lay in idx.get(comp, []):
            for p in pieces(lay["text"]):
                if norm(p) == en:
                    best = ("arrow-joined", lay, p)
                    break
            if best:
                break
        if not best:
            # does the line appear as a SUBSTRING of a layer? then the deck
            # split what the artwork keeps together
            for lay in idx.get(comp, []):
                if en and en in norm(lay["text"]):
                    best = ("deck-split", lay, lay["text"])
                    break
        shapes[best[0] if best else "no candidate"].append(
            (comp, r["deck english (full)"], best))

    for shape in ("arrow-joined", "deck-split", "no candidate"):
        items = shapes[shape]
        print("\n%s (%d)" % (shape.upper(), len(items)))
        for comp, en, best in items:
            print("    %-42s %s" % (comp[:42], en[:70]))
            if best:
                lay = best[1]
                t = lay["text"].replace("\r", " / ").replace("\n", " / ")
                print("        layer %s idx %s: %s"
                      % (lay.get("comp"), lay.get("index"), t[:130]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
