"""Bind the deck copy the importer had to leave on the floor.

WHAT IS ACTUALLY WRONG.  Some artwork layers hold SEVERAL deck lines at once,
separated either by a hard line break or by the designer's arrow-glyph bullet
run ("➡↘↗   m").  The deck lists those lines separately, so no single
deck row equals the layer and the importer -- correctly refusing to guess --
files each row in workbooks-client/_unmatched_<LANG>.csv and leaves the layer
untranslated.  The result is an English block in a localized video, which is
the defect Wolf has reported twice.

Measured on the 16 Aug decks, NL: of 30 unmatched Champion lines, 9 are pieces
of an arrow-joined layer and 9 are pieces of a layer the deck split.  Some are
whole comps: EN_CH_COOLANT_5-COOLANT has NO workbook row at all, and the four
drum labels on EN_CH_COOLANT_3-COMPOSITION (dilute before use / antifreeze
(concentrate) / pour straight in / ready to use coolant (diluted)) live in the
CH_drumL and CH_drumR precomps and are all English today.

WHAT THIS DOES.  For a layer that has NO workbook row yet, split its English
into pieces on those two separators, look up each piece's translation in the
unmatched report for that deliverable comp, and reassemble in the artwork's own
order with the artwork's own separators.

WHAT IT REFUSES.  All or nothing per layer: if even one piece has no
translation the layer is skipped and named, because a half-translated line is
worse than an English one -- it looks deliberate.  It never touches a layer
that already has a row, so a good binding can never be overwritten by this.

    python scripts/bind_missing_layers.py            # report
    python scripts/bind_missing_layers.py --apply    # append to the workbooks
"""
import csv
import datetime
import json
import os
import re
import shutil
import sys
import unicodedata

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
WB = os.path.join(BASE, "workbooks-client")

# The designer's bullet: a run of arrow glyphs, optional spaces, and the
# EmojiOneColor 'm' that renders as the filled disc.
ARROW = re.compile(r"(\s*[←-⇿➔-➿⬀-⯿]+\s*m?\s+)")
BREAK = re.compile(r"([\r\n]+)")
MARKUP = re.compile(r"\*\*")


def norm(s):
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"[\r\n]+", " ", s)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"^[-–—*•]\s*", "", s.strip())
    return s.strip().upper()


def split_keep(text):
    """[(piece, separator_that_followed), ...] preserving everything."""
    out = []
    for chunk in BREAK.split(text):
        if BREAK.fullmatch(chunk):
            if out:
                out[-1] = (out[-1][0], out[-1][1] + chunk)
            continue
        for bit in ARROW.split(chunk):
            if not bit:
                continue
            if ARROW.fullmatch(bit):
                if out:
                    out[-1] = (out[-1][0], out[-1][1] + bit)
                else:
                    out.append(("", bit))
            else:
                out.append((bit, ""))
    return out


def load_layers():
    """[(key, comp, index, text, {roots})] for every text layer."""
    out = []
    inv = os.path.join(BASE, "inventory")
    for fn in sorted(os.listdir(inv)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        doc = json.load(open(os.path.join(inv, fn), encoding="utf-8"))
        for lay in doc.get("layers", []):
            if not lay.get("text") or not lay.get("key"):
                continue
            roots = {lay.get("comp")} if lay.get("comp") else set()
            for u in (lay.get("usages") or []):
                if isinstance(u, dict) and u.get("root"):
                    roots.add(u["root"])
            out.append((lay["key"], lay.get("comp"), lay.get("index"),
                        lay["text"], roots))
    return out


def tracker_comps():
    rows = csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"),
                               encoding="utf-8-sig"))
    return {r["Frame (EN comp)"].strip() for r in rows
            if r.get("Frame (EN comp)", "").strip()}


