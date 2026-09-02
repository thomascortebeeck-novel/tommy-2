#!/usr/bin/env python3
"""Client copy decks (.xlsx) -> workbook CSV + manifest for make_apply.py

Wolf Oil translate in their own decks, not in our workbook format, so this is
the adapter.  Two shapes arrive:

  Wolf service totems   col A = comp name (once per block), col B = EN,
                        col C = translation.  Already one row per text layer.
  Champion products     one sheet per family, product blocks side by side,
                        `Frame #` + EN + translation.  One cell holds the WHOLE
                        frame's copy, so it has to be split back into layers.

Nothing is guessed.  Every row's English is matched against the text actually in
the .aep; a row that does not match is reported and left untranslated (rule R8),
because a mismatch means the deck and the project have drifted and only the
client knows which is right.

Line breaks in the translation cells are the client's own layout decision and
are reproduced exactly (rule R7).  Emphasis is not marked in their decks, so it
is carried over from the master run structure, proportionally within each line.

Usage:
    python scripts/import_client_copy.py [LANG ...]        # default: all six
"""
import collections
import csv
import io
import json
import os
import re
import sys
import unicodedata

# openpyxl is imported inside main(): make_apply imports the markup grammar
# from this module, and a text-only consumer should not need a spreadsheet
# library to parse `**`.

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INV = os.path.join(BASE, "inventory")
CLIENT = os.path.join(BASE, "client")
OUTDIR = os.path.join(BASE, "workbooks-client")
BREAK = "⏎"
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]

PACKAGES = [
    # (folder, filename markers -- the FIRST marker with a file wins, so a
    #  re-issue supersedes the revision it replaces without deleting it)
    ("WL_connect_pillar", ("Service totems",)),
    ("CH_product_display", ("Product display", "Products (AMF)")),
]

BOLD_RE = re.compile(r"semibold|smbd|bold|black|heavy", re.I)
WORD_RE = re.compile(r"[^\s\x03]+")
DASHES = {"‐": "-", "‑": "-", "‒": "-", "–": "-",
          "—": "-", "―": "-", "−": "-"}
QUOTES = {"‘": "'", "’": "'", "“": '"', "”": '"',
          "´": "'", "`": "'"}


def norm(s):
    """Compare-only normalisation: what counts as 'the same sentence'.

    Deck and project disagree constantly on dash flavour, curly quotes,
    non-breaking spaces and trailing whitespace.  None of those are copy
    changes, and treating them as such would bury the real drift in noise.
    """
    if s is None:
        return ""
    s = unicodedata.normalize("NFKC", str(s))
    s = "".join(DASHES.get(c, QUOTES.get(c, c)) for c in s)
    s = s.replace(" ", " ").replace("⏎", " ")
    s = re.sub(r"\s+", " ", s)
    return s.strip().casefold()


PUNCT_RE = re.compile(r"[^\w\s]", re.UNICODE)


def mnorm(s):
    """norm() minus punctuation: are these the same WORDS?

    Only for deciding whether a set of layers spells out a deck line.  The
    deck writes a frame as prose -- "...from corrosion. Our range is engineered
    to do both, longer." -- while the composition holds those same words in two
    layers with no full stop between them and none at the end.  That full stop
    is an artefact of how the deck writes a frame, not a copy change, and
    treating it as one cost us `EN_CH_COOLANT_2` in all six languages.

    Never used to decide what text to WRITE, only what matches what.
    """
    return re.sub(r"\s+", " ", PUNCT_RE.sub(" ", norm(s))).strip()


def tile(target, pool, limit=4):
    """Which layers, in which order, spell out this deck line exactly?

    Pass C used to assume a composition's layer INDEX order was its reading
    order.  It is not.  In `EN_CH_COOLANT_2` the body copy is layer 9 and the
    red banner underneath it is layer 4, so joining by index produced the
    sentence backwards, the line failed to match, and it was reported to the
    client as drifted copy when the deck and the video agreed word for word.

    So take the order from the text instead: consume the deck line from the
    left, and at each step accept a layer only if exactly one can start the
    remainder.  Ambiguity returns nothing rather than a guess (R8).
    """
    avail = [(i, ly, mnorm(" ".join(ly["seg_text"]))) for i, ly in enumerate(pool)]
    avail = [a for a in avail if a[2]]
    remaining, chosen, taken = target, [], set()
    while remaining and len(chosen) < limit:
        fits = [a for a in avail
                if a[0] not in taken
                and (remaining == a[2] or remaining.startswith(a[2] + " "))]
        if len(fits) != 1:
            return None                 # nothing fits, or two things could
        i, ly, txt = fits[0]
        chosen.append(ly)
        taken.add(i)
        remaining = remaining[len(txt):].lstrip()
    return chosen if not remaining else None


# Deck typos the client has ruled on.  Never widen this beyond exact strings
# a human approved: the deck is data, but a confirmed misspelling is noise.
#   REFIRGERANTE: IT LC COOLANT title, Toni/Thomas approved 13 Aug (task #42).
TYPO_FIXES = [("REFIRGERANTE", "REFRIGERANTE"),
              ("Refirgerante", "Refrigerante"),
              ("refirgerante", "refrigerante")]

# Copy the CLIENT changed in the masters after the decks were written
# (Julissa, 14 Aug, OEM SPECIFIC 5W-30 UHPD EXTRA 65622).  The corrected EN
# videos say DTFR where the deck still says DAIMLER TRUCK, and DTFR where it
# says DTFR (MB).  Applied case-insensitively to EVERY cell, English and
# translated alike, for two reasons: the English column is the key the
# importer matches a translation to a master layer, so leaving it stale would
# simply unmatch the unit; and an OEM abbreviation is a proper noun that
# reads identically in all six languages, so there is no translation
# decision here to send back to Toni.
#
# Order matters -- "DTFR (MB)" must be seen before a bare DTFR rule could
# strip its context.
CLIENT_COPY_UPDATES = [
    (re.compile(r"DTFR\s*\(\s*MB\s*\)", re.I), "DTFR"),
    (re.compile(r"DAIMLER\s+TRUCKS?", re.I), "DTFR"),
]


# Bullet items the deck breaks in the WRONG PLACE (Thomas, 14 Aug, on
# EN_CH_E-PULSE MULTI E-ATF FLUID_4_ES).  The master lists three discrete
# items -- DIELECTRIC PROPERTIES / THERMAL PROPERTIES / HARDWARE COMPATIBILITY
# -- and the deck supplies three rows, so the row counts agree and nothing in
# the pipeline objects: reflow_to_master never fires and the text is copied
# through exactly as delivered.  But the DE/ES/NL/RU rows carry their line
# breaks mid-phrase, so a bullet reads "COMPATIBILIDAD" and its own
# continuation sits under the NEXT arrow.  FR and IT are correct, which is
# what shows this is copy and not code.
#
# Each rule below moves a boundary between words that are ALREADY THERE --
# no word is added, removed or translated, which is why this can be applied
# without a copy decision (the stray ". -" ES used to mark the boundary it
# then failed to break on does go).  The deck still needs fixing at source;
# same standing as EN_DRIFT_FIXES.
ITEM_RESPLIT = [
    (re.compile(r"THERMISCHE\s*\n\s*➡\s*EIGENSCHAFTEN\s+HARDWARE"),
     "THERMISCHE EIGENSCHAFTEN\n➡ HARDWARE"),
    (re.compile(r"THERMISCHE EIGENSCHAPPEN COMPATIBILITEIT\s*\n\s*➡\s*"
                r"MET HARDWARE"),
     "THERMISCHE EIGENSCHAPPEN\n➡ COMPATIBILITEIT MET HARDWARE"),
    (re.compile(r"ТЕПЛОФИЗИЧЕСКИЕ "
                r"СВОЙСТВА "
                r"СОВМЕСТИМОСТЬ\s*\n\s*➡\s*"
                r"С ОБОРУДОВАНИЕМ"),
     "ТЕПЛОФИЗИЧЕСКИЕ "
     "СВОЙСТВА\n➡ "
     "СОВМЕСТИМОСТЬ "
     "С ОБОРУДОВАНИЕМ"),
    (re.compile(r"PROPIEDADES DIELÉCTRICAS\.\s*-\s*PROPIEDADES TÉRMICAS"
                r"\s*\n\s*➡\s*COMPATIBILIDAD\s*\n\s*➡\s*CON LOS"),
     "PROPIEDADES DIELÉCTRICAS\n➡ PROPIEDADES TÉRMICAS"
     "\n➡ COMPATIBILIDAD CON LOS"),
]
RESPLIT_HITS = []


def cell_lines(v):
    """A deck cell -> its lines, as the client laid them out."""
    if v is None:
        return []
    s = str(v).replace("\r\n", "\n").replace("\r", "\n")
    for bad, good in TYPO_FIXES:
        s = s.replace(bad, good)
    for rx, good in CLIENT_COPY_UPDATES:
        s = rx.sub(good, s)
    for rx, good in ITEM_RESPLIT:
        s, n = rx.subn(good, s)
        if n:
            RESPLIT_HITS.append(good.split("\n")[0][:40])
    return [ln.strip() for ln in s.split("\n")]


# The decks join a heading to its body with a spaced dash ("PROPER ELECTRICAL
# CHARACTERISTICS — high electrical resistivity ...") and a label to its value
# with a colon ("Approvals: API CK-4 ...").  In several comps one side of that
# separator is not text at all -- the heading is drawn as vector outlines
# (E-PULSE MULTI FLUID_5/_6, LC COOLANT_5) or the value is artwork (the UHPD
# spec list) -- so the line as a whole can never be consumed by layers, and
# requiring that shipped those frames fully in English even though the body's
# layer text equalled the line's tail word for word.  These separators are the
# deck's own structure, so a line is also matchable PART by part.
SEP_SPLIT = re.compile(r"(\s+[—–]\s+|(?<=\S)[:.]\s+)")


def sep_parts(line):
    """A deck line -> [(part text, trailing separator)], at strong separators.

    Each separator stays attached to the part before it so that joining a run
    of parts reproduces the original text exactly.  Bracketed lines are the
    deck's design annotations ("[Hero packshot — ...]"), never copy, and are
    left whole.  A part with no words (a line ending in ':') folds into its
    neighbour.
    """
    if not line or line.lstrip().startswith("["):
        return [(line or "", "")]
    raw = SEP_SPLIT.split(line)
    parts = []
    for k in range(0, len(raw), 2):
        txt = raw[k]
        sep = raw[k + 1] if k + 1 < len(raw) else ""
        if parts and not norm(txt):
            pt, ps = parts[-1]
            parts[-1] = (pt, ps + txt + sep)
        else:
            parts.append((txt, sep))
    return parts


def join_parts(parts, i, j):
    """Parts i..j back to text: separators between them, none trailing."""
    out = ""
    for k in range(i, j + 1):
        out += parts[k][0] + (parts[k][1] if k < j else "")
    return out.strip()


def match_parts(parts, pool):
    """Which contiguous runs of a line's parts equal whole layers?

    Longest runs first, so a layer whose own text spans a separator ("Key
    Benefit — FUTURE-PROOFING ...") still matches as one piece.  A run is
    taken only when exactly one layer text fits it (several layers CARRYING
    IDENTICAL text all take it, same rule as the shared-furniture index).
    Returns ([(layer, part_i, part_j)], leftover part indices).
    """
    m = len(parts)
    taken = [False] * m
    used_ly, res = set(), []
    for i, j in sorted([(i, j) for i in range(m) for j in range(i, m)],
                       key=lambda ij: (-(ij[1] - ij[0]), ij[0])):
        if any(taken[i:j + 1]):
            continue
        joined = join_parts(parts, i, j)
        if not norm(joined):
            continue
        cands = [ly for ly in pool
                 if id(ly) not in used_ly
                 and (norm(ljoin(ly)) == norm(joined)
                      or (mnorm(joined)
                          and mnorm(" ".join(ly["seg_text"])) == mnorm(joined)))]
        if cands and len({tuple(norm(s) for s in c["seg_text"])
                          for c in cands}) == 1:
            for c in cands:
                res.append((c, i, j))
                used_ly.add(id(c))
            for k in range(i, j + 1):
                taken[k] = True
    return res, [k for k in range(m) if not taken[k] and norm(parts[k][0])]


MAX_HEAD_WORDS = 10


def stale_heading_candidate(deck_words, ly):
    """Is this HIDDEN layer the same heading in an older revision?

    The designers ran Create Outlines on some headings: the visible pixels
    are `"<text> Outlines"` solids with glyph masks and the original editable
    text layer sits underneath with its video switched OFF.  Because nothing
    rendered from it, its text was free to go stale -- in
    `EN_CH_E-PULSE LC COOLANT_6` the hidden layer still reads SUPERIOR
    CORROSION PROTECTION while the outlines (and the deck) spell GREAT
    CORROSION PROTECTION, the wording having moved to the MULTI E-ATF FLUID
    product.  Exact matching cannot bind those, and neither can fuzzy_words.

    Three guards, each earning its place:

      * `enabled` is False.  A VISIBLE layer's text is what renders, so a
        difference there is real copy drift and must stay reported (R8).
        Only a layer whose pixels come from outlines can be stale without
        anyone noticing, which is exactly the population we may infer over.
      * the deck must add a word AND the layer must add a word -- the
        signature of a SWAP.  A deck line that is merely a subset is an
        OMISSION ("FRICTION PERFORMANCE" against the master's "SMOOTH
        FRICTION PERFORMANCE"), the one verified genuine drift already on
        the client's list; binding it would silently drop SMOOTH from the
        render and overrule that report.  Same refusal as fuzzy_words.
      * half of each side must be shared, and both must be heading-length,
        so it is recognisably the same heading and never a body paragraph.
    """
    if ly.get("enabled", True):
        return False
    lwords = mnorm(" ".join(ly["seg_text"])).split()
    if not lwords or not deck_words:
        return False
    if len(lwords) > MAX_HEAD_WORDS or len(deck_words) > MAX_HEAD_WORDS:
        return False
    ds, ls = set(deck_words), set(lwords)
    if not (ds - ls) or not (ls - ds):
        return False
    shared = len(ds & ls)
    return shared * 2 >= len(ds) and shared * 2 >= len(ls)


def _lev2(a, b):
    """Levenshtein distance, capped: anything above 2 returns 3."""
    if abs(len(a) - len(b)) > 2:
        return 3
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[-1] + 1, prev[j - 1] + (ca != cb)))
        if min(cur) > 2:
            return 3
        prev = cur
    return prev[-1]


def fuzzy_words(lw, gw):
    """Does deck line (words lw) spell layer (words gw), typo-tolerated?

    R8 says an EN cell must MATCH the master or be reported, and this stays
    almost that strict.  Two narrow relaxations, both from cases Thomas ruled
    on 13 Aug after QC caught the frames shipping in English:

      * one misspelled word -- the deck's "DECARBONOSATION" against the
        master's "decarbonisation" (HYDRO HD_0 bullet 3).  Same word count,
        exactly one differing pair, both long words, edit distance <= 2.
      * the deck omits the layer's LAST word -- its FLUID_0 title reads
        "ADVANCED FLUID FOR WET E-MOTOR" where the master adds
        "TRANSMISSIONS".  Every other word equal, line at least 4 words.

    A leading-word omission is deliberately NOT accepted: "FRICTION
    PERFORMANCE" against the master's "SMOOTH FRICTION PERFORMANCE" is the
    one verified genuine copy drift already on the client's list, and
    matching it would silently overrule that report.
    """
    if len(lw) < 2:
        return False
    if len(gw) == len(lw):
        diff = [(x, y) for x, y in zip(lw, gw) if x != y]
        return (len(diff) == 1 and len(diff[0][0]) >= 6
                and len(diff[0][1]) >= 6 and _lev2(*diff[0]) <= 2)
    return len(gw) == len(lw) + 1 and len(lw) >= 4 and gw[:-1] == lw


# The same composition exists in several project files -- the designer's
# working copies and the delivered originals both contain the Connect pillar,
# and `WL_AMF26_..._API Feed_1` is present in three inventories.  Localizing it
# once per copy would triple the work and produce conflicting output, so each
# comp is claimed by exactly one project: the working copies first, because
# those are the ones whose footage resolves and whose pilots were approved.
PROJECT_PREF = [
    # The 10 Aug Collect Files packages outrank the hand-relinked working
    # copies they duplicate.  They are the client's own dated builds and they
    # arrive with their artwork, so of the 27 deliverable frames the WL package
    # and `WL_Connect_pillar` share, 25 render from the package and are blocked
    # in the working copy.  Ranking the working copy first left those 25 comps
    # owning copy they could not render.
    "WL_360Tree_Connect_pillar",
    "CH_360Tree_Connect_pillar",
    "CH_e_pulse",
    "WL_Connect_pillar",
    "CH_Product_Coolant_Gear",
    "CH_Product_Pro_Racing",
    "CH_Product_Engine_oil_HD",
    "CH_Product_OEM_Specific",
    # the generic auto-save duplicates several products; it ranks last so the
    # named per-product projects win every comp they both contain
    "CH_Product_Motion_graphics",
]


