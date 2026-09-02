#!/usr/bin/env python3
"""workbook + inventory -> one 'apply file' per project, for ae_apply_workbook.jsx

All the decisions live here, in Python, where they are cheap to change and to
test: parsing the translator's **bold** markup, mapping the U+23CE break mark
back to the layer's real separator characters, and choosing a font for the
target language.  The ExtendScript side then does no thinking -- it applies
exactly what it is told and measures the result.

The apply file is line-based and pure ASCII (everything outside printable
ASCII, plus the field separator, is written as \\uXXXX) so no encoding
question can arise between Python, the file, and ExtendScript.

Usage:
    python scripts/make_apply.py <workbook dir> <LANG> [project ...]
    python scripts/make_apply.py <workbook dir> <LANG> --out <dir>

`--out` writes the apply files somewhere other than `ae-work/apply`.  That is
how a re-import is checked before it is adopted: build the same languages from
the previous workbooks and from the new ones with the SAME code, and diff those
-- otherwise the comparison measures how the code changed since the live apply
files were last written, not what the client's re-issued deck actually did.
"""
import csv
import io
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_client_copy import parse_markup          # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INV = os.path.join(BASE, "inventory")
WORK = os.path.join(BASE, "ae-work")
CONFIG = os.path.join(BASE, "scripts", "ae_inventory_config.txt")
BREAK = "⏎"
BOLD_RE = re.compile(r"semibold|smbd|bold|black|heavy", re.I)

# Neither Geogrotesque nor Titillium Web ships Cyrillic (verified against the
# installed files' cmap tables), so Russian needs a substitute.  The client
# named it on 2026-08-07: Noto Sans, for both brands (rule R3).  It supersedes
# the interim Bahnschrift, and unlike Bahnschrift it carries true italics, so
# nothing has to be faux-slanted.
CYRILLIC_LANGS = {"RU"}
NOTO = {
    "Light": ["NotoSans-Light", "Noto Sans Light"],
    "Regular": ["NotoSans-Regular", "Noto Sans"],
    "SemiBold": ["NotoSans-SemiBold", "Noto Sans SemiBold", "NotoSans-Bold"],
    "Bold": ["NotoSans-Bold", "Noto Sans Bold"],
    "LightItalic": ["NotoSans-LightItalic", "NotoSans-Italic"],
    "Italic": ["NotoSans-Italic", "Noto Sans Italic"],
    "SemiBoldItalic": ["NotoSans-SemiBoldItalic", "NotoSans-BoldItalic"],
    "BoldItalic": ["NotoSans-BoldItalic", "NotoSans-Italic"],
}
NBSP = " "

# Rule R6, SUPERSEDED 16 Aug by Wolf Oil via Thomas.
#
# It used to read: for the first exports NOTHING is shrunk, because a
# translation that does not fit is a copy question they will answer after
# seeing the output.  1.00 meant the fitter measured once and reported
# overflow instead of searching downward.  They have now seen the output --
# 552 of 870 comp-languages render wider than their English master -- and the
# decision is: shrink to fit, but shrink as LITTLE as possible.
#
# That is what the search already does.  ae_apply_workbook.jsx descends from
# 1.00 in STEP = 0.04 and takes the FIRST factor that fits, so it returns the
# largest size that works and costs nothing on a layer that already fits.  The
# only thing 1.00 changed was whether it was allowed to take a step at all.
#
# 0.40 is the depth, not the target: it is how far the search MAY go, and it
# is bounded from below on every layer by abs_floor (MIN_RUN_PX) so no run is
# ever set smaller than the smallest type the English master itself uses.  At
# 0.40 with no such floor, 319 of 1210 layers once landed under 30 rendered
# pixels -- that is the outcome the floor exists to prevent, and why the depth
# alone is not the rule.
MIN_FIT_FACTOR = float(os.environ.get("AE_MIN_FIT", "0.40"))

# Rule R6a.  How far a ONE-LINE title's text box may grow sideways so the type
# can stay large.  The importer measures the rendered right edge against the
# composition and pulls back, so this cap rarely binds -- the frame does.
# 1.0 disables widening entirely.
MAX_WIDEN = float(os.environ.get("AE_MAX_WIDEN", "2.20"))

# Titles get a shallow floor of their own.  Body copy never shrinks (R6), but a
# title that has already used all the width the frame allows has nowhere else
# to go, and holding it at 1.00 only makes it overlap the copy beneath.  With
# widening in play the Dutch "BELANGRIJKSTE VOORDELEN" lands at 0.92 rather
# than the 0.56 it needed inside the original box.
TITLE_MIN_FIT = float(os.environ.get("AE_TITLE_MIN_FIT", "0.80"))

