"""The copy questions only Wolf can answer, consolidated across six languages.

Everything the pipeline can resolve on its own has been resolved: lines the
importer matched, headings seeded into the outline sidecar from the client's
own translations, bullets recovered from arrow-joined layers.  What is left is
the residue where the deck and the artwork genuinely disagree, plus the places
where one language's column has slipped.

Two sections, because they need different people:

  SLIPPED COLUMN     a blank cell inside a filled block, so neighbouring rows
                     carry each other's words.  A copy fix in the deck.
  NO SUCH TEXT       the deck line matches nothing in the artwork.  Either the
                     deck describes a frame that changed, or the artwork needs
                     a text layer that does not exist.

    python scripts/client_copy_questions.py > run-logs/copy_questions.txt
"""
import collections
import csv
import json
import os
import re
import unicodedata

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
ARROW = re.compile(r"[←-⇿➔-➿⬀-⯿]+\s*m?\s*")


# NFKC leaves U+2011 NON-BREAKING HYPHEN alone, so "API CK‑4" from the deck and
# "API CK-4" in the artwork compare as different strings and the line reads as
# deck drift.  Fold the dash family before comparing -- a question sent to the
# client about a character they cannot see is worse than no question.
DASHES = dict.fromkeys(map(ord, "‐‑‒–—−"), "-")
MIDDOTS = dict.fromkeys(map(ord, "·•‧"), " ")


def norm(s):
    s = unicodedata.normalize("NFKC", s or "")
    s = s.translate(DASHES).translate(MIDDOTS)
    s = s.replace(" ", " ").replace("’", "'").replace("‘", "'")
    s = re.sub(r"[\r\n]+", " ", s)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"^[-–—*•]\s*", "", s.strip())
    return s.strip().upper()


def sidecar_headings():
    """EN headings already answered by run-logs/outline_heading_copy.json.

    These are outline art with no text layer, so they will ALWAYS appear in the
    unmatched report -- but the copy question is settled, and re-asking it makes
    the list look bigger than the work.
    """
    p = os.path.join(BASE, "run-logs", "outline_heading_copy.json")
    out = set()
    if not os.path.exists(p):
        return out
    for h in json.load(open(p, encoding="utf-8")).get("headings", []):
        if h.get("en_heading") and h.get("translations"):
            out.add(norm(h["en_heading"]))
    return out


def pieces(text):
    out = []
    for chunk in re.split(r"[\r\n]+", text or ""):
        for bit in ARROW.split(chunk):
            bit = bit.strip(" \t/")
            if bit:
                out.append(bit)
    return out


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
            roots = {lay["comp"]} if lay.get("comp") else set()
            for u in (lay.get("usages") or []):
                if isinstance(u, dict) and u.get("root"):
                    roots.add(u["root"])
            for r in roots:
                idx.setdefault(r, []).append(lay["text"])
    return idx


def tracker():
    return {r["Frame (EN comp)"].strip() for r in
            csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"),
                                encoding="utf-8-sig"))
            if r.get("Frame (EN comp)", "").strip()}


def main():
    idx, want, answered = index(), tracker(), sidecar_headings()
    slipped = collections.defaultdict(list)     # (comp, en) -> [langs]
    nosuch = collections.defaultdict(set)       # (comp, en) -> {langs}

    for lang in LANGS:
        p = os.path.join(BASE, "workbooks-client", "_unmatched_%s.csv" % lang)
        if not os.path.exists(p):
            continue
        rows = [r for r in csv.DictReader(open(p, encoding="utf-8-sig"))
                if (r.get("comp") or "").strip() in want]
        blanks = collections.defaultdict(list)
        for r in rows:
            if not (r.get("deck translation (full)") or "").strip():
                blanks[r["comp"]].append(r["deck english (full)"])
        for comp, ens in blanks.items():
            for en in ens:
                slipped[(comp, en.strip())].append(lang)
        for r in rows:
            comp, en = r["comp"], r["deck english (full)"]
            if not (r.get("deck translation (full)") or "").strip():
                continue
            if norm(en) in answered:
                continue        # already seeded into the outline sidecar
            pool = idx.get(comp, [])
            hit = any(norm(p) == norm(en) for t in pool for p in pieces(t)) or \
                any(norm(en) and norm(en) in norm(t) for t in pool)
            if not hit:
                nosuch[(comp, en.strip())].add(lang)

    print("COPY QUESTIONS FOR WOLF / TONI -- Champion, 16 Aug decks\n")
    print("1. SLIPPED COLUMN (%d) -- a blank cell inside a filled block, so the"
          % len(slipped))
    print("   rows around it carry their neighbour's words. Fix in the deck.\n")
    for (comp, en), langs in sorted(slipped.items()):
        print("   %-44s %-34s %s" % (comp[:44], en[:34], ",".join(sorted(set(langs)))))

    # A layer the artwork keeps as ONE line while the deck gives it as two.
    # The pieces are all translated, so this is not drift -- but the combined
    # string cannot be assembled by concatenating them, because word order is
    # not the same in every language.  German happens to work
    # ("GEBRAUCHSFERTIGES KÜHLMITTEL (VERDÜNNT)"), French does not: joining
    # "PRÊT À L'EMPLOI" and "LIQUIDE DE REFROIDISSEMENT (DILUÉ)" in English
    # order gives adjective-before-noun, which French does not do.  So the
    # client is asked for the one-line version rather than us guessing it.
    print("\n2. ONE LINE IN THE ARTWORK, TWO IN THE DECK -- please give the")
    print("   combined string; word order differs by language so we will not")
    print("   assemble it ourselves.\n")
    print("   %-44s %s" % ("EN_CH_COOLANT_3-COMPOSITION",
                           "'ready to use coolant (diluted)'  (deck has "
                           "'READY TO USE' + 'COOLANT (DILUTED)')"))

    print("\n3. NO SUCH TEXT IN THE ARTWORK (%d) -- the deck line matches nothing"
          % len(nosuch))
    print("   in the .aep, in any language. Deck drift, or a missing layer.\n")
    for (comp, en), langs in sorted(nosuch.items()):
        tag = "all 6" if len(langs) == 6 else ",".join(sorted(langs))
        print("   %-44s %-46s %s" % (comp[:44], en[:46], tag))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