def _rank(slug):
    return PROJECT_PREF.index(slug) if slug in PROJECT_PREF else len(PROJECT_PREF)


def load_inventory():
    """comp name -> layers, from the single preferred project that has it."""
    by_slug = {}
    for fn in sorted(os.listdir(INV)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        d = json.load(open(os.path.join(INV, fn), encoding="utf-8"))
        for ly in d["layers"]:
            # `segments` arrives as dicts carrying their own offsets into the
            # layer text; keep both -- the text for matching, the span for
            # mapping the master's bold runs back on.
            segs = ly.get("segments") or []
            ly["seg_text"] = [s["text"] if isinstance(s, dict) else s
                              for s in segs]
            ly["seg_span"] = [(s["start"], s["end"]) if isinstance(s, dict)
                              else None for s in segs]
            by_slug.setdefault(ly["comp"], {}).setdefault(d["slug"], []).append(ly)

    comps, slug_of = {}, {}
    for comp, per in by_slug.items():
        slug = sorted(per, key=_rank)[0]
        comps[comp] = per[slug]
        slug_of[comp] = slug

    # A frame's text is not only its own layers: list bullets and similar
    # furniture live in precomps ("page 0 list _ 0W-40") that the frame only
    # references.  The deck addresses frames, so every layer that APPEARS in
    # a frame must be matchable under the frame's name -- grouping by direct
    # comp alone left the Pro Racing bullets unreachable and they shipped in
    # English.
    direct = [ly for lys in list(comps.values()) for ly in lys]
    for ly in direct:
        for u in ly.get("usages") or []:
            root = u["root"]
            if root == ly["comp"]:
                continue
            comps.setdefault(root, [])
            slug_of.setdefault(root, slug_of[ly["comp"]])
            if all(x is not ly for x in comps[root]):
                comps[root].append(ly)
    return comps, slug_of


LIT_RE = re.compile(r"[^\s\x03]*(?:\d|%|[A-ZЀ-Я]{2})[^\s\x03]*")


def lit_norm(s):
    """Length-preserving normalisation for literal matching: 0.3% == 0,3%."""
    return s.replace(",", ".").lower()


# A bold lead-in ends where the design ends it: at the em/en dash the decks
# use to join a heading to its body, at the colon of a label, or at the full
# stop of a first sentence.  Same alphabet as SEP_SPLIT, which is what the
# deck itself is written with.
CLAUSE_SEP = re.compile(r"(\s*[—–]\s+|(?<=\S)[:.]\s+)")

# How each layer's emphasis was decided, so the run report can say how much of
# it is structural fact and how much is an estimate.  Keys are read by main().
BOLD_STATS = {}
_RECORD = True          # False while a result is computed only for comparison
_RULES_SEEN = []        # rules the last bold_markup() call used, in order


def _bstat(k):
    _RULES_SEEN.append(k)
    if _RECORD:
        BOLD_STATS[k] = BOLD_STATS.get(k, 0) + 1


# Weakest rule last: this is the order in which a layer's emphasis gets less
# certain, so the review CSV can name the least certain rule that touched it.
RULE_RANK = ["uniform-bold", "uniform-light", "whole-row", "row-light",
             "row-literal-only", "lead-clause", "lead-in-no-separator",
             "proportional", "mixed-no-row-correspondence"]


def _weakest(rules):
    known = [r for r in rules if r in RULE_RANK]
    return max(known, key=RULE_RANK.index) if known else "none"


def _master_mask(text, runs):
    """Per-character bold from the master's runs.  None = no run covers it."""
    mask = [None] * len(text)
    for r in runs:
        if not r.get("font"):
            continue
        b = bool(BOLD_RE.search(r["font"]))
        for i in range(max(0, r["start"]), min(len(text), r["end"])):
            mask[i] = b
    return mask


def _visible_weight(text, mask, lo, hi):
    """(bold, light) counts over the non-space characters of text[lo:hi]."""
    b = l = 0
    for i in range(max(0, lo), min(len(text), hi)):
        if text[i].isspace() or text[i] == "\x03":
            continue
        if mask[i] is True:
            b += 1
        elif mask[i] is False:
            l += 1
    return b, l


MARK = "**"


def _isbreak(c):
    return c == "" or c.isspace() or c == "\x03"


def _occurrences(s):
    out, i = [], 0
    while True:
        j = s.find(MARK, i)
        if j < 0:
            return out
        out.append(j)
        i = j + 2


def parse_markup(s):
    r"""Emphasis markup -> (clean text, [(start, end)], [problem ...]).

    `**` is OVERLOADED in these decks and must not be read greedily.  The
    client writes footnote markers with it -- `Psi-OAT**`, `** OAT +
    PHOSPHORUS AND SILICIUM` on the COOLANT_5 comparison screen -- and from
    14 Aug the translator also writes emphasis with it.  A naive left-to-right
    toggle reads the footnotes as emphasis and silently deletes them.

    So the markdown flanking rule decides: an occurrence may OPEN a span only
    if the character after it is not blank, and may CLOSE one only if the
    character before it is not blank.  What can do neither is literal text and
    is preserved exactly.  A marker that was clearly meant as emphasis but has
    no partner is dropped from the text (it must never render) and reported,
    so the caller can fall back to the EN master.

    >>> parse_markup("a **b** c")
    ('a b c', [(2, 3)], [])
    >>> parse_markup("Psi-OAT**")
    ('Psi-OAT**', [], [])
    >>> parse_markup("** OAT + PHOSPHORUS AND SILICIUM")
    ('** OAT + PHOSPHORUS AND SILICIUM', [], [])
    >>> parse_markup("**PER CIRCUITI DI **RAFFREDDAMENTO")
    ('PER CIRCUITI DI RAFFREDDAMENTO', [], ['stray-marker', 'unclosed-span'])
    >>> parse_markup("**A** and **B**")
    ('A and B', [(0, 1), (6, 7)], [])
    >>> parse_markup("**2-EHA**-verbindingen")
    ('2-EHA-verbindingen', [(0, 5)], [])
    >>> parse_markup("no markers here")
    ('no markers here', [], [])
    """
    if MARK not in s:
        return s, [], []
    occ = _occurrences(s)
    roles = []
    for j in occ:
        before = s[j - 1] if j > 0 else ""
        after = s[j + 2] if j + 2 <= len(s) - 1 else ""
        roles.append((not _isbreak(after), not _isbreak(before)))
    kind = ["literal"] * len(occ)
    problems, open_at = [], None
    for k, (can_open, can_close) in enumerate(roles):
        if open_at is not None:
            if can_close:
                kind[open_at], kind[k] = "open", "close"
                open_at = None
            else:
                kind[k] = "drop"
                problems.append("stray-marker")
        elif can_open:
            open_at = k
    if open_at is not None:
        kind[open_at] = "drop"
        problems.append("unclosed-span")

    clean, spans, start, pos = "", [], None, 0
    for k, j in enumerate(occ):
        clean += s[pos:j]
        if kind[k] == "open":
            start = len(clean)
        elif kind[k] == "close":
            if start is not None and len(clean) > start:
                spans.append((start, len(clean)))
            else:
                problems.append("empty-span")
            start = None
        elif kind[k] == "literal":
            clean += MARK
        pos = j + 2
    clean += s[pos:]
    return clean, spans, problems


def strip_markup(lines):
    """The same lines with emphasis markers removed, footnotes kept."""
    return [parse_markup(t or "")[0] for t in lines]


# Deck English that has drifted away from the design it is supposed to point
# at.  The English column is a LOOKUP KEY -- it never reaches a video, because
# the frame keeps the master's own English until a translation replaces it --
# so correcting it here restores a binding without touching a word of client
# copy.  Only exact whole-line drift belongs in this table: anything looser
# would start matching lines the designer never wrote.
#
# `Meets the latest API SQ standard` appears in the NL deck alone (the other
# five still say `Meets the latest API SQ `, which is what `page 0 list_5W30`
# layer 9 actually draws).  Left alone it silently drops that bullet from the
# Dutch OEM Specific frames and ships it in English.
EN_DRIFT_FIXES = [("Meets the latest API SQ standard", "Meets the latest API SQ ")]


def en_cell_lines(v):
    r"""The deck's English column, with any emphasis markers taken back out.

    Toni bolded the English cells as well as the translations, but the master
    .aep is the authority for English, never the deck -- and these lines are
    matched against master layer text character for character, so a `**` left
    in them would miss every layer it touches.

    A line is only stripped when its markers PAIR cleanly, which is the test
    that separates the two things `**` means here.  Markup this importer wrote
    is clean by construction (_rich_to_markup verifies the round trip before
    keeping it), while the client's footnotes are not always the documented
    `** OAT + PHOSPHORUS` form: the Spanish COOLANT deck writes
    `**TECNOLOGIA OAT CON FOSFORO Y SILICIO` with no space, which flanking
    rules read as an opener with nothing to close, and stripping unconditionally
    would DELETE those two characters out of the English we match on.
    """
    out = []
    for ln in cell_lines(v):
        clean, _, problems = parse_markup(ln)
        ln = ln if problems else clean
        for bad, good in EN_DRIFT_FIXES:
            if ln.strip(" -") == bad:
                ln = ln.replace(bad, good)
        out.append(ln)
    return out


def _apply_spans(clean, spans):
    """Inverse of parse_markup: write the spans back as `**` markers."""
    out, pos = "", 0
    for s, e in spans:
        out += clean[pos:s] + MARK + clean[s:e] + MARK
        pos = e
    return out + clean[pos:]


def _rich_to_markup(v):
    r"""An Excel rich-text cell -> the `**` markup this deck grammar speaks.

    Toni's bold pass came back as Excel CHARACTER FORMATTING, not as the `**`
    markers the 14 Aug re-issue was expected to carry: 1467 bold runs over 743
    cells.  `data_only=True` hands those cells over as plain strings, so every
    one of them would have read as "translator marked nothing" and every layer
    would have fallen through to the EN-derived rule -- the exact failure that
    looks like success, because the videos still render, just with the master's
    emphasis instead of the translator's.

    Converting at the door is what keeps the rest of this file honest: the
    markup arrives in the one form validate_markup / decide_emphasis / the
    review CSV were built to judge, and their provenance accounting still says
    `deck-markup-*` because it genuinely is the translator's mark.

    Spans are cut at newlines and trimmed off whitespace because BOTH are
    load-bearing.  Excel bolds `DILUTE BEFORE USE\nREADY TO USE` as ONE run
    across the break, and cell_lines() splits the cell into lines that are
    parsed independently, so an uncut span would leave `**DILUTE BEFORE USE` on
    one line (unclosed, dropped) and `READY TO USE**` on the next -- where the
    stray pair reads as a literal footnote and lands in the ENGLISH matching
    text.  A marker flanking a space cannot open or close a span at all.

    The conversion is SELF-CHECKING: each line is parsed straight back and must
    reproduce the text, the spans, and no problems.  Where it cannot -- a bold
    run abutting one of the literal `**` footnotes -- the whole cell is handed
    on as plain text and the EN master decides it, which is the same fallback a
    malformed hand-typed marker already gets.  This must never be able to
    alter a character of the translation.
    """
    parts = [(str(b), bool(getattr(getattr(b, "font", None), "b", False)))
             for b in v]
    full = "".join(t for t, _ in parts)
    if not any(b for _, b in parts):
        return full
    if "\r" in full:            # cell_lines() would renumber every offset
        _bstat("rich-bold-cr-skipped")
        return full
    mask = []
    for t, b in parts:
        mask.extend([b] * len(t))

    out, pos = [], 0
    for line in full.split("\n"):
        m, spans, i = mask[pos:pos + len(line)], [], 0
        pos += len(line) + 1
        while i < len(line):
            if not m[i]:
                i += 1
                continue
            j = i
            while j < len(line) and m[j]:
                j += 1
            s, e = i, j
            while s < e and line[s].isspace():
                s += 1
            while e > s and line[e - 1].isspace():
                e -= 1
            if e > s:
                spans.append((s, e))
            i = j
        marked = _apply_spans(line, spans)
        clean, got, problems = parse_markup(marked)
        if clean != line or got != spans or problems:
            _bstat("rich-bold-unconvertible")
            return full
        out.append(marked)
    _bstat("rich-bold-converted")
    return "\n".join(out)


def flatten_rich_text(ws):
    """Rewrite every rich-text cell of a sheet as `**` markup, in place."""
    from openpyxl.cell.rich_text import CellRichText
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, CellRichText):
                c.value = _rich_to_markup(c.value)


def _bold_words(marked_lines):
    """Which WORD indices of the layer end up bold?  The comparison unit.

    Characters are the wrong unit for comparing two languages' emphasis --
    they differ in length for the same meaning -- and runs are too coarse.
    """
    clean, spans, _ = parse_markup("\n".join(t or "" for t in marked_lines))
    out = set()
    for wi, m in enumerate(re.finditer(r"[^\s\x03]+", clean)):
        if any(m.start() < e and s < m.end() for s, e in spans):
            out.add(wi)
    return out


def _master_bold_runs(text, mask):
    """Merged master bold runs that carry at least two visible characters."""
    n, i = 0, 0
    while i < len(mask):
        if mask[i] is True:
            j = i
            while j < len(mask) and mask[j] is True:
                j += 1
            if len(text[i:j].strip()) >= 2:
                n += 1
            i = j
        else:
            i += 1
    return n


def _cuts_word(ch, lit):
    """Does a span edge against this character split a word?

    The literal exemption (`**2-EHA**-verbindingen`) exists for tokens the
    design bolds exactly, and it may only be claimed across a NON-letter
    boundary.  Without that restriction it swallows the check whole: this
    corpus is uppercased to match the masters, so `LIT_RE` matches almost
    every word and `**HOOFDME**NU` would have passed as a literal.
    """
    if not ch or not ch.isalnum():
        return False
    return True if ch.isalpha() else not lit


def validate_markup(ly, tr_lines):
    """Is the translator's own markup safe to prefer over the EN master's?

    From 14 Aug Toni marks emphasis by hand in the translation column of both
    decks.  That markup knows something the EN master cannot: where the
    emphasised words actually land in THIS language's word order.  But it is
    hand-applied, and hand-applied markup is what produced
    `**PER CIRCUITI DI **RAFFREDDAMENTO`.  So it is preferred only when it
    passes; otherwise the EN-derived rule takes the line and the failure is
    logged by name.

    Returns None when the cell carries no markup at all, else a dict with
    `ok`, `reasons`, `clean_lines`, `marked_lines`.
    """
    joined = "\n".join(t or "" for t in tr_lines)
    clean, spans, problems = parse_markup(joined)
    master_text = ly.get("text") or ""
    # A `**` the grammar could not pair is a FOOTNOTE only if the master layer
    # shows one too -- the master is the evidence, as everywhere else here.
    # Otherwise it is emphasis somebody typed in a shape we cannot read
    # (`VOLDOET** AAN DE REGELGEVING**`: two end-of-word markers, no opener),
    # and it must never reach the screen.
    if MARK in clean and MARK not in master_text:
        problems = list(problems) + ["stray-marker"]
        clean, spans = clean.replace(MARK, ""), []
    if not spans and not problems:
        return None                       # nothing to prefer, nothing to fault
    reasons = list(dict.fromkeys(problems))
    clean_lines = clean.split("\n")

    # markers must not cut a word in half.  A span that is exactly a literal
    # token is the one legitimate sub-word case (`**2-EHA**-verbindingen`),
    # and it is the same exemption the literal pass already relies on.
    for s, e in spans:
        body = clean[s:e]
        if not body.strip():
            reasons.append("empty-span")
            continue
        lit = bool(LIT_RE.fullmatch(body.strip()))
        if _cuts_word(clean[s - 1] if s > 0 else "", lit):
            reasons.append("mid-word-open")
        if _cuts_word(clean[e] if e < len(clean) else "", lit):
            reasons.append("mid-word-close")

    text = ly.get("text") or ""
    mask = _master_mask(text, ly.get("runs") or [])
    tot_b, tot_l = _visible_weight(text, mask, 0, len(text))
    vis = [i for i, c in enumerate(clean) if not _isbreak(c)]
    nbold = sum(1 for i in vis if any(s <= i < e for s, e in spans))
    cover = (float(nbold) / len(vis)) if vis else 0.0

    # Compare the translation's emphasis against the MASTER's own proportions,
    # not against absolutes.  A master that is 99% bold (one stray light
    # character in a headline) is not "partial", and judging it so rejected
    # 135 perfectly good lines in the dry run.
    mfrac = (float(tot_b) / (tot_b + tot_l)) if (tot_b + tot_l) else 0.0
    if tot_b == 0 and spans:
        reasons.append("master-has-no-bold")
    elif mfrac >= 0.90 and cover < 0.75:
        reasons.append("master-all-bold-translation-partial")
    elif tot_b and tot_l:
        if cover == 0 and mfrac > 0.15:
            reasons.append("no-bold-where-master-has")
        elif cover >= 0.95 and mfrac < 0.85:
            reasons.append("bold-swallows-whole-string")
        # Only FRAGMENTATION is suspicious.  Merging two adjacent master runs
        # into one span is a legitimate rendering of the same emphasis and is
        # what our own word-snapping does; splitting one into four is not.
        nm = _master_bold_runs(text, mask)
        if nm and len(spans) > nm + 1:
            reasons.append("run-count-fragmented(master=%d,deck=%d)"
                           % (nm, len(spans)))
    reasons = list(dict.fromkeys(reasons))
    marked = _apply_spans(clean, spans).split("\n")
    return {"ok": not reasons, "reasons": reasons,
            "clean_lines": clean_lines, "marked_lines": marked}