# Rule R4 (no broken words) outranks rule R6 (no shrinking).  When a word is
# wider than its box After Effects breaks the WORD, not the line, and the client
# saw `BELANGRI / JKSTE / VOORDELEN` on a delivered Pro Racing title.  Widening
# comes first and usually settles it; where the frame runs out, this is how far
# the type may then fall to keep the word whole.  It is deep on purpose --
# a broken word is always worse than small type, and the importer stops at the
# LARGEST factor that works, so the depth costs nothing when it is not needed.
NOBREAK_MIN_FIT = float(os.environ.get("AE_NOBREAK_MIN_FIT", "0.62"))

# ...and a floor that is absolute rather than relative, because legibility is.
# One factor scales a whole layer, so the factor is chosen by the run that
# OVERFLOWS (the big one) while the run with no headroom (the small one) pays
# the same tax.  At 0.40 that put 319 of 1210 layers under 30 rendered pixels
# and 144 under 24.  The number to hold is not an arc-minute argument: the
# smallest type the client's own designers use anywhere in these masters is
# 45 px, so the rule states itself -- NO LOCALIZED RUN IS EVER SET SMALLER THAN
# THE SMALLEST SIZE THE ENGLISH MASTER USES.  (These are 2160x3840 and
# 1920x1707 signage comps read at a few metres, not 16:9 broadcast; 45 px is
# also about the 16 arc-minute threshold at that distance, which is why the
# designers landed there.)  Where even this cannot keep a word whole, the layer
# is a copy problem and R4a already says to report it.
MIN_RUN_PX = float(os.environ.get("AE_MIN_RUN_PX", "45"))


def is_bold(font):
    return bool(font and BOLD_RE.search(font))


def web_font(name):
    """Projects reference the original Titillium; we have Titillium Web."""
    if not name or name.startswith("TitilliumWeb"):
        return name
    if not name.startswith("Titillium"):
        return name
    italic = "Italic" if re.search(r"italic|-it$|it$", name, re.I) else ""
    if re.search(r"semib", name, re.I):
        w = "SemiBold"
    elif re.search(r"bold|black", name, re.I):
        w = "Bold"
    elif re.search(r"light|thin", name, re.I):
        w = "Light"
    else:
        w = "Regular"
    if italic and w == "Regular":
        return "TitilliumWeb-Italic"
    return "TitilliumWeb-%s%s" % (w, italic)


CYRILLIC_RE = re.compile(r"[Ѐ-ӿ]")


def candidates(font, lang, text):
    """Font names to try, best first.

    The Cyrillic substitute applies only to runs that actually contain
    Cyrillic -- a Latin product name inside a Russian video keeps the brand
    typeface, as it does on every other market's screen.  That is also what
    rule R2 requires: a product name is never restyled or broken.
    """
    if not font:
        return []
    if lang in CYRILLIC_LANGS and CYRILLIC_RE.search(text or ""):
        if re.search(r"light|thin|ultlt|-lt|lt$|^.*-Lt", font, re.I):
            w = "Light"
        elif re.search(r"semibold|smbd", font, re.I):
            w = "SemiBold"
        elif is_bold(font):
            w = "Bold"
        else:
            w = "Regular"
        if is_italic(font):
            # the regular italic is "Italic", not "RegularItalic"
            w = "Italic" if w == "Regular" else w + "Italic"
        return NOTO[w]
    mapped = web_font(font)
    return [mapped] if mapped == font else [mapped, font]


def is_italic(font):
    return bool(font and re.search(r"italic|It$|It[A-Z]", font or ""))


def parse_marked(s):
    """'a **b** c' -> ('a b c', [(2, 3)])  -- the pilot's own convention.

    One grammar, imported from the importer that writes the markup, so the
    two sides cannot drift.  The naive toggle this replaced read the client's
    FOOTNOTE markers as emphasis: `PSi-OAT**` opened a span that the next
    footnote closed, and both markers were deleted from copy that is supposed
    to show them (9 rows, every language, the COOLANT_5 comparison screen).
    """
    clean, ranges, _problems = parse_markup(s)
    return clean, ranges


def compose(clean, bold_ranges, separators):
    """Break marks -> the layer's own separators, carrying bold along.

    Text and emphasis are rebuilt together on purpose.  " %s " in the workbook
    collapses to a single separator character, so any attempt to translate
    positions afterwards has to account for a shrinking string -- doing both in
    one pass removes the class of off-by-n bug entirely.
    """ % BREAK
    src_flags = [False] * len(clean)
    for s, e in bold_ranges:
        for i in range(max(0, s), min(e, len(clean))):
            src_flags[i] = True

    parts, pos = [], 0
    for m in re.finditer(r"\s*%s\s*" % BREAK, clean):
        parts.append((clean[pos:m.start()], pos))
        pos = m.end()
    parts.append((clean[pos:], pos))

    bodies = []
    for chunk, off in parts:
        lead = len(chunk) - len(chunk.lstrip())
        body = chunk.strip()
        bodies.append((body, src_flags[off + lead:off + lead + len(body)]))

    seps = separators or [13]
    final, flags = "", []
    for k, (body, bflags) in enumerate(bodies):
        if k:
            final += chr(seps[k - 1] if k - 1 < len(seps) else seps[-1])
            # The break takes the style of the line it starts, not the one it
            # ends: in After Effects the separator's own size drives that
            # line's leading.
            flags.append(bflags[0] if bflags else False)
        final += body
        flags.extend(bflags)
    return final, flags