def main():
    write = "--apply" in sys.argv
    layers = load_layers()
    want = tracker_comps()
    added_total, skipped = 0, {}

    for lang in LANGS:
        wbp = os.path.join(WB, "%s.csv" % lang)
        unp = os.path.join(WB, "_unmatched_%s.csv" % lang)
        if not (os.path.exists(wbp) and os.path.exists(unp)):
            print("%s: missing workbook or unmatched report" % lang)
            continue
        rows = list(csv.DictReader(open(wbp, encoding="utf-8-sig")))
        col = "translation (%s)" % lang
        have = {r["id"] for r in rows}

        # (root comp, normalised english) -> translation
        #
        # A BLANK CELL IN A FILLED BLOCK MEANS THE COLUMN HAS SLIPPED, and the
        # rows around it carry their neighbour's words.  Measured on
        # EN_CH_COOLANT_3-COMPOSITION: FR and DE line up, while NL and RU leave
        # DILUTE BEFORE USE and COOLANT (DILUTED) blank and put
        # "VERDUNNEN VOOR GEBRUIK" / "РАЗБАВИТЬ ПЕРЕД ПРИМЕНЕНИЕМ" -- dilute
        # before use -- on the READY TO USE row.  Binding that puts "dilute
        # before use" on the ready-to-use drum and the reverse on the other:
        # not a typo, an instruction that is wrong about the product.
        #
        # Per-layer all-or-nothing does not catch it, because each of these
        # layers is a single piece and every piece "resolves".  So the whole
        # comp is held for that language instead.
        pool, blanks = {}, {}
        for r in csv.DictReader(open(unp, encoding="utf-8-sig")):
            comp = (r.get("comp") or "").strip()
            en = MARKUP.sub("", r.get("deck english (full)") or "")
            tr = (r.get("deck translation (full)") or "").strip()
            if not comp:
                continue
            if tr:
                pool[(comp, norm(en))] = tr
            else:
                blanks.setdefault(comp, []).append(en.strip())
        for comp, missing in blanks.items():
            for k in [k for k in pool if k[0] == comp]:
                pool.pop(k, None)
            print("%-3s HOLDING %s -- %d blank cell(s) in a filled block "
                  "(%s); the column has slipped, this is a client question"
                  % (lang, comp, len(missing), ", ".join(missing)[:60]))

        new = []
        for key, lcomp, idx, text, roots in layers:
            if key in have:
                continue
            deliverables = [c for c in roots if c in want]
            if not deliverables:
                continue
            parts = split_keep(text)
            words = [p for p, _s in parts if p.strip()]
            if not words:
                continue
            got, miss = [], []
            for piece, sep in parts:
                if not piece.strip():
                    got.append((piece, sep))
                    continue
                hit = None
                for d in deliverables:
                    hit = pool.get((d, norm(piece)))
                    if hit:
                        break
                if hit is None:
                    miss.append(piece.strip())
                    break
                got.append((hit, sep))
            if miss:
                skipped.setdefault(key, (deliverables[0], miss[0]))
                continue
            english = "".join(p + s for p, s in parts)
            translation = "".join(p + s for p, s in got)
            new.append({"id": key, "comp": lcomp,
                        "english": english.replace("\r", " ⏎ "),
                        col: translation.replace("\r", " ⏎ ")})

        print("%-3s %3d layer(s) bindable" % (lang, len(new)))
        for r in new:
            print("      %s" % r["id"][:96].replace("\r", " / "))
        added_total += len(new)
        if write and new:
            shutil.copy2(wbp, wbp + ".pre" +
                         datetime.datetime.now().strftime("%Y%m%d_%H%M%S"))
            with open(wbp, "w", encoding="utf-8", newline="") as fh:
                w = csv.DictWriter(fh, fieldnames=["id", "comp", "english", col])
                w.writeheader()
                for r in rows + new:
                    w.writerow({k: r.get(k, "") for k in ["id", "comp", "english", col]})

    if skipped:
        print("\nSKIPPED -- a piece had no translation in the deck (%d layer(s)):"
              % len(skipped))
        for key, (comp, piece) in sorted(skipped.items())[:20]:
            print("    %-58s missing: %s" % (key[:58].replace("\r", " / "), piece[:50]))
    print("\n%d row(s) %s" % (added_total, "written" if write else "would be added"))
    if not write:
        print("DRY RUN -- re-run with --apply")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