def _sep_kind(s):
    if "—" in s or "–" in s:
        return "dash"
    if ":" in s:
        return "colon"
    return "period"


def _lead_clause_cut(seg, s, e, out):
    """Where the master's leading bold clause ends, as an index into `out`.

    None when the master's bold does NOT stop at a separator, or when the
    translation has no separator of the same kind to stop at -- in which case
    the caller falls back to the proportional estimate rather than inventing a
    boundary.  The kind has to match: a heading joined to its body by a dash
    must not be cut at the first full stop of the body.
    """
    hit = None
    for m in CLAUSE_SEP.finditer(seg):
        # the bold span swallows the separator ("...LEGISLATION -- " is bold)
        if m.start() >= s and m.end() <= e and not seg[m.end():e].strip():
            hit = (True, m)
            break
        # the bold span stops where the separator starts
        if m.start() >= e - 1 and not seg[e:m.start()].strip():
            hit = (False, m)
            break
    if hit is None:
        return None
    include, m = hit
    kind = _sep_kind(m.group(0))
    for tm in CLAUSE_SEP.finditer(out):
        if _sep_kind(tm.group(0)) != kind:
            continue
        cut = len(out[:tm.end() if include else tm.start()].rstrip())
        if 0 < cut <= len(out):
            return cut
    # The master ends its bold at a separator the translation does not carry
    # -- usually because the 13 Aug deck writes the heading and its body as
    # two LINES where the master joins them with a dash, and the reflow puts
    # them back on one row without it.  Counted separately from "EN has no
    # separator either", because only this half could be recovered.
    _bstat("lead-clause-separator-missing-in-translation")
    return None


def bold_markup(ly, out_lines, record=True):
    """Re-mark emphasis on the translation from the EN MASTER's own styling.

    `record=False` computes the result without counting it in BOLD_STATS --
    used when the EN-derived answer is wanted only as a comparison against the
    translator's own markup, which won that line.

    Thomas, 13 Aug: "the body text that is 'Bold' comes from the EN version
    example, because the translations are not set in bold in the translations
    file -- the EN version is our core example and our logic rule."  The
    client's re-issued decks carry no `**markup**` at all, so the master
    layer's character styling is the only statement of which words the design
    emphasises, and it is now the authority.

    The mapping has to survive two languages disagreeing about word count and
    word order, so it is applied in order of how much it actually knows, and
    each layer records WHICH rule decided it (`BOLD_STATS`):

      uniform        every letter of the master layer is one weight -> the
                     whole translation takes that weight.  Independent of
                     rows, words and order, so it holds even when the
                     translation could not be reflowed onto the master's row
                     structure -- which is precisely where emphasis used to
                     be dropped on the floor.
      whole-row      the master sets a complete row in bold (a bold lead-in
                     ROW above a light body) -> the same row of the
                     translation is bold.  `reflow_to_master` has already put
                     the translation on the master's rows, so this is exact.
      lead-clause    the master's bold is the leading clause of a row and
                     stops at a strong separator (` -- `, `: `, `. `) ->
                     the translation is cut at ITS first such separator, not
                     at a scaled character offset.  Structure, not arithmetic.
      literal        a number, percentage or acronym that survives
                     translation takes exactly the master's weight, wherever
                     the reflow moved it (0,3%, 2-EHA, API SQ).  Outranks
                     everything, because it is the same token.
      proportional   nothing structural to hold on to -- the design bolds
                     emphasis words inside a running sentence ("Keeps
                     **customers** on your **site.**").  The span is scaled
                     into the translation and snapped to word edges.  This is
                     an estimate and is counted as one.

    Explicit `**markup**` in a deck cell outranks all of it and never reaches
    here (see `emit`): where the client marked emphasis themselves, that is a
    statement about the translation; the master is only evidence about the
    design.
    """
    global _RECORD
    was, _RECORD = _RECORD, _RECORD and record
    del _RULES_SEEN[:]
    try:
        marked, any_bold = _bold_markup(ly, out_lines)
        return marked, any_bold, list(_RULES_SEEN)
    finally:
        _RECORD = was


def _bold_markup(ly, out_lines):
    segments = ly.get("segments") or []
    runs = ly.get("runs") or []
    text = ly.get("text") or ""
    seg_text = [s["text"] if isinstance(s, dict) else s for s in segments]
    spans = [(s["start"], s["end"]) if isinstance(s, dict) else None
             for s in segments]
    out_lines = [o or "" for o in out_lines]
    if not runs:
        return out_lines, False

    # --- uniform master: no row, word or order correspondence needed.
    mask = _master_mask(text, runs)
    tot_b, tot_l = _visible_weight(text, mask, 0, len(text))
    if tot_b == 0:
        _bstat("uniform-light")
        return out_lines, False
    if tot_l == 0:
        _bstat("uniform-bold")
        return ["**%s**" % o if o.strip() else o for o in out_lines], True

    if len(out_lines) != len(seg_text):
        # Mixed weights AND no row correspondence: there is no honest way to
        # say which words. Report it rather than guess.
        _bstat("mixed-no-row-correspondence")
        return out_lines, False
    masks = [[False] * len(o) for o in out_lines]
    meta, pos = [], 0
    for seg, span in zip(seg_text, spans):
        lo, hi = span if span else (pos, pos + len(seg))
        pos = hi + 1                      # +1 for the separator
        meta.append((lo, hi, seg))

    # Pass 1, per line: the master's bold spans, mapped proportionally.  A
    # master boundary scaled into a longer translation can land inside a
    # word: `to return to the [main menu]` painted `HOOFDME[NU TE GAAN]`
    # blue on every WL tap prompt.  Words are the smallest unit the design
    # can address, so scaled cuts snap to the nearest word edge (ties left,
    # same rule as make_apply's snap); downstream treats these markers as
    # the translator's own exact markup and never re-snaps them.  A span
    # that collapses keeps the word under its midpoint instead of vanishing.
    # A bold run whose whole visible content is one literal token (2-EHA,
    # 0.3%) adds NO proportional span at all -- pass 2 places it exactly, and
    # the neighbouring light words ("en") stay light.
    for idx, ((lo, hi, seg), out) in enumerate(zip(meta, out_lines)):
        if not out or not seg:
            continue
        # --- whole row: every visible character of the master row is bold.
        # Judged on the master, not on the filtered spans below, so a row
        # that happens to be one surviving literal still reads as a bold row.
        rb, rl = _visible_weight(text, mask, lo, hi)
        if rb and not rl:
            masks[idx] = [True] * len(out)
            _bstat("whole-row")
            continue
        bspans = []
        for r in runs:
            if not r.get("font") or not BOLD_RE.search(r["font"]):
                continue
            s, e = max(r["start"], lo), min(r["end"], hi)
            if e <= s:
                continue
            covered = seg[s - lo:e - lo].strip()
            if (LIT_RE.fullmatch(covered)
                    and lit_norm(covered) in lit_norm("\x03".join(out_lines))):
                continue                  # literal SURVIVES: pass 2 places it
            # A literal-shaped run whose token does NOT survive translation
            # ("FUTURE-PROOF" -> "TOEKOMSTBESTENDIG") must still carry its
            # bold proportionally, or EN's emphasis silently vanishes
            # (12 Aug round 4, E-PULSE_13).
            bspans.append((s - lo, e - lo))
        if not bspans:
            _bstat("row-literal-only" if rb else "row-light")
            continue
        if bspans[0][0] == 0 and bspans[-1][1] >= len(seg):
            masks[idx] = [True] * len(out)    # whole line is bold
            _bstat("whole-row")
            continue
        # --- lead clause: one bold span, opening the row and closing at a
        # strong separator.  Cut the translation at ITS separator of the same
        # kind; a character offset scaled between two languages is exactly
        # the arithmetic this rule exists to avoid.
        if len(bspans) == 1 and not seg[:bspans[0][0]].strip():
            cut = _lead_clause_cut(seg, bspans[0][0], bspans[0][1], out)
            if cut is not None:
                for k2 in range(cut):
                    masks[idx][k2] = True
                _bstat("lead-clause")
                continue
            _bstat("lead-in-no-separator")
        else:
            _bstat("proportional")
        scale = len(out) / float(len(seg))
        words = [(m.start(), m.end()) for m in WORD_RE.finditer(out)]
        edges = sorted({0, len(out)} | {p for w in words for p in w})
        cur = 0
        for s, e in bspans:
            a = max(cur, min(edges, key=lambda x: (abs(x - s * scale), x)))
            b = min(len(out), min(edges, key=lambda x: (abs(x - e * scale), x)))
            if b <= a:
                mid = (s + e) / 2.0 * scale
                hit = [w for w in words if w[0] <= mid < w[1]]
                if not hit or hit[0][0] < cur:
                    continue
                a, b = hit[0]
            for k2 in range(a, b):
                masks[idx][k2] = True
            cur = b

    # Pass 2, whole layer: literals outrank proportion (Wolf Oil, 12 Aug:
    # "the same words are in Bold" in every language).  A number, percentage
    # or acronym that survives translation takes exactly the weight the
    # master gives it, WHEREVER the reflow moved it -- 0.3% bolds NL's 0,3%
    # even though reflow pushed it to the next row, and "2-EHA" bolds just
    # its own letters inside "2-EHA-verbindingen".
    concat = "\x03".join(out_lines)
    low = lit_norm(concat)
    offs, o = [], 0
    for out in out_lines:
        offs.append(o)
        o += len(out) + 1
    for r in runs:
        if not r.get("font"):
            continue
        rb = bool(BOLD_RE.search(r["font"]))
        for (lo, hi, seg) in meta:
            s2, e2 = max(r["start"], lo), min(r["end"], hi)
            if e2 <= s2 or not seg:
                continue
            for lm in LIT_RE.finditer(seg[s2 - lo:e2 - lo]):
                p = low.find(lit_norm(lm.group(0)))
                if p < 0:
                    continue
                for k in range(p, p + len(lm.group(0))):
                    for li in range(len(offs) - 1, -1, -1):
                        if k >= offs[li]:
                            ko = k - offs[li]
                            if ko < len(masks[li]):
                                masks[li][ko] = rb
                            break

    # A span edge must never fall BETWEEN TWO LETTERS.  Pass 2 places literal
    # tokens character by character, and a token that happens to sit inside a
    # longer word emitted `**VLOEIS**TO**FFEN**` -- three runs where the
    # design has one word.  Bounded by a non-letter it is the wanted
    # `**2-EHA**-verbindingen`, so only letter/letter edges are pushed out to
    # the word edge.
    for out, mask in zip(out_lines, masks):
        n = len(out)
        i = 0
        while i < n:
            if mask[i]:
                j = i
                while j < n and mask[j]:
                    j += 1
                a, b = i, j
                while a > 0 and out[a - 1].isalpha() and out[a].isalpha():
                    a -= 1
                while b < n and out[b - 1].isalpha() and out[b].isalpha():
                    b += 1
                for k3 in range(a, b):
                    mask[k3] = True
                i = b
            else:
                i += 1

    marked, any_bold = [], False
    for out, mask in zip(out_lines, masks):
        if not out:
            marked.append(out)
            continue
        built, k2 = "", 0
        while k2 < len(out):
            if mask[k2]:
                j2 = k2
                while j2 < len(out) and mask[j2]:
                    j2 += 1
                # A span must not open or close on whitespace.  A bold space
                # is invisible, but `**188 MILLIONS DE **VEHICULES` is a
                # marker the flanking grammar cannot pair, and the parser on
                # the other side of the workbook would drop the emphasis
                # entirely rather than render it.  Trim, then emit.
                a, b = k2, j2
                while a < b and out[a].isspace():
                    a += 1
                while b > a and out[b - 1].isspace():
                    b -= 1
                if b > a:
                    built += out[k2:a] + "**" + out[a:b] + "**" + out[b:j2]
                    any_bold = True
                else:
                    built += out[k2:j2]
                k2 = j2
            else:
                built += out[k2]
                k2 += 1
        marked.append(built)
    return marked, any_bold


def align_lines(en_lines, comp_layers):
    """Split a frame's copy back into layers by matching the master's text.

    Greedy longest-first over the master's own layers, so layer order in the
    deck does not have to match layer order in the composition.  Returns
    (assignments, unmatched_line_indices).
    """
    remaining = list(comp_layers)
    # longest first: a layer whose text is a prefix of another must not win
    remaining.sort(key=lambda l: -sum(len(s) for s in l["seg_text"]))
    n = len(en_lines)
    used = [False] * n
    out = []
    for ly in remaining:
        segs = ly["seg_text"]
        k = len(segs)
        if k == 0:
            continue
        target = [norm(s) for s in segs]
        for i in range(0, n - k + 1):
            if any(used[i:i + k]):
                continue
            if [norm(x) for x in en_lines[i:i + k]] == target:
                for j in range(i, i + k):
                    used[j] = True
                out.append((ly, i, i + k))
                break
    # A blank deck line can never match anything and is not a miss.
    return out, [i for i, u in enumerate(used)
                 if not u and norm(en_lines[i])]


def build_text_index(comps, slug_of):
    """(slug, normalised lines) -> the layers carrying exactly that text.

    The deck attributes every line to the screen it is SEEN on, but shared
    furniture -- the Main menu button, the benefit bullets reused across
    screens -- physically lives in another composition.  Matching within the
    stated comp alone therefore misses a third of the copy.  A phrase may map
    to several layers, and they all get the same translation, which is the same
    one-row-per-unique-phrase rule our own workbook used.
    """
    idx = {}
    for comp, lys in comps.items():
        slug = slug_of[comp]
        for ly in lys:
            if not ly["seg_text"]:
                continue
            key = (slug, tuple(norm(s) for s in ly["seg_text"]))
            idx.setdefault(key, []).append(ly)
    return idx


MAX_WINDOW = 6


def ljoin(ly):
    return norm(" ".join(ly["seg_text"]))