def load_products():
    """Product names that must never break (rule R2).

    Generated from the client's own deck headers by import_client_copy.py, so
    the lexicon follows their naming rather than a list we maintain by hand.
    Longest first: 'E-PULSE MULTI E-ATF FLUID' has to win over 'E-PULSE'.
    """
    path = os.path.join(BASE, "client", "product-names.txt")
    names = []
    if os.path.exists(path):
        for line in io.open(path, encoding="utf-8"):
            n = line.strip()
            if n and not n.startswith("#"):
                names.append(n)
    names.sort(key=len, reverse=True)
    # Horizontal whitespace ONLY -- deliberately NOT the break mark.  The
    # English masters already set several product names on two lines
    # ("E-PULSE / MULTI E-ATF FLUID", "PRO RACING / ESTER 0W-40 MS"), and that
    # is the approved design.  R2 forbids INTRODUCING a split; it cannot mean
    # we collapse the designer's own.  A name spanning a break is therefore
    # left exactly as the master has it, and only the spaces within a line are
    # bound so After Effects cannot pick a new break point.
    gap = r"[ \t]+"
    out = []
    for n in names:
        pat = "".join(gap if p.isspace() else re.escape(p)
                      for p in re.split(r"(\s+)", n) if p)
        out.append(re.compile(pat, re.I))
    plain = set(re.sub(r"\s+", " ", n).strip().upper() for n in names)
    return out, plain


def flatten(text):
    """Layer text with AE's separators reduced to spaces, for comparison."""
    return re.sub(r"[\s\r\n\x03]+", " ", text or "").strip().upper()


def is_product_name(text, plain):
    """Is this layer nothing but a product name?

    The masters give each product name its own layer, and already set it the
    way the brand wants it -- `E-PULSE` above `MULTI E-ATF FLUID`.  Rule R2
    says a product name is never separated or re-broken, and a brand name is
    not translated in the first place, so the safe reading is: leave the layer
    exactly as the designer made it.  Feeding it through the fitter could only
    move the break the client just told us not to move.
    """
    return flatten(text) in plain


# Russian sets the em dash off with spaces, which lets a line break strand it at
# the start of a line.  Binding the space before it keeps it with the text it
# follows (rule R5).
DASH_RE = re.compile(r"[ \t]+([—–])")
DASH_LANGS = {"RU"}

# A measurement and its symbol are one typographic unit.  German, French and
# Russian set a space before "%"; English closes it up ("0.3%"), so -- exactly
# as R9.6 warns about leading -- the EN master cannot demonstrate this
# constraint and no rule inferred from it ever will.  DE `COOLANT_8` shipped
# `BORATE ÜBER 0,3` / `% UND 2-EHA-VERBINDUNGEN`, the break landing in that
# space.  The client's own decks are inconsistent about it (ES writes both
# `+ 58,42 %` and `+58,42<NBSP>%`), so binding here normalises them rather than
# depending on which way a given cell was typed.  Every language: where the
# deck already closed the gap the pattern simply does not match.
UNIT_RE = re.compile(r"(\d)[ \t]+([%°‰])")

# The same fact, one layer earlier: a break mark can orphan the symbol too, and
# NBSP cannot stop a break the deck asked for explicitly.
#
# DE `COOLANT_8` reads `**BORATE ÜBER 0,3**<BREAK> % UND ...`.  The English it
# was translated from is `borates above 0.3%<BREAK> and 2-EHA ...` -- English
# closes the pair up, so there the "%" ENDS the row, and mirroring that break
# position into a language that writes `0,3 %` drops it INSIDE the pair.  Toni
# got it right in French (`0,3 % ET LE` stays whole, the break comes later),
# which is what makes this a slip rather than a house style.
#
# A row that BEGINS with a lone unit symbol is not typography in any of our six
# languages, so this moves the break left of the number instead of deleting it:
# the row count the designer laid out is preserved, and the number keeps its
# symbol.  Deliberately narrow -- it fires only on digits followed by a break
# followed by a bare symbol, and never where the number already starts its row
# (moving that break would open an empty one).
BREAK_UNIT_RE = re.compile(
    r"([^\s" + re.escape(BREAK) + r"])[ \t]+(\d[\d.,]*)[ \t]*"
    + re.escape(BREAK) + r"[ \t]*([%°‰])")

HEALED_BREAKS = []      # (lang, before) for the run report -- never silent


