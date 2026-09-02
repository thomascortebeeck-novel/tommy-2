#!/usr/bin/env python3
"""Generate scripts/ink_metrics.json — how far each character's ink reaches
above and below the baseline, per installed face, in 1/1000 em.

WHY THIS FILE EXISTS.  The masters set leading to 100% of the type size, which
is correct for English all-caps: cap height is 0.688 em in Geogrotesque, so two
rows clear each other by 0.312 em.  An accented capital reaches 0.885 em --
0.197 em HIGHER -- so the same leading closes that gap to 0.115 em, and if the
row above ends in a descender (the Spanish inverted question mark, a Q, a
comma) it closes past zero and the ink overlaps.  English has no accents, so
no rule derived from the EN master can see this.  ES / FR / IT / DE / NL and
Cyrillic (И-breve, Ё) all do.

ae_apply_workbook.jsx reads this table to give exactly those rows the leading
their own ink needs, and nothing to the rows that do not need it.

Run:  python scripts/make_ink_metrics.py
"""
import glob
import json
import os
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

SCRIPTS = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(SCRIPTS, "ink_metrics.json")
WINFONTS = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")

# The families the projects actually ask for.  Anything else falls back to the
# generic profile below, which is deliberately the most generous of these.
FAMILIES = ("Geogrotesque", "NotoSans", "Titillium", "TitilliumWeb")

# THE GLYPHS NO BRAND FACE HAS (14 Aug).  The masters draw bullet lists with
# U+27A1 and style that run in EmojiOneColor, because NO Geogrotesque, Noto
# Sans or Titillium weight carries the arrow (rule 3, the 206-substitution
# halt).  So the arrow's ink is font-independent: whatever face the run
# nominally asks for, AE draws it from EmojiOneColor.
#
# It was in NONE of the 34 measured faces, and rowInk() SKIPS a character it
# has no metric for -- so a row whose tallest ink is the arrow measured as if
# the arrow were not there, and the R9.6 row-gap check could not see it.  That
# is not academic: U+27A1 reaches 0.812 em, ABOVE Geogrotesque's 0.688 em cap
# height and Noto Sans's 0.726, so on any row of unaccented capitals -- which
# is what a bullet list is -- the arrow IS the tallest ink.  Measured over the
# applied corpus: 180 rows carry it and 94 of them get a higher `above` once
# it is measured (only rows that also hold an accented capital, 0.87-1.00 em,
# were already covered).  Exactly the R9.6 failure mode, one glyph over.
#
# Merged INTO every brand face rather than added as a face of its own: a
# separate "EmojiOneColor" entry would make rowInk() measure a whole row
# through a table that has no Latin at all, which is worse than the gap it
# closes.  Only codepoints the brand face does not already carry are taken,
# so no measured value is ever overwritten.
FALLBACK_FACE = "EmojiOneColor.ttf"


def face_metrics(path):
    f = TTFont(path, fontNumber=0)
    try:
        upem = f["head"].unitsPerEm
        cmap = f.getBestCmap()
        gs = f.getGlyphSet()
        out = {}
        for cp, gname in cmap.items():
            # Only what localized copy can contain: ASCII, Latin-1/Extended,
            # Greek+Cyrillic, general punctuation and the arrow block the
            # masters draw bullets from.  Without this, Noto Sans alone brings
            # 2,276 glyphs per face and the table reaches half a megabyte,
            # which ExtendScript then has to eval on every apply.
            if cp < 32 or cp > 0x24F and not (
                    0x370 <= cp <= 0x4FF or 0x2000 <= cp <= 0x22FF
                    or 0x2190 <= cp <= 0x27BF):
                continue
            try:
                pen = BoundsPen(gs)
                gs[gname].draw(pen)
            except Exception:
                continue
            if pen.bounds is None:
                continue
            _, ymin, _, ymax = pen.bounds
            a = int(round(ymax * 1000.0 / upem))
            b = int(round(-ymin * 1000.0 / upem))
            if a <= 0 and b <= 0:
                continue
            out[str(cp)] = [max(a, 0), max(b, 0)]
        return out
    finally:
        f.close()


def main():
    faces = {}
    for p in sorted(glob.glob(os.path.join(WINFONTS, "*.?tf"))):
        base = os.path.splitext(os.path.basename(p))[0]
        if not any(base.lower().startswith(fam.lower()) for fam in FAMILIES):
            continue
        try:
            m = face_metrics(p)
        except Exception as e:                                  # noqa: BLE001
            print("  skip %s: %s" % (base, e))
            continue
        if m:
            faces[base] = m
            print("  %-28s %d glyphs" % (base, len(m)))

    if not faces:
        print("NO FACES FOUND in %s -- refusing to write an empty table" % WINFONTS)
        return 1

    # the symbol glyphs no brand face has -- see FALLBACK_FACE above
    fbpath = os.path.join(WINFONTS, FALLBACK_FACE)
    if os.path.exists(fbpath):
        try:
            sym = face_metrics(fbpath)
        except Exception as e:                                  # noqa: BLE001
            print("  skip %s: %s" % (FALLBACK_FACE, e))
            sym = {}
        added = 0
        for m in faces.values():
            for cp, ab in sym.items():
                if cp not in m:                 # never overwrite a real metric
                    m[cp] = list(ab)
                    added += 1
        print("  %-28s %d glyphs merged into %d faces (%d entries)"
              % (FALLBACK_FACE, len(sym), len(faces), added))
    else:
        # Silence here would reproduce the exact bug this block fixes.
        print("  WARNING %s is NOT installed -- U+27A1 and the rest of the "
              "arrow block will have NO ink metric and rowInk() will skip "
              "them (R9.6 blind spot)" % FALLBACK_FACE)

    # A face we do not hold must not silently measure as zero: fall back to the
    # widest extents seen anywhere, so an unknown font is treated as the most
    # demanding one rather than as needing no space at all.
    fb = {}
    for m in faces.values():
        for cp, (a, b) in m.items():
            cur = fb.get(cp)
            if cur is None:
                fb[cp] = [a, b]
            else:
                cur[0] = max(cur[0], a)
                cur[1] = max(cur[1], b)
    faces["*"] = fb

    json.dump({"units": "1/1000 em", "generated_by": "make_ink_metrics.py",
               "faces": faces},
              open(OUT, "w", encoding="utf-8"), separators=(",", ":"))
    print("wrote %s  (%d faces, fallback '*' %d glyphs, %.0f KB)"
          % (OUT, len(faces) - 1, len(fb), os.path.getsize(OUT) / 1024.0))
    return 0


if __name__ == "__main__":
    sys.exit(main())