def match_block(en_lines, comp_layers, text_index, slug):
    """Pair deck lines with master layers.
    -> ([(layer, i, j, note)], missed line indices, missed (line, part) pairs)

    The deck and the composition disagree about where copy is divided, and
    neither is wrong: the deck is written as sentences, the composition splits
    those sentences across layers and segments for animation.  So matching is
    done on JOINED text and the structure is taken from whichever side has it.

    Three passes, safest first:
      A  layer segments line up with consecutive deck lines -- structure is
         identical, use it as is.  This is the majority.
      B  a layer's whole text equals a window of deck lines -- the deck kept a
         sentence together that the master splits typographically.  The
         translation goes back in as one segment and the designer's box
         reflows it, which is what box text is for.
      C  several layers together equal ONE deck line ("Embedded " +
         "where your customers buy").  The translation has to be divided, and
         nothing in the deck says where, so it is split at the word boundary
         nearest the proportional point and FLAGGED -- these are the only rows
         where we chose something the client did not.
    """
    n = len(en_lines)
    used = [False] * n
    out, pool = [], list(comp_layers)

    def free(i, j):
        return not any(used[i:j])

    def take(ly, i, j, note=""):
        for t in range(i, j):
            used[t] = True
        out.append((ly, i, j, note))
        if ly in pool:
            pool.remove(ly)

    # A -- identical structure, longest layers first so a short layer whose
    # text is a prefix of a longer one cannot steal the match.  Punctuation
    # is compared on a second attempt only: "WHY OEM-SPECIFIC ENGINE OILS?"
    # in the deck and "why  OEM SPECIFIC ENGINE OILS?" on the layer are the
    # same words, and same words is what rule R8 protects.
    for key in (norm, mnorm):
        for ly in sorted(list(pool), key=lambda l: -len(ljoin(l))):
            segs = [key(s) for s in ly["seg_text"]]
            k = len(segs)
            if not k or not any(segs):
                continue
            for i in range(0, n - k + 1):
                if free(i, i + k) and [key(x)
                                       for x in en_lines[i:i + k]] == segs:
                    take(ly, i, i + k)
                    break

    # B -- layer text equals a window of deck lines (smallest window wins).
    # Same two-attempt shape as pass A: exact punctuation first, words only
    # as the fallback.
    for ly in sorted(list(pool), key=lambda l: -len(ljoin(l))):
        tgt, mtgt = ljoin(ly), mnorm(" ".join(ly["seg_text"]))
        if not tgt:
            continue
        best = None
        for k in range(1, min(MAX_WINDOW, n) + 1):
            for i in range(0, n - k + 1):
                if not free(i, i + k):
                    continue
                joined = " ".join(en_lines[i:i + k])
                if norm(joined) == tgt or (mtgt and mnorm(joined) == mtgt):
                    best = (i, i + k)
                    break
            if best:
                break
        if best:
            take(ly, best[0], best[1], "joined")

    # C2 -- the line divides at the deck's own separators (" — ", ": ") and
    # its parts match whole layers.  This runs BEFORE tile for two reasons:
    # a line whose heading is vector artwork has no layer for its head, so
    # tile can never consume it and the body used to ship in English
    # (E-PULSE MULTI FLUID_5/_6, UHPD_9-SPECS); and where both sides ARE
    # layers, cutting the translation at the translator's own separator is
    # exact, where tile's proportional cut stranded words on the wrong layer
    # (LC COOLANT_6 ES "CORROSION", LC COOLANT_8 losing SAFE/VEILIG).
    part_miss = []
    for i in range(n):
        if used[i]:
            continue
        parts = sep_parts(en_lines[i])
        if len(parts) < 2:
            continue
        found2, left = match_parts(parts, pool)
        if not found2:
            continue
        for (ly, pi, pj) in found2:
            out.append((ly, i, i + 1, "part:%d:%d" % (pi, pj)))
            if ly in pool:
                pool.remove(ly)
        # Leftover parts, most evidence first: a contiguous RUN of leftovers
        # may still spell out SEVERAL layers ("Suitable for" + "2.2L BlueHDi
        # Stellantis diesel engines" inside one part) -- that is tile's job.
        # A single part then gets the same narrow typo tolerance pass D gives
        # whole lines ("KEY Benefit" against the "key benefits" label layer).
        # Anything else is reported, not guessed.
        runs, run = [], []
        for k in left:
            if run and k != run[-1] + 1:
                runs.append(run)
                run = []
            run.append(k)
        if run:
            runs.append(run)
        for run in runs:
            ri, rj = run[0], run[-1]
            group = tile(mnorm(join_parts(parts, ri, rj)), pool)
            if group and len(group) > 1:
                for g in group:
                    out.append((g, i, i + 1,
                                "partsplit:%d:%d:%d" % (ri, rj, len(group))))
                    pool.remove(g)
                continue
            for k in run:
                lw = mnorm(parts[k][0]).split()
                cands = [ly for ly in pool
                         if fuzzy_words(
                             lw, mnorm(" ".join(ly["seg_text"])).split())]
                if len(cands) == 1:
                    out.append((cands[0], i, i + 1,
                                "partfuzz:%d:%d" % (k, k)))
                    pool.remove(cands[0])
                else:
                    part_miss.append((i, k))
        used[i] = True

    # C -- one deck line spans several layers.  `tile` works out WHICH layers
    # and in what order from the text itself; ordering them by composition
    # index instead is what silently lost EN_CH_COOLANT_2 and its siblings.
    for i in range(n):
        if used[i]:
            continue
        tgt = mnorm(en_lines[i])
        if not tgt:
            continue
        group = tile(tgt, pool)
        if group and len(group) > 1:
            for g in group:
                out.append((g, i, i + 1, "split:%d" % len(group)))
                pool.remove(g)
            used[i] = True

    # Whatever is still unmatched may live in another composition entirely --
    # shared navigation furniture is authored once and referenced everywhere.
    for i in range(n):
        if used[i]:
            continue
        for k in range(min(MAX_WINDOW, n - i), 0, -1):
            if not free(i, i + k):
                continue
            found = text_index.get(
                (slug, tuple(norm(x) for x in en_lines[i:i + k])))
            if found:
                for ly in found:
                    out.append((ly, i, i + k, "shared"))
                for t in range(i, i + k):
                    used[t] = True
                break

    # D -- typo-tolerant, the last resort and the narrowest (see fuzzy_words
    # for exactly what it accepts and what it refuses).  Only a line no exact
    # pass could place, only against this comp's own remaining layers, and
    # only when exactly one of them fits -- ambiguity stays unmatched.
    for i in range(n):
        if used[i]:
            continue
        lw = mnorm(en_lines[i]).split()
        cands = [ly for ly in pool
                 if fuzzy_words(lw, mnorm(" ".join(ly["seg_text"])).split())]
        if len(cands) == 1:
            take(cands[0], i, i + 1, "fuzzy")

    # E -- INFERRED.  The only pass that binds text the deck and the master
    # do NOT agree on, so it is fenced on all sides: it runs last, it needs
    # the comp to be down to exactly ONE unplaced deck line (or part) and
    # exactly ONE hidden layer that survives stale_heading_candidate, and
    # every binding it makes is logged to run-logs/inferred_bindings.csv for
    # a human to audit.  One unplaced thing on each side is what makes the
    # pairing unambiguous; the guards are what make it plausible.
    slots = [("line", i, en_lines[i]) for i, u in enumerate(used)
             if not u and norm(en_lines[i])]
    slots += [("part", (i, k), sep_parts(en_lines[i])[k][0])
              for (i, k) in part_miss]
    if len(slots) == 1:
        kind, where, dtext = slots[0]
        dw = mnorm(dtext).split()
        cands = [ly for ly in pool if stale_heading_candidate(dw, ly)]
        if len(cands) == 1:
            if kind == "line":
                take(cands[0], where, where + 1, "inferred")
            else:
                li, ki = where
                out.append((cands[0], li, li + 1,
                            "partinferred:%d:%d" % (ki, ki)))
                pool.remove(cands[0])
                part_miss.remove(where)

    # A blank deck line can never match anything and is not a miss.
    return out, [i for i, u in enumerate(used)
                 if not u and norm(en_lines[i])], part_miss


def split_proportional(text, weights, anchors=None):
    """Divide one translated line between N layers, at word boundaries.

    Used for pass C (the master splits a sentence across layers) and for
    reflow_to_master.  Word boundaries because splitting mid-word is always
    wrong; proportional because the English proportions are the only
    evidence we have.  `anchors` (word index -> part index) pins words that
    verifiably belong to a specific part -- a literal like 0,3% that the EN
    design shows on row 1 must land on row 1, wherever proportion points
    (Thomas, 12 Aug: same word distribution as EN).
    """
    words = text.split()
    n = len(weights)
    if n <= 1 or len(words) < n:
        return [text] + [""] * (n - 1)
    total = float(sum(weights)) or 1.0

    # Sentence ends are far better cut points than the proportional one, and
    # they are free: a word index is a sentence end when the word before it
    # closes with . ! ? or :.  On EN_CH_COOLANT_2 the proportional point fell
    # one word late and gave the body layer a trailing "Ons", leaving the
    # banner reading "assortiment doet het allebei".  Snapping to the sentence
    # end two characters earlier puts "Ons assortiment ..." where it belongs.
    ends = [k for k in range(1, len(words))
            if re.search(r"[.!?:][\"')\]]*$", words[k - 1])]

    out, idx, acc = [], 0, 0.0
    for w in weights[:-1]:
        acc += w
        j = len(out)
        target = int(round(len(words) * acc / total))
        lo, hi = idx + 1, len(words) - (n - len(out) - 1)
        if anchors:
            nlo = max([lo] + [wi + 1 for wi, pk in anchors.items()
                              if pk <= j and wi + 1 > lo])
            nhi = min([hi] + [wi for wi, pk in anchors.items()
                              if pk > j and wi < hi])
            if nlo <= nhi:
                lo, hi = nlo, nhi
        near = [e for e in ends if lo <= e <= hi]
        if near:
            # nearest sentence end to where the English proportions point
            target = min(near, key=lambda e: (abs(e - target), e))
        target = max(lo, min(hi, target))
        out.append(" ".join(words[idx:target]))
        idx = target
    out.append(" ".join(words[idx:]))
    return out


def case_class(s):
    """'U' if this text is styled as a caps row, 'L' if lowercase, else None.

    The decks write a frame as a caps HEADING followed by lowercase body
    rows, which is the EN design showing through.  Where that pattern is
    unambiguous it is evidence about where a merged translation divides.
    """
    letters = [c for c in s if c.isalpha()]
    if not letters:
        return None
    up = sum(1 for c in letters if c.isupper()) / float(len(letters))
    return "U" if up > 0.9 else ("L" if up < 0.3 else None)


def split_by_case(prose, en_solid):
    """Divide a merged translation at its own CASE transitions.

    A translator who runs a caps heading and its lowercase body into one
    cell still types them in their own cases, so the transition is the
    boundary the deck's line break used to be -- far better evidence than
    proportion, which cut ES's LC COOLANT_6 one word early and left the
    heading reading 'EXCELENTE PROTECCIÓN CONTRA LA'.  Returns None unless
    the prose's case runs line up 1:1 with the EN rows' own case pattern,
    so an ambiguous cell falls through to the proportional split.
    """
    want = [case_class(e) for e in en_solid]
    if len(want) < 2 or any(c is None for c in want):
        return None
    if all(c == want[0] for c in want):
        return None                      # no transition to find
    words, runs = prose.split(), []
    for w in words:
        c = case_class(w)
        if runs and (c is None or c == runs[-1][0]):
            runs[-1][1].append(w)        # caseless word joins the run
        else:
            runs.append([c, [w]])
    if [r[0] for r in runs] != want:
        return None
    return [" ".join(r[1]) for r in runs]


def cell_items(lines):
    """One deck cell -> its ITEMS, as line-index groups.

    An item is one thing the client wrote: a heading, a bullet, a sentence.
    Where a line break falls INSIDE an item is their column width -- layout,
    not meaning -- but the boundary BETWEEN items is meaning, and rule R7 makes
    it the authority for where a translation may be cut.

    The decks mark that boundary two ways, and the same row often uses one in
    the English column and the other in the translated column:

        blank line   the translated columns, and the E-PULSE English
        '-' bullet   the Champion product English column

    Both are read here.  Blank lines win when a cell has any, because a cell
    that separates with blank lines may still contain a hyphen at line start.
    A cell with neither convention is already one item per line.
    """
    solid = [i for i, l in enumerate(lines) if norm(l)]
    if not solid:
        return []
    if any(not norm(lines[i]) for i in range(solid[0], solid[-1] + 1)):
        items, cur, prev = [], [], None
        for i in solid:
            if prev is not None and i != prev + 1:
                items.append(cur)
                cur = []
            cur.append(i)
            prev = i
        items.append(cur)
        return items
    if any(BULLET_HEAD.match(lines[i]) for i in solid):
        items, cur = [], []
        for i in solid:
            if cur and BULLET_HEAD.match(lines[i]):
                items.append(cur)
                cur = []
            cur.append(i)
        items.append(cur)
        return items
    return [[i] for i in solid]


# --- v2 (17 Aug): a pairing is VERIFIED, never assumed ----------------------
# Wolf's review found the red 175pt title of 0W-30_7 carrying 79 characters of
# body copy, in five of six languages.  align_items had paired the two cells'
# items BY POSITION and accepted the pairing because the counts matched --
# but counts matching is not boundaries meaning the same thing.  A translator
# who puts a blank line somewhere else than the English shifts every item.
#
# Two answers, both evidence rather than heuristics:
#   - GATES: arithmetic that flags a pairing whose item sizes cannot be a
#     translation of each other (a title is never 6x its cell's own norm).
#   - ANCHORS: the deck's own glossary.  "KEY BENEFITS" appears elsewhere on
#     the same sheet as a standalone cell with its exact translation, so a
#     mis-cut item can be re-cut ON THAT STRING -- an exact operation, not a
#     guess.  This is Thomas's instruction verbatim: the logic should have
#     seen "it's just the words 'key benefits'".
# A pairing that survives neither is still emitted (shipping English is the
# one outcome worse than a flagged scramble, R8) but lands on
# run-logs/import_review.csv for a human -- never silently at Wolf's desk.

# Words a translated item must not END on while another item follows: a
# trailing lead-in means the deck's blank line landed a line late.  Folded
# through _words at comparison time, so accents and case are irrelevant.
DANGLING = {
    "DE": ("für", "und", "mit", "von", "zur", "zum", "auf"),
    "NL": ("voor", "en", "met", "van", "op"),
    "FR": ("pour", "et", "avec", "de", "des", "du", "aux", "au"),
    "ES": ("para", "y", "con", "de", "del"),
    "IT": ("per", "e", "con", "di", "del", "dei"),
    "RU": ("для", "и", "с", "на", "в", "по", "к"),
}
GATE_DEV = 2.2          # item ratio vs the cell's own EN->TR expansion norm
ANCHORS = {}            # fold(EN item) -> {fold(known translation), ...}
REVIEW_ROWS = []        # -> run-logs/import_review.csv


def _item_text(lines, idx):
    return " ".join(lines[k].strip() for k in idx if lines[k].strip()).strip()


def _whole_cell(lines):
    """One thought, however many lines the deck's column width forced.

    'WICHTIGSTE \\nVORTEILE' is a single translation wrapped over two lines,
    but cell_items reads an unstructured cell as one item PER LINE -- correct
    for placement, wrong for the glossary.  Whole means: no blank line inside
    the text, no bullet heads, and at least one solid line."""
    solid = [i for i, l in enumerate(lines) if norm(l)]
    if not solid:
        return False
    if solid != list(range(solid[0], solid[-1] + 1)):
        return False
    return not any(BULLET_HEAD.match(lines[i]) for i in solid)


def _fold(s):
    return " ".join(_words(s))


def _akeys(s):
    """Fold, plus a plural-blind variant: the deck writes 'KEY BENEFITS' on
    the card and 'Key Benefit' inline -- one anchor, not two."""
    w = _words(s)
    keys = {" ".join(w)}
    if w and w[-1].endswith("S"):
        keys.add(" ".join(w[:-1] + [w[-1][:-1]]))
    elif w:
        keys.add(" ".join(w[:-1] + [w[-1] + "S"]))
    return keys


def register_anchor(en_text, tr_text):
    if not en_text or not tr_text or len(en_text) > 45:
        return
    for k in _akeys(en_text):
        if k:
            ANCHORS.setdefault(k, set()).add(_fold(tr_text))


def collect_anchors(ws):
    """First pass over a Section-shaped sheet: every row whose EN and TR cells
    are each ONE item is a whole-for-whole translation -- the deck's own
    glossary, per language, no external dictionary involved."""
    header, blocks = None, []
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        cols = [c.column for c in row if c.value is not None
                and str(c.value).strip().lower() == "section"]
        if cols:
            header, blocks = row[0].row, cols
            break
    if header is None:
        return
    bounds = sorted(blocks) + [ws.max_column + 1]
    for col in blocks:
        nxt = bounds[bounds.index(col) + 1]
        en_col, tr_col = col + 1, col + 2
        for c in range(col + 1, min(nxt, ws.max_column + 1)):
            v = ws.cell(row=header, column=c).value
            label = str(v).strip().lower() if v else ""
            if label.startswith("new copy") or label == "en":
                en_col = c
            elif label.startswith("translation"):
                tr_col = c
        for r in range(header + 1, ws.max_row + 1):
            en = ws.cell(row=r, column=en_col).value
            tr = ws.cell(row=r, column=tr_col).value
            if en is None or tr is None:
                continue
            en_lines, tr_lines = en_cell_lines(en), cell_lines(tr)
            if _whole_cell(en_lines) and _whole_cell(tr_lines):
                register_anchor(
                    " ".join(l.strip() for l in en_lines if norm(l)),
                    " ".join(l.strip() for l in tr_lines if norm(l)))