def protect_text(clean, ranges, lang, products):
    """Apply the unbreakable-run rules, keeping emphasis in step.

    Both edits rewrite the string, so emphasis is carried as a per-character
    flag through the rewrite rather than as ranges that would have to be
    re-based afterwards -- the same reason compose() builds text and flags
    together.
    """
    flags = [False] * len(clean)
    for s, e in ranges:
        for i in range(max(0, s), min(e, len(clean))):
            flags[i] = True

    def sub_all(rx, repl):
        out_c, out_f, pos = [], [], 0
        for m in rx.finditer(clean):
            out_c.extend(clean[pos:m.start()])
            out_f.extend(flags[pos:m.start()])
            new = repl(m)
            # A product name is one typographic unit, so it takes one weight.
            f = flags[m.start()] if m.start() < len(flags) else False
            out_c.extend(new)
            out_f.extend([f] * len(new))
            pos = m.end()
        out_c.extend(clean[pos:])
        out_f.extend(flags[pos:])
        return "".join(out_c), out_f

    for rx in products:
        clean, flags = sub_all(rx, lambda m: re.sub(r"[ \t]+", NBSP, m.group(0)))
    for m in BREAK_UNIT_RE.finditer(clean):
        HEALED_BREAKS.append((lang, m.group(0).replace(BREAK, "<BREAK>")))
    clean, flags = sub_all(
        BREAK_UNIT_RE,
        lambda m: m.group(1) + BREAK + m.group(2) + NBSP + m.group(3))
    clean, flags = sub_all(UNIT_RE, lambda m: m.group(1) + NBSP + m.group(2))
    if lang in DASH_LANGS:
        clean, flags = sub_all(DASH_RE, lambda m: NBSP + m.group(1))

    ranges, start = [], None
    for i, f in enumerate(flags + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            ranges.append((start, i))
            start = None
    return clean, ranges


def esc(s):
    o = []
    for ch in s:
        c = ord(ch)
        o.append(ch if (0x20 <= c <= 0x7E and ch not in "|\\")
                 else "\\u%04x" % c)
    return "".join(o)


def dominant(runs, want_bold):
    """The widest-covering run of the requested weight.

    Returns the whole run, not just its font: colour, tracking and leading
    have to travel with it.  Replacing a layer's text resets every character
    to the first run's appearance, so anything not restored explicitly is
    silently lost -- which is how a white product name came back purple.
    """
    best, best_len = None, 0
    for r in runs:
        if r["font"] and is_bold(r["font"]) == want_bold:
            n = r["end"] - r["start"]
            if n > best_len:
                best, best_len = r, n
    return best


def sibling_run(run, want_bold):
    """A same-family run of the other weight, keeping colour and tracking."""
    if not run:
        return None
    out = dict(run)
    out["font"] = sibling(run["font"], want_bold)
    return out


def sibling(font, want_bold):
    """Derive the other weight in the same family."""
    if not font:
        return None
    if font.startswith("Geogrotesque"):
        it = "It" if font.endswith("It") else ""
        return "Geogrotesque-%s%s" % ("SmBd" if want_bold else "Rg", it)
    if font.startswith("Titillium"):
        it = "Italic" if is_italic(font) else ""
        return "TitilliumWeb-%s%s" % ("SemiBold" if want_bold else "Regular", it)
    return font


def project_paths():
    paths = {}
    for line in io.open(CONFIG, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "|" in line:
            slug, p = line.split("|", 1)
            paths[slug.strip()] = p.strip()
    return paths


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    argv = list(sys.argv[1:])
    out_override = None
    if "--out" in argv:
        i = argv.index("--out")
        if i + 1 >= len(argv):
            sys.exit("--out needs a directory")
        out_override = argv[i + 1]
        del argv[i:i + 2]
    wbdir = argv[0]
    if not os.path.isabs(wbdir):
        wbdir = os.path.join(BASE, wbdir)
    lang = argv[1].upper()
    only = set(argv[2:])

    manifest = json.load(open(os.path.join(wbdir, "_manifest.json"),
                              encoding="utf-8"))
    units = {u["id"]: u for u in manifest["units"]}

    trans = {}
    with io.open(os.path.join(wbdir, "%s.csv" % lang), encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            t = (row.get("translation (%s)" % lang) or "").strip()
            if t:
                trans[row["id"]] = t

    paths = project_paths()
    products, product_plain = load_products()
    projects = only or set(manifest["source_projects"])
    outdir = out_override or os.path.join(WORK, "apply")
    if not os.path.isabs(outdir):
        outdir = os.path.join(BASE, outdir)
    os.makedirs(outdir, exist_ok=True)

    for slug in sorted(projects):
        inv_path = os.path.join(INV, slug + ".json")
        if not os.path.exists(inv_path) or slug not in paths:
            print("  ! skipping %s (no inventory or no path)" % slug)
            continue
        inv = json.load(open(inv_path, encoding="utf-8"))
        layers = {l["key"]: l for l in inv["layers"]}

        # v2 (17 Aug): per-layer widen limits measured from the artwork
        # itself (ae_safe_zones.jsx -> make_safe_limits.py).  A layer with an
        # entry may widen until max_right; one marked `backing` sits on drawn
        # artwork (red banner, composition card) that R-V2-5 grows with it.
        # No file, no limits: the jsx falls back to the frame margin alone.
        safe = {}
        sp = os.path.join(WORK, "safe_limits_%s.json" % slug)
        if os.path.exists(sp):
            safe = json.load(open(sp, encoding="utf-8"))

        lines, applied, skipped, kept = [], 0, 0, 0
        emph_lost = 0
        src = paths[slug]
        dst = os.path.join(WORK, "%s_%s.aep" % (slug, lang)).replace("\\", "/")
        lines.append("PROJECT|%s|%s|%s" % (esc(slug), esc(src), esc(dst)))
        lines.append("LANG|%s" % lang)

        for uid, unit in units.items():
            text = trans.get(uid)
            if not text:
                continue
            clean, bold_ranges = parse_marked(text)
            clean, bold_ranges = protect_text(clean, bold_ranges, lang, products)
            for tgt in unit["targets"]:
                if tgt["project"] != slug:
                    continue
                layer = layers.get(tgt["layer"])
                if layer is None:
                    skipped += 1
                    continue
                if is_product_name(layer["text"], product_plain):
                    kept += 1          # rule R2 -- left exactly as designed
                    continue
                final, flags = compose(clean, bold_ranges, tgt["separators"])
                runs = build_runs(final, flags, layer, lang, products)
                if not runs:
                    skipped += 1
                    continue
                # Gate (Thomas, 12 Aug round 4): where the EN design bolds
                # words, the translation must carry bold somewhere too --
                # EN's emphasis silently vanishing is a blocking defect
                # ("FUTURE-PROOF" bold, "TOEKOMSTBESTENDIG" plain).
                en_bold = any(
                    BOLD_RE.search(r.get("font") or "") and
                    len((layer["text"][r["start"]:r["end"]] or "").strip()) >= 2
                    for r in (layer.get("runs") or []))
                if en_bold and not any(
                        BOLD_RE.search(";".join(r["fonts"])) for r in runs):
                    emph_lost += 1
                comp, idx, name = tgt["layer"].split("::", 2)
                lines.append("LAYER|%s|%s|%s" % (esc(comp), idx, esc(name)))
                lines.append("TEXT|%s" % esc(final))
                # The English original, so a keyframed layer can be matched
                # key by key instead of overwritten wholesale.
                lines.append("SRC|%s" % esc(layer["text"]))
                for r in runs:
                    lines.append("RUN|%d|%d|%.2f|%d|%s|%s|%s|%s|%s"
                                 % (r["s"], r["e"], r["size"],
                                    1 if r["faux"] else 0,
                                    esc(";".join(r["fonts"])),
                                    r["fill"] or "-",
                                    "-" if r["tracking"] is None else "%.2f" % r["tracking"],
                                    "-" if r["leading"] is None else "%.2f" % r["leading"],
                                    r["caps"]))
                if layer.get("box") and layer.get("box_w"):
                    lines.append("BOX|%.3f" % layer["box_w"])
                # A layer whose ENGLISH sits on one line is a title: the
                # designer chose that line, and a longer translation should
                # keep it rather than pay for wrapping.  Wrapping costs double
                # height, which the height rule then pays for in type size --
                # that is how "BELANGRIJKSTE VOORDELEN" ended up at 0.56 while
                # "KEY BENEFITS" sat at 1.00.  Such a layer may widen its box
                # instead (rule R6a); a paragraph, whose English already wraps,
                # may not -- its column is the approved design.
                # May this layer's box grow sideways (R6a)?  Yes when the
                # master's own line breaks ARE the layout -- one rendered line
                # per segment the designer wrote (R7).  Such a layer cannot
                # reflow, so a longer translation has nowhere to go but wider:
                # hold the box and After Effects breaks the word itself, which
                # is what put `ASSORTIME / NT` on two lines at 224 pt.  A
                # paragraph, whose segments wrap on their own, still may not --
                # its column is the approved design.
                # 1.5, not 1.4.  The multiplier only has to tell ONE rendered
                # line from TWO, and those sit at about 1.4 and 2.6 times the
                # type size, so anywhere in between is safe.  At 1.4 it sat on
                # the boundary and the Champion key-benefits title fell the
                # wrong side of it by 3 units in 317: its English is one line
                # set in two sizes (224 and 175) and the descenders of the
                # larger run push the block past 224 * 1.4.  Widening was
                # refused, the Dutch title wrapped, and the client saw it.
                sizes = [r["size"] for r in layer["runs"] if r.get("size")]
                # Count only segments WITH TEXT.  Structural empty rows
                # (\r\r padding, e.g. the E-PULSE approval list: 1 text row
                # + 4 empties) inflated this to 5 and misclassified a layer
                # whose EN soft-wraps 2 rows as one_line -- the Dutch then
                # rendered 1 shrunken row where EN shows 2 (12 Aug round 4).
                designer_lines = max(1, sum(
                    1 for s in layer["segments"]
                    if ((s.get("text") if isinstance(s, dict) else s) or "").strip()))
                one_line = (layer.get("box") and sizes and
                            (layer.get("rect_h") or 0)
                            <= max(sizes) * 1.5 * designer_lines)
                # ...and a second, unconditional allowance, because the test
                # above is a height heuristic and heuristics have edges.  The
                # Dutch KEY BENEFITS title missed it by 3 units of 316 -- its
                # English is set in two sizes (224 and 175), so `max(size) *
                # 1.4` under-counts the block -- and with widening and shrinking
                # both denied AE did the only thing left and broke the word:
                # BELANGRI / JKSTE / VOORDELEN, in front of the client.
                # R4 outranks the heuristic.  Any layer may widen and then
                # shrink WHEN AND ONLY WHEN a word would otherwise break; the
                # importer decides that by measurement, since only it can know
                # how wide a word renders.  A layer that fits is untouched, so
                # no approved layout moves.
                # The absolute floor, in the layer's own factor terms: how far
                # this layer can scale before its SMALLEST run crosses
                # MIN_RUN_PX on screen.  chain_scale carries the precomp chain,
                # so a layer sitting at 150% is judged on what the viewer sees.
                chain = (layer.get("chain_scale") or [1.0, 1.0])[1] or 1.0
                smallest = min(sizes) * chain if sizes else 0
                abs_floor = min(1.0, MIN_RUN_PX / smallest) if smallest else 1.0
                # Last field: the master's rendered WIDTH.  Point text never
                # wraps, so a longer translation grows sideways with height
                # unchanged -- invisible to every box/height rule, and where
                # the label is matted by fixed artwork (COOLANT_5's white bar)
                # the excess is simply amputated.  The jsx checks width against
                # this for point-text layers only.
                lines.append("FIT|%.3f|%d|%.2f|%.2f|%.2f|%.2f|%.3f"
                             % (layer.get("rect_h") or 0,
                                1 if len(layer["segments"]) > 1 else 0,
                                # Clamped by abs_floor so the legibility rule
                                # binds on the ORDINARY search too, not only on
                                # the word-break rescue below.  Before 16 Aug
                                # this floor was 1.00 and could not be reached,
                                # so the clamp never mattered; now that the
                                # search can descend, it is the thing standing
                                # between "as small as it needs to be" and "as
                                # small as it can be".
                                max(min(MIN_FIT_FACTOR, TITLE_MIN_FIT)
                                    if one_line else MIN_FIT_FACTOR,
                                    abs_floor),
                                # v2 R-V2-4: EVERY box layer may widen -- rung
                                # 2 of the ladder runs before any shrink.  How
                                # FAR it may widen is not this multiplier's
                                # job any more: the LIMIT line below carries
                                # the measured boundary, and the jsx's frame
                                # guard enforces it.  Point text keeps 1.0
                                # (it has no box to widen).
                                MAX_WIDEN if layer.get("box") else 1.0,
                                max(NOBREAK_MIN_FIT, abs_floor),
                                MAX_WIDEN if layer.get("box") else 1.0,
                                layer.get("rect_w") or 0))
                sl = safe.get(layer["key"])
                if sl:
                    # LIMIT|max right edge, comp px|backed by drawn artwork
                    # (R-V2-5)|blocker name|EN settled right|backing right --
                    # the last two give the jsx the DESIGN's own padding
                    # between text and artwork, preserved when it grows.
                    lines.append("LIMIT|%.1f|%d|%s|%.1f|%.1f"
                                 % (sl.get("max_right") or 0,
                                    1 if sl.get("backing") else 0,
                                    (sl.get("blocker") or "frame")[:40],
                                    sl.get("en_right") or 0,
                                    sl.get("backing_right") or 0))
                lines.append("ENDLAYER")
                applied += 1

        out = os.path.join(outdir, "%s_%s.txt" % (slug, lang))
        with open(out, "w", encoding="ascii", newline="\n") as fh:
            fh.write("\n".join(lines) + "\n")
        print("%-26s %s  layers=%-4d unmatched=%-3d product-names-kept=%-3d -> %s"
              % (slug, lang, applied, skipped, kept, os.path.basename(out)))
        print("emphasis-lost=%d" % emph_lost)
    if HEALED_BREAKS:
        # Loud on purpose: this is us overriding a break the translator typed.
        # It is the right call for an orphaned unit symbol, but it is still a
        # copy correction, and the deck should be fixed at source.
        print("break-healed=%d (unit symbol would have started a row)"
              % len(HEALED_BREAKS))
        for lg, frag in HEALED_BREAKS[:10]:
            print("  %s  %s" % (lg, frag))


def word_edges(s):
    """Every index a run may start or end at without splitting a word.

    \\x03 counts as a break as well as whitespace.  It is Champion's
    headline/body separator, not a letter, and treating it as one would put
    the edge a character off -- enough to hand the separator to the next run,
    whose size then drives that line's leading, and enough to make the English
    round-trip stop being pixel-identical.
    """
    out = {0, len(s)}
    for m in re.finditer(r"[^\s\x03]+", s):
        out.add(m.start())
        out.add(m.end())
    return sorted(out)


def snap(edges, k):
    """The word edge nearest k -- ties go left, so runs never overlap."""
    return min(edges, key=lambda e: (abs(e - k), e))


def product_spans(final, src_text, src_runs, products):
    """Where a master run's product name reappears in the translation.

    The masters emphasise a phrase by setting it much larger: `the e-pulse`
    at 224 pt inside a 125 pt question.  Proportional position cannot find
    that phrase again in another language -- Dutch says the same thing in a
    different order -- but a product name is not translated, so when the
    emphasised stretch contains one and the translation still does, that
    occurrence IS the run.  Anything else falls back to word-snapped position.

    Keyed by id(run) because runs are plain dicts and several may be equal.
    """
    out = {}
    if not products or not src_text:
        return out
    # protect_text has already bound the spaces inside a product name to NBSP,
    # which the [ \t]+ gap in these patterns will not match.  Search a copy
    # with them put back -- the substitution is 1:1, so indices still line up.
    hay = final.replace(NBSP, " ")
    for r in src_runs:
        covered = src_text[r["start"]:r["end"]]
        for rx in products:                 # longest first, so the first wins
            if not rx.search(covered):
                continue
            m = rx.search(hay)
            if m:
                out[id(r)] = (m.start(), m.end())
            break
    return out


def bracket_spans(s):
    """Every balanced (…) [ … ] {…} span, in order of opening."""
    out, stack = [], []
    pairs = {"(": ")", "[": "]", "{": "}"}
    for i, ch in enumerate(s):
        if ch in pairs:
            stack.append((ch, i))
        elif ch in ")]}" and stack:
            o, i0 = stack.pop()
            if pairs[o] == ch:
                out.append((i0, i + 1))
    return sorted(out)


def norm_lit(s):
    """Length-preserving normalisation for literal matching: 0.3% == 0,3%."""
    return s.replace(NBSP, " ").replace(",", ".").lower()


def seg_ranges(s):
    """Char ranges of the text's segments (split at CR / \\x03 / LF)."""
    out, start = [], 0
    for i, ch in enumerate(s):
        if ch in "\r\n\x03":
            out.append((start, i))
            start = i + 1
    out.append((start, len(s)))
    return out


def is_special(r, dom):
    """Styled unlike the layer's dominant run in anything but weight.
    Weight is the markup's job; size, colour and caps must land on the
    CORRESPONDING words or not at all."""
    return (abs((r.get("size") or 0) - (dom.get("size") or 0)) > 0.5
            or (r.get("fill") or None) != (dom.get("fill") or None)
            or (r.get("caps") or "NORMAL") != (dom.get("caps") or "NORMAL"))


def special_anchors(final, src_text, src_runs, dom, products):
    """Where each specially-styled master run lands in the translation.

    Wolf Oil, 12 Aug ("look at how the AEPs are designed"): body text is ONE
    size; only specific stretches differ -- bracketed asides are smaller,
    the odd word is coloured, a headline segment is larger.  Those stretches
    are found by MEANING, never by character position:
      1. a product name that survives translation      (product_spans)
      2. the nth bracket pair maps to the nth bracket pair
      3. a literal that survives translation (0.3% ~ 0,3%, 2-EHA, 5W-30)
      4. a run covering a whole segment maps to the same-numbered segment
         (headline \\x03 body layers -- reflow keeps segment counts equal)
    A special run that anchors nowhere does NOT smear across the body at its
    old position -- the dominant style applies instead.  That positional
    smearing is exactly how NL COOLANT_8 shrank '2-EHA-VERBINDINGEN' while
    EN shrinks only '(2-ETHYLHEXANOIC ACID)'."""
    anchors = {}
    if not src_text:
        return anchors
    prod = product_spans(final, src_text, src_runs, products)
    sb, fb = bracket_spans(src_text), bracket_spans(final)
    ssegs, fsegs = seg_ranges(src_text), seg_ranges(final)
    hay = norm_lit(final)
    for r in src_runs:
        if not is_special(r, dom):
            continue
        if id(r) in prod:
            anchors[id(r)] = [prod[id(r)]]
            continue
        spans = [fb[k] for k, (a, b) in enumerate(sb)
                 if k < len(fb)
                 and min(b, r["end"]) - max(a, r["start"]) >= 0.8 * (b - a)]
        if spans:
            anchors[id(r)] = spans
            continue
        covered = src_text[r["start"]:r["end"]].strip()
        if len(covered) >= 2 and re.search(r"[0-9%]|[A-Z]{2}", covered):
            p = hay.find(norm_lit(covered))
            if p >= 0:
                anchors[id(r)] = [(p, p + len(covered))]
                continue
        if len(ssegs) == len(fsegs):
            spans = [fsegs[k] for k, (a, b) in enumerate(ssegs)
                     if b > a
                     and min(b, r["end"]) - max(a, r["start"]) >= 0.9 * (b - a)]
            if spans:
                anchors[id(r)] = spans
    return anchors


def build_runs(final, flags, layer, lang, products=()):
    """Character runs for the translated text, in the master's own styling."""
    src_runs = layer["runs"]
    if not src_runs:
        return []
    dom = max(src_runs, key=lambda r: (r["end"] - r["start"]))
    bold_src = dominant(src_runs, True)
    reg_src = dominant(src_runs, False)
    if not any(flags):
        # No emphasis to reproduce, so the master's own dominant run applies
        # throughout.  Deriving a "regular" sibling here would quietly relabel
        # an all-semibold headline as regular.
        bold_src = reg_src = dom
    else:
        if bold_src and not reg_src:
            reg_src = sibling_run(bold_src, False)
        if reg_src and not bold_src:
            bold_src = sibling_run(reg_src, True)

    # Font comes from the weight the markup asks for.  Every other appearance
    # -- size, leading, tracking, colour, caps -- comes from the DOMINANT run,
    # except inside an anchored span, where it comes from the anchored master
    # run.  All appearance fields of a slice come from the SAME run: taking
    # size positionally while taking leading from the dominant run once gave a
    # 224 pt phrase a 125 pt line height and two lines collided.
    anchors = special_anchors(final, layer.get("text") or "",
                              src_runs, dom, products)
    spans = []                       # (start, end, master run), later wins
    for r in src_runs:
        for (a, b) in anchors.get(id(r), []):
            spans.append((a, b, r))

    def run_for(lo, hi):
        mid = (lo + hi) / 2.0
        for (a, b, r) in reversed(spans):
            if a <= mid < b:
                return r
        return dom

    cuts = {0, len(final)}
    for k in range(1, len(final)):
        if flags[k] != flags[k - 1]:
            cuts.add(k)                     # the translator's own markup: exact
    for (a, b, _r) in spans:
        cuts.add(a)
        cuts.add(b)
    bounds = sorted(c for c in cuts if 0 <= c <= len(final))

    runs = []
    for b in range(len(bounds) - 1):
        i, j = bounds[b], bounds[b + 1]
        if j <= i:
            continue
        src = (bold_src if flags[i] else reg_src) or src_runs[0]
        pos = run_for(i, j)
        font = src["font"]
        cands = candidates(font, lang, final[i:j])
        # Faux italic only where we substitute a family with no true italic.
        # Geogrotesque, Titillium and Noto Sans all carry italic in the font
        # name, so slanting those again would double it.  Nothing currently in
        # use needs faux; the check stays so a future substitute cannot
        # silently lose its slant.
        faux = bool(is_italic(font) and cands and
                    not is_italic(cands[0]))
        # A smaller anchored run (the bracketed aside) keeps the BODY's line
        # spacing.  On auto-leading, a translation long enough to soft-wrap
        # can strand the small run on its own rendered row; auto leading then
        # sizes that row by the small type and it glues to the row above
        # (Thomas, 12 Aug, COOLANT_8 NL).  In the master the aside sits
        # mid-row, where the body's leading governs -- pinning the dominant
        # row height reproduces that in every wrap situation.
        lead = None if pos.get("auto_leading", True) else pos.get("leading")
        if pos is not dom and (pos.get("size") or 0) < (dom.get("size") or 0):
            if dom.get("auto_leading", True):
                lead = round((dom.get("size") or 40.0) * 1.2, 2)
            else:
                lead = dom.get("leading")
        runs.append({
            "s": i, "e": j, "size": pos.get("size") or 40.0, "faux": faux,
            "fonts": cands, "fill": pos.get("fill") or src.get("fill"),
            "caps": pos.get("caps") or src.get("caps") or "NORMAL",
            "tracking": pos.get("tracking", src.get("tracking")),
            "leading": lead,
        })

    # Snapping to word edges can put a cut where the master changed run but the
    # appearance did not, leaving two adjacent runs styled identically.  Setting
    # the same thing twice is harmless but it inflates the apply file and hides
    # the runs that do matter, so fold them back together.
    merged = []
    for r in runs:
        p = merged[-1] if merged else None
        if p and all(p[k] == r[k] for k in
                     ("size", "faux", "fonts", "fill", "caps", "tracking",
                      "leading")):
            p["e"] = r["e"]
        else:
            merged.append(r)
    return merged


if __name__ == "__main__":
    main()