def _gate_items(en_texts, tr_texts):
    """Arithmetic checks on a candidate pairing.  Empty list = trustworthy.

    The norm is the CELL'S OWN total expansion, so German running long or
    Russian longer never trips it; only an item that departs from its own
    cell's behaviour does.  Measured on the 17 Aug audit: the scrambled title
    reads 5.4-6.6x, the robbed body 0.34-0.48x, honest translation noise
    stays inside 2.2x."""
    flags = []
    te = sum(len(x) for x in en_texts)
    tt = sum(len(x) for x in tr_texts)
    if not te or not tt:
        return flags
    cell = tt / float(te)
    tails = {_fold(w) for w in DANGLING.get(CURRENT_LANG, ())}
    for i, (e, t) in enumerate(zip(en_texts, tr_texts)):
        dev = (len(t) / max(1.0, float(len(e)))) / max(0.01, cell)
        if dev > GATE_DEV or dev < 1.0 / GATE_DEV:
            flags.append((i, "item %d is %.1fx its cell's EN->TR norm"
                          % (i, dev)))
        words = _words(t)
        if words and words[-1] in tails and i + 1 < len(tr_texts):
            flags.append((i, "item %d ends on lead-in %r"
                          % (i, words[-1].lower())))
    return flags


def _anchor_cut(en_lines, en_items, tr_lines, tr_items):
    """Re-cut the FIRST translated item at a known translation of the first
    English item.  Only fires on an exact folded-string match against the
    deck's own glossary, and only when a remainder is left to carry the rest
    -- so it can relocate a boundary, never invent one."""
    if not en_items or not tr_items or len(tr_items[0]) < 2:
        return None
    known = set()
    for k in _akeys(_item_text(en_lines, en_items[0])):
        known |= ANCHORS.get(k, set())
    if not known:
        return None
    idx = tr_items[0]
    for j in range(1, min(3, len(idx) - 1) + 1):
        head = _fold(" ".join(tr_lines[t].strip() for t in idx[:j]))
        if head and head in known:
            return [idx[:j], idx[j:]] + list(tr_items[1:])
    return None


def _fill_items(en_lines, en_items, tr_lines, tr_items):
    """v1's filling rules, verbatim: one-line items land whole, equal line
    counts use the client's own breaks, only a multi-line disagreement falls
    to proportion INSIDE the item.  Returns None if any EN line would end up
    empty -- an empty row is not a smaller error than a scrambled one (R8)."""
    fixed = [""] * len(en_lines)
    for eidx, tidx in zip(en_items, tr_items):
        text = _item_text(tr_lines, tidx)
        if not text:
            return None
        if len(eidx) == 1:
            fixed[eidx[0]] = text
            continue
        if len(eidx) == len(tidx):
            for k, t in zip(eidx, tidx):
                fixed[k] = tr_lines[t].strip()
            continue
        pieces = split_proportional(text, [max(1, len(en_lines[k]))
                                           for k in eidx])
        for k, piece in zip(eidx, pieces):
            fixed[k] = piece
    for i, line in enumerate(en_lines):
        if norm(line) and not fixed[i].strip():
            return None
    return fixed


def align_items(en_lines, tr_lines, rep, comp):
    """Pair the two cells by the CLIENT's items, not by line index.

    This is the structural fix for the 17 Aug copy scramble.  `place` used to
    ask only whether the two cells had the same NUMBER OF LINES, and when they
    did not it joined the whole cell into prose and re-cut it proportionally by
    character length.  Proportion is a guess, and it is wrong in the one way
    that matters: the cut lands a word or two off, and the remainder does not
    stay put -- it becomes the head of the NEXT item, which pushes that item's
    tail into the one after it, all the way down the frame.

    Measured on FR "EN_CH_OEM SPECIFIC 5W-30 UHPD_0", where the client wrote 4
    items on 5 English lines (dash bullets) and 13 translated lines (blank-line
    separated), so the line counts could never agree:

        client                                    old import
        ... LES FLOTTES MIXTES DE VEHICULES        ... LES FLOTTES MIXTES
              LOURDS
        Simplifie la gestion des stocks pour       DE VEHICULES LOURDS Simplifie
              les flottes mixtes                     la gestion des stocks pour les
        Prolongation des intervalles de vidange    FLOTTES MIXTES Prolongation des
              jusqu'a 200 000 km                     intervalles de vidange jusqu'a

    Five of six languages showed that identical shape on that unit, which is
    what proved it mechanical rather than a translator slip -- no human makes
    the same word-order error in five languages.  223 of the 808 imported rows
    that could be checked against the client's own cells were wrong (28%); see
    scripts/audit_deck_split.py, which is the measurement, not this docstring.

    Segmenting first makes the failure IMPOSSIBLE rather than unlikely: a word
    can no longer cross an item boundary, because each item's translation is
    written only into the English lines of the item at the same position.  When
    an item is one English line -- the common case -- it lands whole and no
    heuristic runs at all.  Proportion survives only INSIDE a multi-line item,
    where the worst error it can make is a word on the wrong row of the same
    sentence.

    Returns None when the two segmentations disagree, so an unrecognised shape
    still falls through to the old recovery rather than being guessed at.

    v2 (17 Aug): the count test alone proved insufficient -- equal counts with
    a misplaced boundary shipped the 0W-30_7 title scramble to Wolf in five
    languages.  Every pairing now passes the arithmetic gates; a failing one
    is retried on the deck's own glossary anchors, and only a verified result
    returns silently.  A suspect pairing still returns (never English), but
    every flag lands on run-logs/import_review.csv.
    """
    en_items, tr_items = cell_items(en_lines), cell_items(tr_lines)
    if len(en_items) < 2:
        return None
    en_texts = [" ".join(en_lines[k].strip() for k in idx
                         if en_lines[k].strip()).strip() for idx in en_items]

    def texts(items):
        return [_item_text(tr_lines, idx) for idx in items]

    # 1. Positional pairing, v1's rule -- now verified by the gates instead
    # of trusted on a count match.
    positional, pos_flags = None, []
    if len(tr_items) == len(en_items):
        positional = _fill_items(en_lines, en_items, tr_lines, tr_items)
        if positional is not None:
            pos_flags = _gate_items(en_texts, texts(tr_items))
            if not pos_flags:
                rep.add("break_refit_items", comp,
                        "EN %d lines / TR %d -> paired as %d client item(s)"
                        % (len(en_lines), len(tr_lines), len(en_items)))
                return positional

    # 2. The deck's own glossary as a split anchor.  Fires both when the
    # counts LIE (2==2 but the boundary is elsewhere: 0W-30_7) and when they
    # honestly disagree (3 EN items against 2 TR: 0W-30_5, whose title had
    # been eating the first word of every following item).
    cut = _anchor_cut(en_lines, en_items, tr_lines, tr_items)
    if cut is not None:
        if len(cut) > len(en_items):
            # The cut restored the head; the surplus tail items belong to the
            # final English item, joined in order.
            n = len(en_items)
            cut = list(cut[:n - 1]) + [[t for idx in cut[n - 1:] for t in idx]]
        if len(cut) == len(en_items):
            fixed = _fill_items(en_lines, en_items, tr_lines, cut)
            if fixed is not None and not _gate_items(en_texts, texts(cut)):
                rep.add("break_refit_anchor", comp,
                        "TR re-cut at known translation of %r"
                        % en_texts[0][:40])
                return fixed

    # 3. Counts matched but the pairing is suspect and no anchor rescues it:
    # ship v1's result -- English on screen is the one worse outcome -- and
    # put every flag in front of a human.  The frame must not reach Wolf
    # until the row is resolved.
    if positional is not None:
        tr_texts = texts(tr_items)
        for i, why in pos_flags:
            REVIEW_ROWS.append([CURRENT_LANG, comp, "item %d" % i, why,
                                en_texts[i] if i < len(en_texts) else "",
                                tr_texts[i] if i < len(tr_texts) else ""])
        rep.add("break_refit_items_REVIEW", comp,
                "%d suspect item(s) -> run-logs/import_review.csv"
                % len(pos_flags))
        return positional
    return None


EMITTED = []                # every text placed for the frame being processed
LOST_ROWS = []              # rows for run-logs/copy_lost.csv
WORD_RE = re.compile(r"[^0-9A-Za-zЀ-ӿ]+")


def _words(s):
    """Comparable words: accent- and case-folded, punctuation and markup gone.

    Only shape is normalised away.  A word that survives here but not in the
    output really is a word the viewer will not see.
    """
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return [w for w in WORD_RE.split(s.upper()) if w]


def check_conserved(comp, client_lines, rep):
    """Did every word the client wrote reach a layer?

    Thomas, 17 Aug: "I don't want any truncates to happen anywhere."  That is
    not a property any single splitting strategy can promise -- the copy passes
    through matching, item alignment, proportional splits, reflow to the
    master's rows and the emphasis pass, and a word can be dropped at any of
    them.  So it is checked as a POST-CONDITION on the result instead, where it
    holds regardless of which path the frame took.

    The measure is deliberately crude: a multiset of words in, a multiset of
    words out.  It cannot tell a truncation from a line that legitimately went
    unmatched under rule R8 -- both leave copy off the screen, and both are
    worth a human's attention, so neither is silently forgiven here.

    This only reports.  Blocking is the render gate's job, on the file this
    writes, because a frame we refuse to render is a decision that belongs
    where the other holds live and not buried in an importer.
    """
    want = collections.Counter()
    for line in client_lines:
        want.update(_words(line))
    got = collections.Counter()
    for text in EMITTED:
        got.update(_words(text))
    missing = want - got
    if not missing:
        return
    words = " ".join(sorted(missing.elements()))
    rep.add("copy_lost", comp, "%d word(s)" % sum(missing.values()), words[:60])
    LOST_ROWS.append([CURRENT_LANG, comp, sum(missing.values()), words,
                      " / ".join(l.strip() for l in client_lines if l.strip())])


def place(hits, en_lines, tr_lines, slug_of, units, rep, comp):
    """Turn matches into translated text, respecting each match's shape."""
    # The client's own words, before any recovery rewrites them -- this is what
    # the frame must still be carrying when place() returns.
    client_lines = list(tr_lines)
    del EMITTED[:]
    try:
        _place(hits, en_lines, tr_lines, slug_of, units, rep, comp)
    finally:
        check_conserved(comp, client_lines, rep)


def _place(hits, en_lines, tr_lines, slug_of, units, rep, comp):
    paired = len(tr_lines) == len(en_lines)
    # ONLY when the line counts disagree.  An earlier version also ran the item
    # alignment whenever the two cells' solid-line PATTERNS differed, on the
    # reasoning that equal counts are not equal structure.  That is true, but it
    # made the alignment fire on cells the old line pairing was handling
    # correctly, and measured against the previous generation it lost 23 rows
    # to no translation at all (they would have shipped English -- the very
    # failure the recovery path exists to prevent) and truncated about fifty
    # more.  Fixing one class while damaging another is not a fix, so the
    # trigger stays where the evidence of breakage is: unequal counts.
    # FIRST: pair the non-blank lines, ignoring blanks entirely.
    #
    # The client does not use blank lines the same way in the two columns.  On
    # EN_CH_COOLANT_3-COMPOSITION the English column separates three groups
    # with two blanks and the Dutch column separates every label with five, so
    # the cells are 13 lines against 16 and the old count test called them
    # unpaired -- sending a frame whose lines correspond EXACTLY into the
    # prose-and-proportion recovery, which then lost DOEL and five more labels.
    # Strip the blanks and both cells are 11 lines in the same order:
    #
    #   TWO FORMATS / ONE PURPOSE / ANTIFREEZE / (CONCENTRATE) / DILUTE BEFORE
    #   USE / READY TO USE / COOLANT (DILUTED) / POUR STRAIGHT IN / ADDITIVES /
    #   WATER / GLYCOL
    #
    # This is the safest correspondence in the file: it neither merges nor
    # splits anything, so it cannot lose a word -- it only decides which line
    # goes where.  Blank lines are the client's spacing, not their structure.
    en_solid = [i for i, l in enumerate(en_lines) if norm(l)]
    tr_solid = [i for i, l in enumerate(tr_lines) if norm(l)]
    if en_solid and len(en_solid) == len(tr_solid) and en_solid != tr_solid:
        fixed = [""] * len(en_lines)
        for e, t in zip(en_solid, tr_solid):
            fixed[e] = tr_lines[t].strip()
        tr_lines, paired = fixed, True
        rep.add("break_refit_solid", comp,
                "EN %d lines / TR %d -> %d non-blank line(s) paired"
                % (len(en_lines), len(tr_solid) and len(tr_lines), len(en_solid)))
    # THEN the item alignment, for cells whose line counts genuinely differ
    # (UHPD_0: 5 English lines with dash bullets against 13 translated lines).
    if not paired:
        by_item = align_items(en_lines, tr_lines, rep, comp)
        if by_item is not None:
            tr_lines, paired = by_item, True
    if not paired:
        # Recovery instead of refusal.  A translator who breaks the copy into
        # a different number of lines used to sink the WHOLE frame -- 14 NL /
        # 23 ES / 30 RU frames shipped fully English over a formatting slip
        # (EN_CH_COOLANT_0 was the client-visible case).  The words are still
        # trustworthy, only their line structure is not, so: join the cells to
        # prose and re-split across the EN lines with split_proportional --
        # sentence ends first, word boundaries always -- exactly the machinery
        # pass C already uses.  Every recovered frame is FLAGGED (break_refit)
        # for review; too few words to fill the lines stays a hard mismatch.
        solid = [i for i, e in enumerate(en_lines) if norm(e)]
        prose = " ".join(t.strip() for t in tr_lines if t and t.strip())
        if not solid or len(prose.split()) < len(solid):
            rep.add("break_mismatch", comp,
                    "EN %d lines, TR %d" % (len(en_lines), len(tr_lines)))
            return
        # The proportional re-split knows nothing about lists, so a translator
        # who merged a bullet into the line above got words shuffled across
        # every bullet (PRO RACING 0W-40 NL: bullets merged, words stranded).
        # But the translator KEPT the bullet markers, and when the EN cell is
        # head + k bullets and the prose shows exactly k markers, those
        # markers are the split, no proportion needed.
        fixed = None
        marks = [t for t, i in enumerate(solid)
                 if BULLET_HEAD.match(en_lines[i])]
        if marks and marks == list(range(1, len(solid))):
            pm = [m.start() for m in PROSE_MARK.finditer(prose)]
            if len(pm) == len(marks):
                cuts = [0] + pm + [len(prose)]
                pieces = [prose[cuts[t]:cuts[t + 1]].strip()
                          for t in range(len(cuts) - 1)]
                if all(pieces):
                    fixed = [""] * len(en_lines)
                    for i, piece in zip(solid, pieces):
                        fixed[i] = piece
                    rep.add("break_refit_bullets", comp,
                            "EN %d lines, TR %d -> re-split at bullet marks"
                            % (len(en_lines), len(tr_lines)))
        if fixed is None:
            pieces = split_by_case(prose, [en_lines[i] for i in solid])
            if pieces:
                fixed = [""] * len(en_lines)
                for i, piece in zip(solid, pieces):
                    fixed[i] = piece
                rep.add("break_refit_case", comp,
                        "EN %d lines, TR %d -> re-split at case transition"
                        % (len(en_lines), len(tr_lines)))
                # v2: a case transition is evidence, but weaker than the
                # client's own boundaries -- a human confirms it.
                REVIEW_ROWS.append([CURRENT_LANG, comp, "cell",
                                    "re-split at case transition - verify rows",
                                    " / ".join(l for l in en_lines
                                               if norm(l))[:100], prose[:100]])
        if fixed is None:
            parts = split_proportional(prose,
                                       [max(1, len(en_lines[i]))
                                        for i in solid])
            fixed = [""] * len(en_lines)
            for i, part in zip(solid, parts):
                fixed[i] = part
            rep.add("break_refit", comp,
                    "EN %d lines, TR %d -> re-split for review"
                    % (len(en_lines), len(tr_lines)))
            # v2: proportion allocates by the EN line lengths, so per-row
            # ratios are near the norm BY CONSTRUCTION -- the length gate is
            # blind here.  What it cannot fake is grammar: a row ending on a
            # lead-in word means words slid across a row boundary.  Only that
            # evidence goes to review; flagging all ~80 proportional cells per
            # language would bury the rows a human actually needs to read.
            tails = {_fold(w) for w in DANGLING.get(CURRENT_LANG, ())}
            for n, li in enumerate(solid[:-1]):
                words = _words(fixed[li])
                if words and words[-1] in tails:
                    REVIEW_ROWS.append(
                        [CURRENT_LANG, comp, "row %d" % n,
                         "proportional re-split leaves row ending on "
                         "lead-in %r" % words[-1].lower(),
                         en_lines[li][:100], fixed[li][:100]])
        tr_lines = fixed

    # pass-C groups arrive as consecutive hits sharing one deck line
    i = 0
    while i < len(hits):
        ly, a, b, note = hits[i]
        if note.startswith(("part:", "partfuzz:", "partsplit:",
                            "partinferred:")):
            # C2: hit(s) own parts pi..pj of deck line `a`.  The translation
            # is cut at the translator's OWN separators when they mirror the
            # English ones -- an exact cut.  A translator who dropped a
            # separator falls back to the proportional word split, which is
            # no worse than what tile did for every line before.
            bits = note.split(":")
            pi, pj = int(bits[1]), int(bits[2])
            eparts = sep_parts(en_lines[a])
            tparts = (sep_parts(tr_lines[a])
                      if a < len(tr_lines) and tr_lines[a] else [])
            if len(tparts) == len(eparts):
                txt = join_parts(tparts, pi, pj)
            else:
                pieces = split_proportional(
                    (tr_lines[a] if a < len(tr_lines) else "") or "",
                    [max(1, len(p[0])) for p in eparts])
                txt = " ".join(p for p in pieces[pi:pj + 1] if p).strip()
            if note.startswith("partsplit:"):
                # the part run spans several layers; tile chose them, the
                # English proportions divide the run's translation
                k = int(bits[3])
                group = hits[i:i + k]
                segs2 = split_proportional(
                    txt, [max(1, len(ljoin(g[0]))) for g in group])
                for (g, _, _, _), piece in zip(group, segs2):
                    if piece:
                        emit(g, [piece], slug_of, units, rep, comp, note)
                i += k
                continue
            if txt:
                if note.startswith("partinferred:"):
                    rep.infer(comp, ly, eparts[pi][0].strip(), txt)
                emit(ly, [txt], slug_of, units, rep, comp, note)
            i += 1
            continue
        if note.startswith("split:"):
            k = int(note.split(":")[1])
            group = hits[i:i + k]
            parts = split_proportional(tr_lines[a],
                                       [max(1, len(ljoin(g[0]))) for g in group])
            for (g, _, _, _), part in zip(group, parts):
                emit(g, [part], slug_of, units, rep, comp, note)
            i += k
            continue
        if note == "inferred":
            rep.infer(comp, ly, en_lines[a],
                      " ".join(t for t in tr_lines[a:b] if t).strip())
        # Wolf Oil, 12 Aug (Thomas): the EN master's line structure IS the
        # design -- every language shows the same rows.  The old branch here
        # joined mismatched rows to one line "for the box to reflow", which is
        # exactly how NL COOLANT_8 shipped a 4-row body against EN's designed
        # rows.  emit() now reflows to the master's rows instead.
        emit(ly, tr_lines[a:b], slug_of, units, rep, comp, note)
        i += 1


class Report(object):
    def __init__(self):
        self.rows = []
        self.unmatched = []          # (comp, full EN line, full TR line)
        self.inferred = []           # pass E bindings, for human audit
        self.counts = {"matched": 0, "unmatched_line": 0, "no_comp": 0,
                       "break_mismatch": 0, "empty": 0}

    def add(self, kind, *bits):
        self.counts[kind] = self.counts.get(kind, 0) + 1
        self.rows.append("%-16s %s" % (kind, " | ".join(str(b) for b in bits)))

    def miss(self, comp, en_lines, tr_lines, missed):
        """Keep unmatched lines whole -- the log above truncates at 40 chars
        and joins three per row, which made the client-facing drift CSV show
        cut-off, munged text."""
        for i in missed:
            self.unmatched.append(
                (comp, en_lines[i],
                 tr_lines[i] if i < len(tr_lines) else ""))

    def infer(self, comp, ly, deck_en, tr):
        """Every pass-E binding, with BOTH Englishes side by side -- the
        layer's stale one and the deck's current one -- so a reviewer can
        see exactly what was inferred and on what evidence."""
        self.inferred.append((comp, ly["name"], ly["key"],
                              " ".join(ly["seg_text"]).replace("\x03", " / "),
                              deck_en, tr))

    def miss_part(self, comp, en_lines, tr_lines, pmiss):
        """A line that matched part by part still reports its leftovers --
        the heading drawn as artwork, the drifted head -- so the client-facing
        drift list stays complete."""
        for (li, ki) in pmiss:
            ep = sep_parts(en_lines[li])
            tp = (sep_parts(tr_lines[li])
                  if li < len(tr_lines) and tr_lines[li] else [])
            en_txt = ep[ki][0].strip() if ki < len(ep) else ""
            tr_txt = tp[ki][0].strip() if len(tp) == len(ep) else ""
            self.add("unmatched_part", comp, en_txt[:40])
            self.unmatched.append((comp, en_txt, tr_txt))


def import_wl(ws, comps, text_index, slug_of, lang, units, rep, products):
    comp = None
    for row in ws.iter_rows(min_row=1):
        a = row[0].value if len(row) > 0 else None
        en = row[1].value if len(row) > 1 else None
        tr = row[2].value if len(row) > 2 else None
        if a and str(a).strip():
            cand = str(a).strip()
            if cand in comps:
                comp = cand
            elif not en:
                continue                    # section title row
        if not en or comp is None:
            continue
        en_lines, tr_lines = en_cell_lines(en), cell_lines(tr)
        if not tr or not "".join(tr_lines).strip():
            rep.add("empty", comp, str(en)[:60])
            continue
        hits, missed, pmiss = match_block(en_lines, comps.get(comp, []),
                                          text_index, slug_of.get(comp))
        if missed:
            rep.add("unmatched_line", comp,
                    " / ".join(en_lines[i][:40] for i in missed[:3]))
            rep.miss(comp, en_lines, tr_lines, missed)
        if pmiss:
            rep.miss_part(comp, en_lines, tr_lines, pmiss)
        place(hits, en_lines, tr_lines, slug_of, units, rep, comp)


# Product code in the deck header, e.g. "E-PULSE LC COOLANT (65341)".  The
# space inside "( 65516)" is the designer's, and is why this is not a tight
# pattern.
PROD_RE = re.compile(r"^(.*?)\s*\(\s*(\d{4,6})\s*\)\s*$")


def import_ch(ws, comps, ch_index, text_index, slug_of, lang, units, rep,
              products):
    """Champion sheets hold several product blocks side by side."""
    header, blocks = None, []
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 6)):
        vals = [(c.column, c.value) for c in row if c.value]
        if any(str(v).strip() == "Frame #" for _, v in vals):
            header = row[0].row
            for col, v in vals:
                if str(v).strip() == "Frame #":
                    blocks.append(col)
            break
    if header is None:
        return
    # product name sits above each block's "Frame #"
    names = {}
    for col in blocks:
        for r in range(1, header):
            v = ws.cell(row=r, column=col).value
            if v and str(v).strip():
                m = PROD_RE.match(str(v).strip())
                names[col] = (m.group(1) if m else str(v).strip()).strip()
                break
    bounds = sorted(blocks) + [ws.max_column + 1]
    for col in blocks:
        product = names.get(col)
        if not product:
            continue
        products.add(product)
        # The deck's column layout varies per sheet: some carry a Screenshot
        # column between Section and New Copy, some do not.  Reading fixed
        # offsets turned the whole ES Coolants sheet into "EN empty, TR is
        # English" and 42 break_mismatch rejections.  The header row names
        # the columns, so believe it.
        nxt = bounds[bounds.index(col) + 1]
        en_col, tr_col = col + 3, col + 4
        for c in range(col + 1, nxt):
            v = ws.cell(row=header, column=c).value
            label = str(v).strip().lower() if v else ""
            if label.startswith("new copy"):
                en_col = c
            elif label.startswith("translation"):
                tr_col = c
        for r in range(header + 1, ws.max_row + 1):
            frame = ws.cell(row=r, column=col).value
            if frame is None or not str(frame).strip().isdigit():
                continue
            en = ws.cell(row=r, column=en_col).value
            tr = ws.cell(row=r, column=tr_col).value
            comp = find_comp(ch_index, product, int(str(frame).strip()))
            en_lines, tr_lines = en_cell_lines(en), cell_lines(tr)
            if not tr or not "".join(tr_lines).strip():
                if comp is None:
                    rep.add("no_comp", product, "frame %s" % frame)
                else:
                    rep.add("empty", comp, str(en)[:60])
                continue
            # The deck's frame number is addressing, not evidence: parts of
            # the deck were written against a different cut of the videos
            # (its COOLANT frame 15 is our comp _13, and it lists frames 23
            # and 24 that we do not have at all).  Content is the evidence --
            # a line only ever lands on a layer whose English equals it, which
            # is what rule R8 protects -- so when the named frame cannot place
            # every line, every sibling frame of the product competes and the
            # one that places the most lines wins.
            named = comp
            hits, missed, pmiss = (
                match_block(en_lines, comps.get(comp, []),
                            text_index, slug_of.get(comp))
                if comp else ([], list(range(len(en_lines))), []))
            if missed:
                for sib in product_comps(ch_index, product):
                    if sib == named:
                        continue
                    h2, m2, p2 = match_block(en_lines, comps.get(sib, []),
                                             text_index, slug_of.get(sib))
                    if len(m2) < len(missed):
                        comp, hits, missed, pmiss = sib, h2, m2, p2
                        if not missed:
                            break
                if comp is not named and comp is not None:
                    rep.add("refiled", comp,
                            "deck frame %s of %s" % (frame, product))
            if comp is None:
                rep.add("no_comp", product, "frame %s" % frame)
                continue
            if missed:
                rep.add("unmatched_line", comp,
                        " / ".join(en_lines[i][:40] for i in missed[:3]))
                rep.miss(comp, en_lines, tr_lines, missed)
            if pmiss:
                rep.miss_part(comp, en_lines, tr_lines, pmiss)
            place(hits, en_lines, tr_lines, slug_of, units, rep, comp)


URL_RE = re.compile(r"^https?://", re.I)


def sheet_shape(ws):
    """Which of the three deck shapes is this worksheet written in?

    The shape is read from the sheet, never from the file name, because the
    client has now sent three of them and a fourth would otherwise be a code
    change:

      `ch`       Champion, product blocks side by side, addressed by `Frame #`
                 (up to 8 Aug).  The frame number is addressing written
                 against a different cut of the videos, which is why matching
                 has to fall back to content.
      `section`  Champion re-issue of 13 Aug: same side-by-side blocks, but
                 the first column of each block is `Section` and holds OUR
                 COMP NAME verbatim.  All 147 labels resolve exactly, so the
                 frame-number guessing does not run at all.
      `wl`       Wolf service totems: col A comp, col B EN, col C translation.
    """
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        for c in row:
            if c.value is not None and str(c.value).strip() == "Frame #":
                return "ch"
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        for c in row:
            if c.value is not None and str(c.value).strip().lower() == "section":
                return "section"
    return "wl"


def resolve_comp(label, comps, ch_index):
    """A deck's `Section` label -> the composition it names, or None.

    Exact first, because the 13 Aug deck is exact for all 147 of its labels.
    The two tolerant fallbacks exist so a single typo or a renamed frame does
    not silently drop a whole comp's copy: the product/frame index that the
    older deck shape already relies on, then an alphanumeric comparison that
    forgives the double space in `OEM SPECIFIC 5W30  C2/C3`.
    """
    if label in comps:
        return label
    m = CH_COMP_RE.match(label)
    if m:
        got = find_comp(ch_index, m.group(1), int(m.group(2)))
        if got:
            return got
    a = _alnum(label)
    for c in comps:
        if _alnum(c) == a:
            return c
    return None


def import_section(ws, comps, ch_index, text_index, slug_of, lang, units, rep,
                   products):
    """Comp-addressed blocks: `Section | New Copy 2026 | Translation`.

    One row is one comp's copy cell, exactly as the WL totems have always
    been, but several product blocks sit side by side on a sheet, so the
    row-scan of `import_wl` (which only ever reads columns A/B/C) would take
    the first product and silently drop the second.
    """
    header, blocks = None, []
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        cols = [c.column for c in row
                if c.value is not None
                and str(c.value).strip().lower() == "section"]
        if cols:
            header, blocks = row[0].row, cols
            break
    if header is None:
        return
    bounds = sorted(blocks) + [ws.max_column + 1]
    for col in blocks:
        nxt = bounds[bounds.index(col) + 1]
        # Believe the header labels, not an offset: the same lesson as the
        # ES/RU Coolants `Screenshot` column that made every cell read one
        # place to the left.
        en_col, tr_col = col + 1, col + 2
        for c in range(col + 1, min(nxt, ws.max_column + 1)):
            v = ws.cell(row=header, column=c).value
            label = str(v).strip().lower() if v else ""
            if label.startswith("new copy") or label == "en":
                en_col = c
            elif label.startswith("translation"):
                tr_col = c
        # The product name sits somewhere above the block, in whichever
        # column the designer happened to type it; a Dropbox link is not a
        # name (rule R2 feeds off this list).
        found = False
        for r in range(1, header):
            for c in range(col, min(nxt, ws.max_column + 1)):
                v = ws.cell(row=r, column=c).value
                s = str(v).strip() if v is not None else ""
                if not s or URL_RE.match(s):
                    continue
                m = PROD_RE.match(s)
                products.add((m.group(1) if m else s).strip())
                found = True
                break
            if found:
                break
        comp = None
        for r in range(header + 1, ws.max_row + 1):
            a = ws.cell(row=r, column=col).value
            en = ws.cell(row=r, column=en_col).value
            tr = ws.cell(row=r, column=tr_col).value
            if a is not None and str(a).strip():
                raw = str(a).strip()
                comp = resolve_comp(raw, comps, ch_index)
                if comp is None:
                    rep.add("no_comp", raw, "section label")
            if comp is None or en is None or not str(en).strip():
                continue
            en_lines, tr_lines = en_cell_lines(en), cell_lines(tr)
            if not tr or not "".join(tr_lines).strip():
                rep.add("empty", comp, str(en)[:60])
                continue
            hits, missed, pmiss = match_block(en_lines, comps.get(comp, []),
                                              text_index, slug_of.get(comp))
            if missed:
                rep.add("unmatched_line", comp,
                        " / ".join(en_lines[i][:40] for i in missed[:3]))
                rep.miss(comp, en_lines, tr_lines, missed)
            if pmiss:
                rep.miss_part(comp, en_lines, tr_lines, pmiss)
            place(hits, en_lines, tr_lines, slug_of, units, rep, comp)


CH_COMP_RE = re.compile(r"^EN_CH_(.+?)_(\d+)(.*)$")


def _alnum(s):
    return re.sub(r"[^a-z0-9]", "", norm(s))


def build_ch_index(comps):
    """(product token, frame) -> comp name, tolerant of naming drift.

    The deck and the compositions name the same product differently -- deck
    "COOLANT EVO LL -36°C" is comp "EN_CH_COOLANT", deck "OEM SPECIFIC 80W-90 LS
    GL 5 ZF-N" is comp "EN_CH_OEM SPECIFIC 80W90".  Comparing on letters and
    digits only, and letting the composition's (shorter) name be a prefix of the
    deck's, matches every pair we hold without matching anything else.
    """
    idx = {}
    for name in comps:
        m = CH_COMP_RE.match(name)
        if m:
            idx.setdefault(_alnum(m.group(1)), {})[int(m.group(2))] = name
    return idx


# The client renames product lines between drops: the 13 Aug package renamed
# every `EN_CH_OEM SPECIFIC 80W90_*` comp to `EN_CH_PRO MTF 80W90_*` while the
# deck still heads that block "OEM SPECIFIC 80W-90 LS GL 5 ZF-N" -- layer for
# layer the same video.  The viscosity grade is the one token both names keep,
# so when the name match finds nothing, a grade shared by EXACTLY ONE comp
# family is accepted; a grade several families carry (the three 5W-30
# products) stays refused, because guessing between them would break R8.
GRADE_RE = re.compile(r"\d{1,3}w\d{2,3}")


def _grade_tokens(ch_index, product):
    g = GRADE_RE.search(_alnum(product))
    if not g:
        return []
    return [t for t in ch_index if t and g.group(0) in t]


def find_comp(ch_index, product, frame):
    p = _alnum(product)
    best = None
    for token, frames in ch_index.items():
        if not token:
            continue
        if token == p or p.startswith(token) or token.startswith(p):
            if frame in frames and (best is None or len(token) > len(best[0])):
                best = (token, frames[frame])
    if best is None:
        gt = _grade_tokens(ch_index, product)
        if len(gt) == 1 and frame in ch_index[gt[0]]:
            return ch_index[gt[0]][frame]
    return best[1] if best else None


def product_comps(ch_index, product):
    """Every comp of this product, whatever its frame number."""
    p = _alnum(product)
    out = set()
    for token, frames in ch_index.items():
        if token and (token == p or p.startswith(token)
                      or token.startswith(p)):
            out |= set(frames.values())
    if not out:
        gt = _grade_tokens(ch_index, product)
        if len(gt) == 1:
            out |= set(ch_index[gt[0]].values())
    return sorted(out)


def reflow_to_master(ly, tr_lines, rep, comp):
    """Wolf Oil rule set v3 (Thomas, 12 Aug): the EN master's line structure
    IS the design.  When the translation's row count differs from the master
    layer's, join it to prose and re-split across the master's rows
    (sentence ends first, word boundaries always) so every language shows
    the same rows as the EN video.  Supersedes the old "one segment, the
    box reflows it" behaviour, which is how bodies/banners/titles came out
    with different row counts per language."""
    seg = ly["seg_text"]
    if len(tr_lines) == len(seg):
        return tr_lines
    prose = " ".join(t.strip() for t in tr_lines if t and t.strip())
    solid = [i for i, e in enumerate(seg) if norm(e)]
    if not prose or not solid:
        return [prose]
    out = [""] * len(seg)
    if len(solid) == 1 or len(prose.split()) < len(solid):
        out[solid[0]] = prose
        return out
    # A literal both sides share (0,3%, 2-EHA, 5W-30) must land on the SAME
    # row the EN design puts it on -- proportion alone moved 0,3% off the
    # bold lead row and the emphasis pattern fell apart (Thomas, 12 Aug).
    wnorm = [lit_norm(w) for w in prose.split()]
    row_anchors = {}
    for part_k, i in enumerate(solid):
        for lm in LIT_RE.finditer(seg[i]):
            key = lit_norm(lm.group(0))
            hits = [wi for wi, w in enumerate(wnorm) if key in w]
            if len(hits) == 1:
                row_anchors[hits[0]] = part_k
    parts = split_proportional(prose, [max(1, len(seg[i])) for i in solid],
                               row_anchors)
    for i, part in zip(solid, parts):
        out[i] = part
    rep.add("reflow", comp, ly["name"][:40],
            "TR %d -> EN %d rows" % (len(tr_lines), len(seg)))
    return out


ACRO_RE = re.compile(r"[0-9]|[A-ZЀ-Я]{2}")   # 2-EHA, EVO, LL ...


def safe_upper(s):
    """Uppercase, but never map a char outside Latin/Cyrillic coverage.

    Unicode uppercases MICRO SIGN (U+00B5) to GREEK CAPITAL MU (U+039C),
    which no Geogrotesque face carries -- AE then swaps the whole run to a
    fallback font (12 Aug gate: 'uS/cm' layers).  The masters keep such
    chars as typed and let caps styling handle display; so do we."""
    out = []
    for ch in s:
        u = ch.upper()
        ok = all(ord(c) <= 0x24F or 0x400 <= ord(c) <= 0x4FF for c in u)
        out.append(u if ok else ch)
    return "".join(out)


def match_master_case(ly, tr_lines):
    """Make the translation render in the case the EN master SHOWS.

    The masters type lowercase and let the layer's caps styling raise it.
    That styling proved unreliable through the apply path (12 Aug probe:
    the applied doc carried SMALL CAPS while the approved EN mp4 shows full
    caps -- lowercase text then renders a broken two-height mix).  Real
    uppercase text renders identically under NORMAL, ALL and SMALL caps,
    so wherever the master styles its case (any non-NORMAL caps run) or
    types caps outright, the translation goes in as TRUE uppercase.  Only
    a layer that genuinely renders lowercase (no caps styling, lowercase
    text) keeps the translator's case."""
    styled = any((r.get("caps") or "NORMAL") != "NORMAL"
                 for r in (ly.get("runs") or []))
    letters = [c for c in " ".join(ly["seg_text"]) if c.isalpha()]
    if not letters:
        return tr_lines
    low = sum(1 for c in letters if c.islower()) / float(len(letters))
    if styled or low < 0.1:
        return [safe_upper(t) if t else t for t in tr_lines]
    return tr_lines


PUNCT_TAIL = re.compile(r"[—–\-.:;,!?…]+$")
# A translator's list bullet, to be dropped when the EN row shows none (the
# masters draw bullets as artwork).  The old pattern demanded whitespace
# after the dash, but the decks write "-Samengesteld" and even
# "'-Formulated" (Excel's literal-apostrophe leaking into the cell), so the
# whole leading-dash class sailed through and rendered.  The lookahead
# requires a LETTER next: "-36°C" is a temperature, never a bullet.
# The lookahead demands a LETTER next so "-36°C" is a temperature, never a
# bullet -- but Toni's bold pass writes the emphasis marker between the two,
# "— **ISKLYUCHITELNO ...**", and `*` is not a letter, so the whole rule
# stopped matching the moment the decks gained bold.  The marker is allowed
# INSIDE the lookahead and never consumed: strip the bullet and `**` stays,
# because eating the opener would unpair the emphasis for the rest of the row.
BULLET_HEAD = re.compile(r"^(\s*)['´`‘’]?[-–—•·▪]+\s*(?=(?:\*\*)?[^\W\d_])",
                         re.UNICODE)
# The same marker when the cell has been joined to prose: only after a space,
# so RRBO-, PAO- and ESTER-technologie stay whole.
PROSE_MARK = re.compile(r"(?<=\s)['´`‘’]?[-–—•·▪](?=[^\s\d])",
                        re.UNICODE)
# Some masters draw their list heads IN TEXT as symbol glyphs ("➡ truck",
# UHPD_2/_5).  That head is design, so the translation's row wears it too:
# the translator's own "-" bullet is stripped above and EN's glyph head
# takes its place.
DECO_HEAD = re.compile("^(\\s*)[←-⇿☀-➿"
                       "⤀-⥿⬀-⯿]+\\s+")


def match_master_rows(ly, tr_lines):
    """Row-level EN punctuation mirror (Thomas, 12 Aug round 4).

    After reflow the translation has one row per EN row; each row then
    wears the EN row's own head and tail.  A translator bullet the EN
    row does not show ("- Lage elektrische ...") is dropped, and so is a
    joining dash at a row boundary ("TOEKOMSTBESTENDIG --" against EN's
    bare "FUTURE-PROOF").  EN heads are never ADDED: the masters draw
    list bullets as artwork, not text.  The translator's ?/! survives
    only on the layer's final text row, same exception as
    match_master_tail."""
    seg = ly["seg_text"]
    if len(tr_lines) != len(seg):
        # Row correspondence is what lets each row wear its OWN English head,
        # so without it this gave up entirely -- and that is how a translator's
        # bullet survived onto a row whose English has none, printing
        # "— ИСКЛЮЧИТЕЛЬНО ШИРОКАЯ ПРИМЕНЯЕМОСТЬ" under the checkbox the master
        # already draws as ARTWORK: two bullets on one line.  The layer here is
        # four EN segments against a one-line translation, which is ordinary
        # (`Extreme wide coverage\x03\x03\x03`), so the bail was the common case,
        # not the corner case.
        #
        # One question needs no correspondence at all: if NO English segment
        # carries a head ANYWHERE in the layer, then no translated row may
        # start with one, whatever the row counts do.  Where the English does
        # carry a head somewhere, the head is design and which row wears it
        # still needs the correspondence -- so that case still bails.
        if not any(BULLET_HEAD.match(s) or DECO_HEAD.match(s)
                   for s in seg if s and s.strip()):
            out = []
            for t in tr_lines:
                m = (BULLET_HEAD.match(t) or DECO_HEAD.match(t)) if t else None
                out.append(m.group(1) + t[m.end():] if m else t)
            return out
        return tr_lines
    last_txt = max((j for j, s in enumerate(seg) if s and s.strip()), default=-1)
    out = list(tr_lines)
    for j, (en, tr) in enumerate(zip(seg, tr_lines)):
        if not tr or not tr.strip() or not en or not en.strip():
            continue
        en_head = BULLET_HEAD.match(en) or DECO_HEAD.match(en)
        tr_head = BULLET_HEAD.match(tr) or DECO_HEAD.match(tr)
        if en_head:
            # EN's own row head is design -- its dash or arrow is TEXT in
            # the master ("— predominantly ...", "➡ truck") -- so the row
            # wears exactly EN's head, replacing whatever the translator
            # typed there.
            core = tr[tr_head.end():].lstrip() if tr_head else tr.lstrip()
            if core and not tr.lstrip().startswith(en_head.group(0).strip()):
                tr = en_head.group(0) + core
        elif tr_head:
            tr = tr_head.group(1) + tr[tr_head.end():]
        m = PUNCT_TAIL.search(en.rstrip())
        en_tail = m.group(0) if m else ""
        base = tr.rstrip()
        m2 = PUNCT_TAIL.search(base)
        tr_tail = m2.group(0) if m2 else ""
        if not en_tail and tr_tail in ("?", "!") and j == last_txt:
            out[j] = tr
            continue
        if tr_tail != en_tail:
            if tr_tail:
                base = base[:len(base) - len(tr_tail)].rstrip()
            tr = base + en_tail
        out[j] = tr
    return out


def match_master_tail(ly, tr_lines):
    """Wolf Oil, 12 Aug: "all punctuations applied to EN versions are passed
    on to the translations as well."  The layer's closing punctuation
    mirrors the EN master exactly, both directions: what EN shows, every
    language shows; what EN does not show, the translation drops
    ("EU-WETGEVING 2024 --").  One exception: a ? or ! the translator wrote
    against a bare EN ending survives, because it changes meaning."""
    seg = [s for s in ly["seg_text"] if s and s.strip()]
    if not seg:
        return tr_lines
    m = PUNCT_TAIL.search(seg[-1].strip())
    en_tail = m.group(0) if m else ""
    for j in range(len(tr_lines) - 1, -1, -1):
        if tr_lines[j] and tr_lines[j].strip():
            cur = tr_lines[j].rstrip()
            star = "**" if cur.endswith("**") else ""
            base = cur[:-2] if star else cur
            m2 = PUNCT_TAIL.search(base)
            tr_tail = m2.group(0) if m2 else ""
            if not en_tail and tr_tail in ("?", "!"):
                break
            if tr_tail:
                base = base[:len(base) - len(tr_tail)].rstrip()
            tr_lines = list(tr_lines)
            tr_lines[j] = base + en_tail + star
            break
    return tr_lines


CURRENT_LANG = ""
MARKUP_REVIEW = []          # rows for run-logs/bold_markup_review.csv
AGREE_MIN = 0.60            # Jaccard over bold WORDS below which we speak up


def _show_master_bold(ly):
    """The EN master layer with its bold spans marked, for a human reviewer."""
    text = ly.get("text") or ""
    mask = _master_mask(text, ly.get("runs") or [])
    out, i = "", 0
    while i < len(text):
        if mask[i] is True:
            j = i
            while j < len(mask) and mask[j] is True:
                j += 1
            out += MARK + text[i:j] + MARK
            i = j
        else:
            out += text[i]
            i += 1
    return out.replace("\x03", " | ")


def _audit(ly, marked):
    """Hold our OWN emphasis to the standard we hold the translator's.

    The checks were written to judge hand-applied markup; running them back
    over what the EN-derived rule produced is free, and it is the only way
    this side can observe its own failures.  It found two on the first run:
    the literal pass splitting a word into three runs, and the proportional
    pass collapsing a scattered-emphasis line to entirely bold.
    """
    v = validate_markup(ly, marked)
    if v is not None and not v["ok"]:
        _bstat("self-audit-fail")
        for r in v["reasons"]:
            _bstat("self-audit:" + re.sub(r"\(.*\)", "", r))
    return marked


# Faults in the MARKUP ITSELF, which belong to one paragraph and say nothing
# about any other.  The remaining reasons -- coverage against the master, run
# fragmentation -- are statements about the whole layer and cannot be judged
# a paragraph at a time.
GRAMMAR_FAULTS = frozenset(("unclosed-span", "stray-marker", "empty-span",
                            "mid-word-open", "mid-word-close"))


def paragraph_emphasis(ly, tr_lines, v):
    """Keep the paragraphs the translator marked correctly, EN-derive the rest.

    Thomas, 17 Aug: "the translation files have the correct paragraphs already
    ... we could do the markdown check per paragraph."

    Until now the check was all-or-nothing for a LAYER: one unclosed `**`
    anywhere and the translator's emphasis was discarded for every paragraph in
    it, falling back to what the EN master implies.  That throws away the one
    thing the master cannot know -- where the emphasised words land in this
    language's word order -- over a typo three lines away.  Across the six
    decks, 275 rejections per language, of which roughly 188 are a stray or
    unclosed marker: a local fault with a global punishment.

    So each paragraph is judged on its own grammar.  A paragraph whose markup
    parses keeps it; a paragraph whose markup is broken takes the EN-derived
    emphasis for that row alone.  Only the grammar checks are applied this way
    -- coverage and run-count compare against the master layer as a whole and
    have no meaning for a single row.

    Returns (marked lines, how many the translator kept).
    """
    base = v["clean_lines"]
    en_marked, _, _ = bold_markup(ly, base, record=False)
    out, kept = [], 0
    for i, line in enumerate(tr_lines):
        vi = validate_markup(ly, [line or ""])
        if (vi is not None and vi.get("marked_lines")
                and not (set(vi["reasons"]) & GRAMMAR_FAULTS)):
            out.append(vi["marked_lines"][0])
            kept += 1
            continue
        if i < len(en_marked):
            out.append(en_marked[i])
        elif i < len(base):
            out.append(base[i])
        else:
            out.append((line or "").replace(MARK, ""))
    return out, kept


def decide_emphasis(ly, tr_lines, comp):
    """Which emphasis reaches the workbook: the translator's, or the master's.

    Thomas's rule is that the approved EN video is the authority, and it stays
    the authority for the SHAPE of the emphasis -- how many phrases, how much
    of the line, whether the whole layer is bold.  What the master cannot know
    is where those words sit in another language's word order, and that is
    exactly what a human translator marking the cell does know.

    So neither wins unconditionally.  The translator's markup is preferred
    only if it survives checks built from the failure modes we have actually
    seen (a marker inside a word, a span that swallows a line the master only
    part-bolds, markers that never close).  When it fails, the EN-derived rule
    takes the line and the reason is logged.  When it passes but disagrees
    materially with what the master would have given, the translator wins --
    they know their word order -- and BOTH versions are written to the review
    CSV so a human can sample them.
    """
    v = validate_markup(ly, tr_lines)
    if v is None:
        marked, _, _ = bold_markup(ly, tr_lines)
        return _audit(ly, marked)
    base_lines = v["clean_lines"]
    en_marked, _, _ = bold_markup(ly, base_lines, record=False)
    en_rule = _weakest(list(_RULES_SEEN))
    row = [CURRENT_LANG, comp, ly["key"], _show_master_bold(ly),
           " ⏎ ".join(t or "" for t in tr_lines),
           " ⏎ ".join(en_marked), en_rule]
    if not v["ok"]:
        # A broken marker is a fault in ONE paragraph.  Before discarding the
        # translator's emphasis for the whole layer, keep the paragraphs whose
        # markup does parse and EN-derive only the ones that do not.
        if set(v["reasons"]) & GRAMMAR_FAULTS:
            marked, kept = paragraph_emphasis(ly, tr_lines, v)
            if kept:
                _bstat("deck-markup-per-paragraph")
                for r in v["reasons"]:
                    _bstat("repaired:" + r)
                MARKUP_REVIEW.append(
                    ["PER-PARAGRAPH -- translator kept on %d of %d row(s)"
                     % (kept, len(tr_lines)), ";".join(v["reasons"])] + row)
                return _audit(ly, marked)
        _bstat("deck-markup-rejected")
        for r in v["reasons"]:
            _bstat("reject:" + r)
        MARKUP_REVIEW.append(["REJECTED -> EN-derived", ";".join(v["reasons"])]
                             + row)
        marked, _, _ = bold_markup(ly, base_lines)
        return _audit(ly, marked)
    _bstat("deck-markup-accepted")
    a, b = _bold_words(v["marked_lines"]), _bold_words(en_marked)
    union = a | b
    jac = (len(a & b) / float(len(union))) if union else 1.0
    # Where the EN answer is a structural FACT about the master rather than an
    # estimate, any difference is worth a human eye -- that is the case where
    # `... 2024 - BEVAT` (bold spilling one word past the separator) shows up,
    # and a word-overlap threshold is far too blunt to catch it.
    strict = en_rule in ("uniform-bold", "uniform-light", "whole-row",
                         "lead-clause")
    if (a != b) if strict else (jac < AGREE_MIN):
        _bstat("deck-markup-disagrees")
        MARKUP_REVIEW.append(["ACCEPTED but disagrees with EN",
                              "jaccard=%.2f" % jac] + row)
    else:
        _bstat("deck-markup-agrees")
    return v["marked_lines"]


def emit(ly, tr_lines, slug_of, units, rep, comp, note=""):
    # The masters draw their list arrows as U+27A1 (the EmojiOne glyph); the
    # translators type a plain U+2192.  Where the master layer itself uses
    # the emoji arrow, the translation's arrows become the same character so
    # the localized frame carries the exact glyph the EN design does.  Same
    # spirit as the dash and quote normalisation, and only ever applied when
    # the master is the evidence.
    if any("➡" in s for s in ly["seg_text"]):
        tr_lines = [t.replace("→", "➡") for t in tr_lines]
    tr_lines = match_master_tail(ly, tr_lines)
    tr_lines = match_master_case(ly, tr_lines)
    tr_lines = reflow_to_master(ly, tr_lines, rep, comp)
    tr_lines = match_master_rows(ly, tr_lines)
    marked = decide_emphasis(ly, tr_lines, comp)
    # v2 emit gate (17 Aug): whatever path assigned this text, the LAYER is
    # the last checkpoint -- a layer must not receive wildly more text than
    # its master carries.  The scrambled title took 79 characters against the
    # master's 12; honest expansion never reaches these ceilings (RU is the
    # widest at ~2.2x on short strings).  Flag, never block: review decides.
    en_len = len(" ".join(ly["seg_text"]))
    tr_len = len(" ".join(marked).replace(MARK, ""))
    ceil = 3.0 if CURRENT_LANG == "RU" else 2.6
    if en_len and tr_len > en_len * ceil and tr_len - en_len > 25:
        REVIEW_ROWS.append([CURRENT_LANG, comp, ly["key"],
                            "layer takes %d chars against the master's %d"
                            % (tr_len, en_len),
                            " ".join(ly["seg_text"])[:100],
                            " ".join(marked).replace(MARK, "")[:100]])
        rep.add("review_overflow", comp, ly["name"][:40],
                "%d vs %d chars" % (tr_len, en_len))
    text = (" %s " % BREAK).join(marked)
    EMITTED.append(text)          # for check_conserved's post-condition
    key = ly["key"]
    u = units.setdefault(key, {
        "id": key,
        "en": chr(1).join(ly["seg_text"]),
        "targets": [{"project": slug_of[ly["comp"]],
                     "layer": key,
                     "separators": ly.get("separators") or [13]}],
        "text": None,
    })
    u["text"] = text
    rep.add("matched" if not note else "matched_" + note.split(":")[0],
            comp, ly["name"][:40], note)


def main():
    global CURRENT_LANG
    global openpyxl
    import openpyxl
    langs = [a.upper() for a in sys.argv[1:]] or LANGS
    comps, slug_of = load_inventory()
    ch_index = build_ch_index(comps)
    text_index = build_text_index(comps, slug_of)
    os.makedirs(OUTDIR, exist_ok=True)
    all_products, slugs, all_units = set(), set(), {}
    all_inferred = []

    for lang in langs:
        CURRENT_LANG = lang
        ANCHORS.clear()             # the glossary is per-language
        units, rep = {}, Report()
        for folder, markers in PACKAGES:
            d = os.path.join(CLIENT, folder, "translations")
            if not os.path.isdir(d):
                continue
            hit = []
            for marker in markers:
                hit = [f for f in os.listdir(d)
                       if f.upper().startswith(lang + "_") and marker in f
                       and f.endswith(".xlsx") and not f.startswith("~$")]
                if hit:
                    break
            if not hit:
                print("  ! %s: no %s deck" % (lang, folder))
                continue
            # rich_text=True is what makes the translator's bold visible at
            # all; without it openpyxl hands back the plain string and the
            # emphasis is gone before any rule can weigh it.
            wb = openpyxl.load_workbook(os.path.join(d, hit[0]),
                                        data_only=True, rich_text=True)
            # v2 first pass: harvest the deck's own glossary before any cell
            # is placed, so a row early on the sheet can be re-cut on a
            # translation that only appears further down.
            for ws in wb.worksheets:
                flatten_rich_text(ws)
                collect_anchors(ws)
            for ws in wb.worksheets:
                shape = sheet_shape(ws)
                if shape == "wl":
                    import_wl(ws, comps, text_index, slug_of, lang, units, rep,
                              all_products)
                elif shape == "section":
                    import_section(ws, comps, ch_index, text_index, slug_of,
                                   lang, units, rep, all_products)
                else:
                    import_ch(ws, comps, ch_index, text_index, slug_of, lang,
                              units, rep, all_products)

        for u in units.values():
            slugs.add(u["targets"][0]["project"])

        csv_path = os.path.join(OUTDIR, "%s.csv" % lang)
        with io.open(csv_path, "w", encoding="utf-8-sig", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["id", "comp", "english", "translation (%s)" % lang])
            for key in sorted(units):
                u = units[key]
                w.writerow([u["id"], key.split("::")[0],
                            u["en"].replace(chr(1), " %s " % BREAK), u["text"]])

        # The manifest describes WHERE text goes, which is the same for every
        # language, so it is the union over all of them.  Writing it inside
        # this loop made the last language processed silently shrink the
        # others: importing RU after NL left NL with RU's (smaller) unit set.
        for key, u in units.items():
            all_units.setdefault(key, {"id": u["id"], "targets": u["targets"]})

        rpath = os.path.join(OUTDIR, "_import_%s.txt" % lang)
        with io.open(rpath, "w", encoding="utf-8") as fh:
            fh.write("\n".join(rep.rows) + "\n")
        upath = os.path.join(OUTDIR, "_unmatched_%s.csv" % lang)
        with io.open(upath, "w", encoding="utf-8-sig", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["comp", "deck english (full)",
                        "deck translation (full)"])
            for row in rep.unmatched:
                w.writerow(row)
        for row in rep.inferred:
            all_inferred.append((lang,) + tuple(row))
        print("%-3s layers=%-5d %s" % (
            lang, len(units),
            "  ".join("%s=%d" % (k, v) for k, v in sorted(rep.counts.items())
                      if v)))

    json.dump({"source_projects": sorted(slugs),
               "units": list(all_units.values())},
              open(os.path.join(OUTDIR, "_manifest.json"), "w",
                   encoding="utf-8"), indent=1)
    print("manifest: %d units across %d projects" % (len(all_units), len(slugs)))

    # Which rule decided each layer's emphasis.  `proportional` and
    # `lead-in-no-separator` are the only estimates in there; everything else
    # is a structural fact about the EN master, so this line is the honest
    # answer to "how much of the bold is guessed".
    # Count only the per-row RULE decisions here.  Everything else in
    # BOLD_STATS -- `reject:*`, `self-audit:*`, the separator diagnostic --
    # annotates rows already counted, and adding them inflates the answer to
    # the one question this line exists to answer: how much of the emphasis
    # is a fact about the master and how much is an estimate.
    ESTIMATE = ("proportional", "lead-in-no-separator")
    struct = sum(v for k, v in BOLD_STATS.items()
                 if k in RULE_RANK and k not in ESTIMATE
                 and k != "mixed-no-row-correspondence")
    struct += BOLD_STATS.get("deck-markup-accepted", 0)
    guess = sum(BOLD_STATS.get(k, 0) for k in ESTIMATE)
    print("emphasis rules: %s | structural=%d estimated=%d"
          % ("  ".join("%s=%d" % kv for kv in sorted(BOLD_STATS.items())),
             struct, guess))
    print("translator markup: accepted=%d (agrees=%d disagrees=%d) rejected=%d"
          % (BOLD_STATS.get("deck-markup-accepted", 0),
             BOLD_STATS.get("deck-markup-agrees", 0),
             BOLD_STATS.get("deck-markup-disagrees", 0),
             BOLD_STATS.get("deck-markup-rejected", 0)))
    json.dump(BOLD_STATS, io.open(os.path.join(BASE, "run-logs",
                                               "bold_rule_stats.json"),
                                  "w", encoding="utf-8"), indent=1)

    rpath = os.path.join(BASE, "run-logs", "bold_markup_review.csv")
    with io.open(rpath, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["verdict", "detail", "lang", "comp", "layer",
                    "EN master (bold marked)", "deck translation (as sent)",
                    "EN-derived alternative", "EN rule"])
        for row in MARKUP_REVIEW:
            w.writerow(row)
    print("markup review: %d rows -> %s"
          % (len(MARKUP_REVIEW), os.path.relpath(rpath, BASE)))

    # Pass E is the only place we write copy the deck and the master do not
    # literally agree on, so it reports itself in full, every run.
    lpath = os.path.join(BASE, "run-logs", "copy_lost.csv")
    with io.open(lpath, "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["lang", "comp", "words_lost", "missing", "client_wrote"])
        for row in LOST_ROWS:
            w.writerow(row)
    print("copy lost: %d frame-language(s) -> %s"
          % (len(LOST_ROWS), os.path.relpath(lpath, BASE)))

    # v2: everything the gates could not verify, one row per suspicion.  This
    # list is the whole point of the rewrite -- a pairing is either verified
    # arithmetic or it is in front of a human.  Frames named here must not
    # reach Wolf until their rows are resolved.
    vpath = os.path.join(BASE, "run-logs", "import_review.csv")
    with io.open(vpath, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["lang", "comp", "where", "why",
                    "english", "translation as imported"])
        for row in REVIEW_ROWS:
            w.writerow(row)
    print("import review: %d row(s), %d comp-language(s) -> %s"
          % (len(REVIEW_ROWS), len({(r[0], r[1]) for r in REVIEW_ROWS}),
             os.path.relpath(vpath, BASE)))

    ipath = os.path.join(BASE, "run-logs", "inferred_bindings.csv")
    os.makedirs(os.path.dirname(ipath), exist_ok=True)
    with io.open(ipath, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["lang", "comp", "layer", "unit id",
                    "layer english (STALE, hidden behind outlines)",
                    "deck english (current)", "translation applied"])
        for row in all_inferred:
            w.writerow(row)
    print("inferred bindings: %d rows (%d comp-langs) -> %s"
          % (len(all_inferred), len({(r[0], r[1]) for r in all_inferred}),
             os.path.relpath(ipath, BASE)))

    # R2 is a safety rule, so this list may grow but must never shrink on a
    # deck re-issue.  The 13 Aug Champion deck heads its Coolants block with
    # a Dropbox link instead of a product name, and regenerating from that
    # sheet alone would have dropped `COOLANT EVO LL -36 C` from the
    # never-break list without anything reporting it.
    pn_path = os.path.join(CLIENT, "product-names.txt")
    keep = set(all_products)
    if os.path.exists(pn_path):
        with io.open(pn_path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line and not line.startswith("#"):
                    keep.add(line)
    with io.open(pn_path, "w", encoding="utf-8") as fh:
        fh.write("# Product names that must never break (rule R2).\n")
        fh.write("# From the client's deck headers, UNIONED with the previous\n")
        fh.write("# list -- a re-issued deck may add names, never drop them.\n")
        for p in sorted(keep):
            fh.write(p + "\n")
    print("product names: %d (%d in this drop) -> client/product-names.txt"
          % (len(keep), len(all_products)))


def _fake_layer(text, bold_spans, seg_texts=None):
    """A minimal inventory layer, for the self-test."""
    segs, pos = [], 0
    for i, t in enumerate(seg_texts or [text]):
        segs.append({"i": i, "text": t, "start": pos, "end": pos + len(t)})
        pos += len(t) + 1
    runs, at = [], 0
    for s, e in bold_spans:
        if s > at:
            runs.append({"start": at, "end": s, "font": "Geogrotesque-Rg"})
        runs.append({"start": s, "end": e, "font": "Geogrotesque-SmBd"})
        at = e
    if at < len(text):
        runs.append({"start": at, "end": len(text), "font": "Geogrotesque-Rg"})
    return {"key": "T::0::probe", "comp": "T", "name": "probe", "text": text,
            "segments": segs, "runs": runs, "separators": [13]}


def selftest():
    """Doctests, then the validator against the failures we have really seen."""
    import doctest
    fail, ran = doctest.testmod(verbose=False)
    ok = ran - fail
    checks = []

    def check(name, got, want):
        checks.append((name, got == want, got, want))

    # --- the observed defects must be REJECTED
    ly = _fake_layer("FULLY COMPLIANT WITH EU 2024 LEGISLATION - borate free",
                     [(0, 42)])
    v = validate_markup(ly, ["**VOLDOET VOLLEDIG AAN DE EU-WETGEVING 2024 - "
                             "BEVAT** GEEN BORAAT"])
    check("spill past the separator still parses", v["ok"], True)
    v = validate_markup(ly, ["ONS HELE ASSORTIMENT VOLDOET** AAN DE "
                             "REGELGEVING**"])
    check("two end-of-word markers, no opener", v["ok"], False)
    check("...and the markers never reach the screen",
          MARK in v["clean_lines"][0], False)
    v = validate_markup(ly, ["**HOOFDME**NU TE GAAN"])
    check("marker inside a word", "mid-word-close" in v["reasons"], True)
    v = validate_markup(ly, ["**PER CIRCUITI DI **RAFFREDDAMENTO"])
    check("stray marker rejected", v["ok"], False)
    check("stray marker text is clean",
          v["clean_lines"], ["PER CIRCUITI DI RAFFREDDAMENTO"])
    v = validate_markup(ly, ["**ALLES IS VET GEZET EN DAT KLOPT NIET HIER**"])
    check("bold swallows a partly-bold master",
          "bold-swallows-whole-string" in v["reasons"], True)

    # --- footnotes are not markup, WHEN THE MASTER SHOWS ONE TOO
    foot = _fake_layer("THE BEST OF BOTH WORLDS COMBINED PSi-OAT**", [])
    check("footnote cell carries no markup",
          validate_markup(foot, ["HET BESTE VAN BEIDE WERELDEN PSi-OAT**"]),
          None)
    check("footnote survives the round trip",
          parse_markup("PSi-OAT** and OAT*")[0], "PSi-OAT** and OAT*")
    ly2 = _fake_layer("THE BEST OF BOTH WORLDS COMBINED", [])
    check("the same trailing markers WITHOUT a master footnote are stray",
          validate_markup(ly2, ["HET BESTE VAN BEIDE PSi-OAT**"])["reasons"],
          ["stray-marker"])

    # --- a master with no bold must not gain any
    check("master has no bold",
          "master-has-no-bold" in
          validate_markup(ly2, ["**HET BESTE** VAN BEIDE"])["reasons"], True)

    # --- good markup is ACCEPTED
    ly3 = _fake_layer("borates above 0.3% and 2-EHA compounds are banned",
                      [(0, 18), (23, 28)])
    v = validate_markup(ly3, ["**EEN BORAATGEHALTE BOVEN 0,3%** EN "
                              "**2-EHA**-VERBINDINGEN ZIJN VERBODEN"])
    check("clean markup accepted", (v["ok"], v["reasons"]), (True, []))
    check("literal sub-word span allowed",
          parse_markup("**2-EHA**-VERBINDINGEN")[1], [(0, 5)])

    # --- an all-bold master wants an all-bold translation
    ly4 = _fake_layer("KEY BENEFITS", [(0, 12)])
    check("all-bold master, partial deck bold",
          "master-all-bold-translation-partial" in
          validate_markup(ly4, ["**BELANGRIJKSTE** VOORDELEN"])["reasons"],
          True)
    check("all-bold master, all-bold deck",
          validate_markup(ly4, ["**BELANGRIJKSTE VOORDELEN**"])["ok"], True)

    # --- disagreement is measured over words, not characters
    check("word sets differ",
          _bold_words(["**A B** C"]) != _bold_words(["A **B C**"]), True)
    check("word sets agree", _bold_words(["**A B** C"]), {0, 1})

    # --- EN-derived fallback still produces emphasis for a rejected cell
    marked = decide_emphasis(ly3, ["**PER CIRCUITI DI **RAFFREDDAMENTO"], "T")
    check("rejected cell still gets EN-derived bold",
          "**" in " ".join(marked), True)
    check("rejected cell keeps its words",
          "RAFFREDDAMENTO" in parse_markup(" ".join(marked))[0], True)

    passed = sum(1 for c in checks if c[1])
    for name, good, got, want in checks:
        if not good:
            print("  FAIL %-46s got %r want %r" % (name, got, want))
    print("doctests: %d run, %d failed; checks: %d/%d passed"
          % (ran, fail, passed, len(checks)))
    return 0 if (fail == 0 and passed == len(checks)) else 1


if __name__ == "__main__":
    if sys.argv[1:2] == ["--selftest"]:
        sys.exit(selftest())
    main()
