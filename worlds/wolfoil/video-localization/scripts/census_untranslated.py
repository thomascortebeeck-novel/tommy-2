#!/usr/bin/env python3
"""Source-side census: which text will still render in ENGLISH, per comp x language.

Wolf Oil's headline requirement is "no English anymore in the videos", and their
Spanish review said some copy was still English "while translation is provided in
the file (I checked)".  This script answers that mechanically, from the data --
not from pixels -- so it also covers comps that were never rendered.

THE MECHANISM (why a layer renders English)
-------------------------------------------
`ae_apply_workbook.jsx` only ever changes a text layer that has an entry in the
apply file `ae-work/apply/<project>_<LANG>.txt`.  Everything else keeps the
English the master shipped with.  An apply entry exists for a layer only when
ALL of these hold (see scripts/make_apply.py:413-446):

  1. the layer key `comp::index::name` is a target of a unit in
     `workbooks-client/_manifest.json` (i.e. the importer matched a deck line
     to it),
  2. that unit id has a non-empty `translation (<LANG>)` cell in
     `workbooks-client/<LANG>.csv`,
  3. the layer is not a bare product name (rule R2 -- deliberately kept),
  4. run building succeeded.

So: **layer with no apply entry == layer that renders English.**  This script
enumerates every text layer reachable from every deliverable comp, subtracts the
layers that have an apply entry, and classifies the remainder.

CLASSES
-------
TRANSLATED         apply entry present and its TEXT differs from the English SRC.
ENGLISH-NO-ENTRY   will render English.  `why` sub-classifies:
                     recoverable-deck / recoverable-unmatched
                                         a translation for this English exists in
                                         the client's deck (or in our own
                                         _unmatched_<LANG>.csv) -- our matcher
                                         lost it, we can fix it ourselves;
                     recoverable-*-fuzzy the deck carries the line with a typo or
                                         one word of drift ("OW-40" for "0W-40",
                                         "DECARBONOSATION") -- still ours to fix,
                                         emphatically not a client ask;
                     recoverable-stale-apply
                                         the apply file addresses a comp name the
                                         current project no longer uses (a
                                         designer rename) -- rebuild the apply;
                     client-ask          the English text has no translation
                                         anywhere in the deck -- a genuine ask;
                     deliberate-product-name
                                         rule R2, brand/product name kept as
                                         designed;
                     deliberate-code-or-data
                                         approval strings, spec codes and demo
                                         data (VIN, plate) -- never translated;
                     applied-identical-to-EN
                                         an entry exists but the applied text
                                         equals the English (deck handed back
                                         English) -- renders English anyway.
NOT-TEXT           the lettering is vector artwork (mask/outline layers) with no
                   editable text layer -- the outline-heading class.  Counted per
                   comp from inventory/_outline_census_*.json +
                   inventory/_disabled_targets_*.json.
EMPTY/IRRELEVANT   layer disabled in the master, or no visible copy (blank text,
                   or no letters at all).

OUTPUTS
-------
  run-logs/untranslated_census.json      full census, keyed "<comp>|<LANG>"
  run-logs/untranslated_actionable.csv   the recoverable subset (the fix list),
                                         sorted by product then comp

USAGE
-----
  python scripts/census_untranslated.py                  # all six languages
  python scripts/census_untranslated.py --langs ES       # one language
  python scripts/census_untranslated.py --no-deck        # skip the .xlsx read
"""
import argparse
import collections
import csv
import difflib
import io
import json
import os
import re
import sys
import unicodedata

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INV = os.path.join(BASE, "inventory")
WBDIR = os.path.join(BASE, "workbooks-client")
APPLY = os.path.join(BASE, "ae-work", "apply")
CLIENT = os.path.join(BASE, "client")
RUNLOGS = os.path.join(BASE, "run-logs")
TRACKER = os.path.join(BASE, "CH_VIDEO_TRACKER.csv")

LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]

# same ranking as import_client_copy.PROJECT_PREF -- each comp is claimed by
# exactly one project, and that is the project whose apply file governs it.
PROJECT_PREF = [
    "WL_360Tree_Connect_pillar",
    "CH_360Tree_Connect_pillar",
    "CH_e_pulse",
    "WL_Connect_pillar",
    "CH_Product_Coolant_Gear",
    "CH_Product_Pro_Racing",
    "CH_Product_Engine_oil_HD",
    "CH_Product_OEM_Specific",
    "CH_Product_Motion_graphics",
]

# make_jobs.py's deliverable test, reproduced so this census does not depend on
# a job file that only ever holds the wave being rendered.
NOT_DELIVERABLE = re.compile(r"REVIEWCOMP|^header-|_TEST$|\bOLD\b|\bCOPY\b|WIP", re.I)
FRAME_NAMED = re.compile(r"_\d+(-[A-Za-z0-9&+ ]+)?$")

DASHES = {c: "-" for c in "‐‑‒–—―−"}
QUOTES = {c: "'" for c in "‘’‛′"}
QUOTES.update({c: '"' for c in "“”„″"})
PUNCT_RE = re.compile(r"[^\w\s]", re.UNICODE)
# the decks join a heading to its body with a spaced dash and a label to its
# value with a colon (import_client_copy.SEP_SPLIT)
SEP_SPLIT = re.compile(r"(\s+[—–-]\s+|(?<=\S)[:.]\s+)")
LETTER_RE = re.compile(r"[^\W\d_]", re.UNICODE)


def norm(s):
    if s is None:
        return ""
    s = unicodedata.normalize("NFKC", str(s))
    s = "".join(DASHES.get(c, QUOTES.get(c, c)) for c in s)
    s = s.replace(" ", " ").replace("⏎", " ").replace("\x03", " ")
    s = re.sub(r"\s+", " ", s)
    return s.strip().casefold()


def mnorm(s):
    """norm() minus punctuation -- 'are these the same WORDS?'"""
    return re.sub(r"\s+", " ", PUNCT_RE.sub(" ", norm(s))).strip()


def flatten(text):
    return re.sub(r"[\s\r\n\x03]+", " ", text or "").strip().upper()


def has_letters(s):
    return bool(LETTER_RE.search(s or ""))


# --------------------------------------------------------------------------
# inventory
# --------------------------------------------------------------------------
def _rank(slug):
    return PROJECT_PREF.index(slug) if slug in PROJECT_PREF else len(PROJECT_PREF)


def load_inventory():
    """comp -> [layers], comp -> owning project, plus the root roll-up.

    Mirrors import_client_copy.load_inventory: a frame's text is not only its
    own layers -- list bullets live in precomps the frame merely references, so
    every layer is also filed under each root comp that uses it.
    """
    by_slug, roots = {}, {}
    for fn in sorted(os.listdir(INV)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        d = json.load(open(os.path.join(INV, fn), encoding="utf-8"))
        for c in d["comps"]:
            if c.get("is_root"):
                roots.setdefault(c["name"], set()).add(d["slug"])
        for ly in d["layers"]:
            ly["_slug"] = d["slug"]
            by_slug.setdefault(ly["comp"], {}).setdefault(d["slug"], []).append(ly)

    comps, slug_of = {}, {}
    for comp, per in by_slug.items():
        slug = sorted(per, key=_rank)[0]
        comps[comp] = list(per[slug])
        slug_of[comp] = slug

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
    return comps, slug_of, roots


# --------------------------------------------------------------------------
# deliverable scope
# --------------------------------------------------------------------------
def tracker_frames(known):
    """The 147 Champion frames of the client's own Dropbox export set.

    The tracker stores path-safe comp names (make_delivery sanitises `C2/C3`
    to `C2_C3`), so map back onto the real composition name where the
    sanitised one does not exist.
    """
    out = {}
    if not os.path.exists(TRACKER):
        return out
    with io.open(TRACKER, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            comp = (row.get("Frame (EN comp)") or "").strip()
            if not comp:
                continue
            if comp not in known and "C2_C3" in comp:
                alt = comp.replace("C2_C3", "C2/C3")
                if alt in known:
                    comp = alt
            out[comp] = (row.get("Product") or "").strip()
    return out


def wl_product(comp):
    m = re.match(r"WL_AMF26_360Tree_HOME-([A-Z+&]+)-([A-Z+&]+)_(.+?)_\d+$", comp)
    if m:
        return "WL %s / %s" % (m.group(1), m.group(3))
    return "WL other"


def deliverable_comps(comps, roots):
    """comp -> product label.  Champion from the tracker, Wolf from the rule."""
    scope = dict(tracker_frames(set(comps) | set(roots)))
    for comp, slugs in roots.items():
        if comp in scope:
            continue
        if not comp.startswith("WL_"):
            continue
        if NOT_DELIVERABLE.search(comp) or not FRAME_NAMED.search(comp):
            continue
        scope[comp] = wl_product(comp)
    return scope


# --------------------------------------------------------------------------
# apply files
# --------------------------------------------------------------------------
def unesc(s):
    return re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m.group(1), 16)), s)


def stale_apply(applied, comps):
    """Apply entries aimed at (comp,index) pairs the current inventory lacks.

    This is how a whole product can silently revert to English without anything
    failing: on 13 Aug the designer's re-sent build RENAMED ten comps
    (`EN_CH_OEM SPECIFIC 80W90_*` -> `EN_CH_PRO MTF 80W90_*`, see
    scripts/ae_inventory_config.txt), the inventory was re-run, and the apply
    files -- built the evening before -- still address the old names.
    `ae_apply_workbook.jsx` looks layers up by comp name, finds nothing, and
    reports no error.
    """
    live = {(ly["comp"], ly["index"]) for lys in comps.values() for ly in lys}
    out = collections.defaultdict(list)
    for (slug, comp, idx) in applied:
        if (comp, idx) not in live:
            out[comp].append(idx)
    return {k: sorted(v) for k, v in out.items()}


CODE_TOK = re.compile(r"[A-Za-z]*\d[A-Za-z0-9]*")


def code_tokens(comp):
    """Product code tokens in a comp name, minus the trailing frame number."""
    stem = re.sub(r"_\d+(-[A-Za-z0-9&+ ]+)?$", "", comp or "")
    return {t.upper() for t in CODE_TOK.findall(stem) if len(t) >= 4}


def load_apply(lang):
    """(project, comp, index) -> {'text':..., 'src':...} from every apply file."""
    out = {}
    if not os.path.isdir(APPLY):
        return out
    for fn in sorted(os.listdir(APPLY)):
        if not fn.endswith("_%s.txt" % lang):
            continue
        slug = fn[: -len("_%s.txt" % lang)]
        cur = None
        for raw in io.open(os.path.join(APPLY, fn), encoding="utf-8"):
            line = raw.rstrip("\n")
            if line.startswith("LAYER|"):
                _, comp, idx, name = line.split("|", 3)
                cur = (slug, unesc(comp), int(idx))
                out[cur] = {"text": "", "src": "", "name": unesc(name)}
            elif cur and line.startswith("TEXT|"):
                out[cur]["text"] = unesc(line[5:])
            elif cur and line.startswith("SRC|"):
                out[cur]["src"] = unesc(line[4:])
            elif line == "ENDLAYER":
                cur = None
    return out


# --------------------------------------------------------------------------
# translations available to us
# --------------------------------------------------------------------------
def load_workbook(lang):
    """unit id -> translation cell (non-empty only), as make_apply reads it."""
    out = {}
    p = os.path.join(WBDIR, "%s.csv" % lang)
    if not os.path.exists(p):
        return out
    with io.open(p, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            t = (row.get("translation (%s)" % lang) or "").strip()
            if t:
                out[row["id"]] = t
    return out


def load_unmatched(lang):
    """[(comp, deck english, deck translation)] -- deck lines we never applied."""
    out = []
    p = os.path.join(WBDIR, "_unmatched_%s.csv" % lang)
    if not os.path.exists(p):
        return out
    with io.open(p, encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            en = (row.get("deck english (full)") or "").strip()
            tr = (row.get("deck translation (full)") or "").strip()
            if en:
                out.append((row.get("comp", ""), en, tr))
    return out


DECK_DIRS = [
    os.path.join(CLIENT, "CH_product_display", "translations"),
    os.path.join(CLIENT, "WL_connect_pillar", "translations"),
]
PROD_RE = re.compile(r"^(.*?)\s*\(\s*(\d{4,6})\s*\)\s*$")


def deck_rows(lang):
    """Every (label, english line, translation line) in the client's own decks.

    Deliberately independent of import_client_copy's matcher: the question here
    is only "does a translation for this English exist in the file the client
    sent", which is exactly what the client asserted in their ES review.
    """
    try:
        import openpyxl
    except ImportError:
        sys.stderr.write("openpyxl missing -- deck evidence unavailable\n")
        return []
    rows = []
    for d in DECK_DIRS:
        if not os.path.isdir(d):
            continue
        for fn in sorted(os.listdir(d)):
            if not fn.endswith(".xlsx") or not fn.upper().startswith(lang + "_"):
                continue
            wb = openpyxl.load_workbook(os.path.join(d, fn), data_only=True)
            for ws in wb.worksheets:
                shape = _shape(ws)
                rows += (_deck_ch(ws) if shape == "ch"
                         else _deck_section(ws) if shape == "section"
                         else _deck_wl(ws))
            wb.close()
    return rows


def _shape(ws):
    """Which deck shape, read from the sheet (three exist -- see the importer).

    `_deck_wl` only ever reads columns A/B/C, so calling it on the 13 Aug
    Champion re-issue -- whose sheets carry TWO product blocks side by side --
    would silently drop every second product and report its copy to the client
    as missing.  The shape test has to come before the reader.
    """
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        for c in row:
            if c.value and str(c.value).strip() == "Frame #":
                return "ch"
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        for c in row:
            if c.value and str(c.value).strip().lower() == "section":
                return "section"
    return "wl"


def _deck_section(ws):
    """13 Aug Champion shape: `Section | New Copy 2026 | Translation` blocks,
    the Section column holding our composition name verbatim."""
    header, blocks = None, []
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        cols = [c.column for c in row
                if c.value and str(c.value).strip().lower() == "section"]
        if cols:
            header, blocks = row[0].row, cols
            break
    if header is None:
        return []
    bounds = sorted(blocks) + [ws.max_column + 1]
    out = []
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
        comp = ""
        for r in range(header + 1, ws.max_row + 1):
            a = ws.cell(row=r, column=col).value
            if a and str(a).strip():
                comp = str(a).strip()
            en_lines = _cell_lines(ws.cell(row=r, column=en_col).value)
            tr_lines = _cell_lines(ws.cell(row=r, column=tr_col).value)
            if not en_lines:
                continue
            if not tr_lines:
                for en in en_lines:
                    out.append((comp, en, ""))
            elif len(en_lines) == len(tr_lines):
                for en, tr in zip(en_lines, tr_lines):
                    out.append((comp, en, tr))
            else:
                blob = " ".join(tr_lines)
                for en in en_lines:
                    out.append((comp, en, blob))
    return out


def _cell_lines(v):
    if v is None:
        return []
    s = str(v).replace("\r\n", "\n").replace("\r", "\n")
    return [ln.strip() for ln in s.split("\n") if ln.strip()]


def _deck_ch(ws):
    header, blocks = None, []
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 6)):
        vals = [(c.column, c.value) for c in row if c.value]
        if any(str(v).strip() == "Frame #" for _, v in vals):
            header = row[0].row
            blocks = [col for col, v in vals if str(v).strip() == "Frame #"]
            break
    if header is None:
        return []
    names = {}
    for col in blocks:
        for r in range(1, header):
            v = ws.cell(row=r, column=col).value
            if v and str(v).strip():
                m = PROD_RE.match(str(v).strip())
                names[col] = (m.group(1) if m else str(v).strip()).strip()
                break
    bounds = sorted(blocks) + [ws.max_column + 1]
    out = []
    for col in blocks:
        product = names.get(col)
        if not product:
            continue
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
            en_lines = _cell_lines(ws.cell(row=r, column=en_col).value)
            tr_lines = _cell_lines(ws.cell(row=r, column=tr_col).value)
            label = "%s frame %s" % (product, str(frame).strip())
            if not tr_lines:
                for en in en_lines:
                    out.append((label, en, ""))
                continue
            if len(en_lines) == len(tr_lines):
                for en, tr in zip(en_lines, tr_lines):
                    out.append((label, en, tr))
            else:
                blob = " ".join(tr_lines)
                for en in en_lines:
                    out.append((label, en, blob))
    return out


def _deck_wl(ws):
    out, comp = [], ""
    for row in ws.iter_rows(min_row=1):
        a = row[0].value if len(row) > 0 else None
        en = row[1].value if len(row) > 1 else None
        tr = row[2].value if len(row) > 2 else None
        if a and str(a).strip() and not en:
            comp = str(a).strip()
            continue
        if a and str(a).strip():
            comp = str(a).strip()
        en_lines, tr_lines = _cell_lines(en), _cell_lines(tr)
        if not en_lines:
            continue
        if len(en_lines) == len(tr_lines):
            for e, t in zip(en_lines, tr_lines):
                out.append((comp, e, t))
        else:
            blob = " ".join(tr_lines)
            for e in en_lines:
                out.append((comp, e, blob))
    return out


class Deck(object):
    """Lookup: does a translation for this English text exist in the file?

    Three tests, in the same spirit as the importer: whole line, the line's
    strong-separator parts (a heading joined to its body by an em dash), and
    containment (one deck line covers several layers).  A hit only counts when
    the deck row actually carries a non-empty translation.
    """

    def __init__(self, rows, unmatched):
        self.exact = {}
        self.rows = []
        # unmatched first: it is the same copy, but knowing the importer saw
        # the line and dropped it is the stronger evidence that the gap is ours
        for comp, en, tr in unmatched:
            self._add(comp, en, tr, "unmatched")
        for label, en, tr in rows:
            self._add(label, en, tr, "deck")

    def _add(self, label, en, tr, src):
        if not (tr or "").strip():
            return
        rec = (label, en, tr, src)
        self.rows.append(rec)
        k = mnorm(en)
        if k:
            self.exact.setdefault(k, rec)
        for part in SEP_SPLIT.split(en):
            pk = mnorm(part)
            if pk and len(pk) >= 5:
                self.exact.setdefault(pk, rec)

    def find(self, text):
        """-> (source, deck english, deck translation) or None.

        Three tests, because deck lines and layers do not divide the copy the
        same way (that mismatch is the whole difficulty of this programme):
        equality, layer inside a deck line (one line covers several layers),
        and deck line inside the layer (one layer holds several lines).
        """
        k = mnorm(text)
        if not k or len(k) < 3:
            return None
        hit = self.exact.get(k)
        if hit:
            return (hit[3], hit[1], hit[2])
        if len(k) >= 10:
            pad = " " + k + " "
            for label, en, tr, src in self.rows:
                ek = mnorm(en)
                if len(ek) < 6:
                    continue
                if len(ek) > len(k):
                    if (" " + ek + " ").find(pad) >= 0:
                        return (src, en, tr)
                elif len(ek) >= 10 and pad.find(" " + ek + " ") >= 0:
                    return (src, en, tr)
        # Near-miss last resort.  The deck and the master drift by a word or a
        # typo -- "0g CO2" vs "0g of CO2", and a deck that types the Champion
        # viscosity as "OW-40" with a letter O.  Those are our matching problem,
        # not a missing translation, and calling them client asks would send
        # Wolf Oil a list of copy they have already translated.
        if len(k) >= 20:
            best, hit = 0.0, None
            for label, en, tr, src in self.rows:
                for cand in self.keys_of(en):
                    if not (0.75 <= len(cand) / float(len(k)) <= 1.34):
                        continue
                    r = difflib.SequenceMatcher(None, k, cand).ratio()
                    if r > best:
                        best, hit = r, (src + "-fuzzy", en, tr)
            if best >= 0.88:
                return hit
        return None

    def keys_of(self, en):
        out = [mnorm(en)]
        for part in SEP_SPLIT.split(en):
            pk = mnorm(part)
            if pk and len(pk) >= 10:
                out.append(pk)
        return out


# --------------------------------------------------------------------------
# vector-artwork lettering (NOT-TEXT)
# --------------------------------------------------------------------------
def load_outlines():
    """comp -> [outline layer names]; plus the disabled text twins per comp."""
    outlines = collections.defaultdict(list)
    for fn in sorted(os.listdir(INV)):
        if not fn.startswith("_outline_census_"):
            continue
        d = json.load(open(os.path.join(INV, fn), encoding="utf-8"))
        for o in d.get("outlines", []):
            outlines[o["comp"]].append(o["layer"])
    disabled = {}
    for fn in sorted(os.listdir(INV)):
        if not fn.startswith("_disabled_targets_"):
            continue
        d = json.load(open(os.path.join(INV, fn), encoding="utf-8"))
        for x in d.get("disabled", []):
            disabled[(x["comp"], x["index"])] = x["name"]
    return outlines, disabled


TITLE_SUB = re.compile(r"_(\d+)_title$", re.I)


def outline_roots(outlines, scope):
    """Attach each outline comp to the deliverable comps that show it.

    Two shapes: `<frame>_title` sits beside the real `<frame>`, and the shared
    `CH_E-PULSE_<n>_TITLE` precomp is used by every E-PULSE frame numbered <n>.
    """
    out = collections.defaultdict(list)
    for comp, layers in outlines.items():
        # the shared E-PULSE title precomp first: its name also ends in
        # `_<n>_TITLE`, so the per-frame rule below would swallow it and
        # resolve to a root ("CH_E-PULSE_6") that is not a deliverable
        m = re.match(r"^CH_E-PULSE_(\d+)_TITLE$", comp, re.I)
        if m:
            n = m.group(1)
            for cand in scope:
                if cand.startswith("EN_CH_E-PULSE") and cand.endswith("_" + n):
                    out[cand] += layers
            continue
        m = TITLE_SUB.search(comp)
        if m:
            root = comp[: m.start()] + "_" + m.group(1)
            if root in scope:
                out[root] += layers
            continue
        if comp in scope:
            out[comp] += layers
    return out


# --------------------------------------------------------------------------
# products
# --------------------------------------------------------------------------
def load_products():
    names = []
    p = os.path.join(CLIENT, "product-names.txt")
    if os.path.exists(p):
        for line in io.open(p, encoding="utf-8"):
            n = line.strip()
            if n and not n.startswith("#"):
                names.append(n)
    return set(re.sub(r"\s+", " ", n).strip().upper() for n in names)


def alnum(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


CH_PROD_RE = re.compile(r"^EN_CH_(.+?)_\d+(-[A-Za-z0-9&+ ]+)?$")


def comp_product_token(comp):
    """`EN_CH_PRO MTF 80W90_0` -> `PRO MTF 80W90`."""
    m = CH_PROD_RE.match(comp or "")
    return m.group(1) if m else ""


# Standards bodies and OEMs whose names appear inside approval strings.  A
# layer that is nothing but approvals ("MAN M3777", "API CK-4") is not copy --
# translating it would invalidate the claim.
CODE_WORDS = {
    "API", "ACEA", "MAN", "MB", "VW", "ZF", "JASO", "ILSAC", "SAE", "DEXOS",
    "GM", "BMW", "PSA", "FIAT", "FORD", "CAT", "CUMMINS", "DETROIT", "DEUTZ",
    "MTU", "DAF", "IVECO", "SCANIA", "VOLVO", "RENAULT", "MACK", "TE-ML",
    "LS", "GL", "OAT", "PSI", "HD", "EVO", "NF", "SN", "CK", "CJ", "SP",
}


def is_code_or_data(text):
    """Approval codes, spec strings and demo data -- never translated.

    Deliberately narrow, because a false positive here silently removes a real
    English string from the client's ask list.  A layer qualifies only when it
    reads as machine data rather than as a sentence: every alphabetic-only word
    is a known standards/OEM token, or at least half the words are numeric.
    """
    t = re.sub(r"[\s\r\n\x03]+", " ", text or "").strip()
    if not t or len(t.split()) > 8:
        return False
    toks = [x.strip(".,;:()[]*/") for x in t.split()]
    toks = [x for x in toks if x]
    if not toks:
        return False
    if any(x.lower() != x.upper() and not x.isupper() for x in toks):
        return False            # any lower-case word -> it is prose
    mixed = [x for x in toks if re.search(r"\d", x) and re.search(r"[A-Za-z]", x)]
    numeric = [x for x in toks if re.fullmatch(r"[\d.,%\-/]+", x)]
    alpha = [x for x in toks if x.isalpha()]
    if not (mixed or numeric):
        return False
    if alpha and not all(x.upper() in CODE_WORDS for x in alpha):
        # allow pure demo data (VIN, plate) where digits dominate
        if len(numeric) * 2 < len(toks):
            return False
    return True


# --------------------------------------------------------------------------
# the census
# --------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--langs", default=",".join(LANGS))
    ap.add_argument("--no-deck", action="store_true")
    ap.add_argument("--out", default=os.path.join(RUNLOGS, "untranslated_census.json"))
    ap.add_argument("--csv", default=os.path.join(RUNLOGS, "untranslated_actionable.csv"))
    args = ap.parse_args()
    langs = [x.strip().upper() for x in args.langs.split(",") if x.strip()]

    comps, slug_of, roots = load_inventory()
    scope = deliverable_comps(comps, roots)
    outlines, disabled = load_outlines()
    ol_roots = outline_roots(outlines, scope)
    products = load_products()

    by_comp_lang = {}
    totals = collections.Counter()
    per_lang = collections.defaultdict(collections.Counter)
    per_product = collections.defaultdict(collections.Counter)
    actionable = []
    missing_comps = sorted(c for c in scope if c not in comps)

    stale = {}
    for lang in langs:
        applied = load_apply(lang)
        wb = load_workbook(lang)
        unm = load_unmatched(lang)
        deck = Deck([] if args.no_deck else deck_rows(lang), unm)
        st = stale_apply(applied, comps)
        if st:
            stale[lang] = st
        # a deliverable comp is "orphaned by a rename" when it holds no apply
        # entry at all while a vanished comp with the same frame suffix does
        stale_suffix = {}
        for c in st:
            m = re.search(r"(_\d+(?:-[A-Za-z0-9&+ ]+)?)$", c)
            if m:
                stale_suffix.setdefault(m.group(1), []).append(c)

        for comp in sorted(scope):
            product = scope[comp]
            slug = slug_of.get(comp, "")
            entries = []
            m = re.search(r"(_\d+(?:-[A-Za-z0-9&+ ]+)?)$", comp)
            # a rename twin must share the frame number AND a product code
            # token ("80W90"); sharing only "_5" matches half the programme
            twins = [c for c in stale_suffix.get(m.group(1), [])
                     if c != comp and code_tokens(c) & code_tokens(comp)] if m else []
            orphan = bool(twins) and not any(
                k[1] == ly["comp"] for k in applied for ly in comps.get(comp, []))
            orphan_of = twins[0] if orphan else ""

            for name in ol_roots.get(comp, []):
                entries.append({
                    "layer": name,
                    "english": re.sub(r"\s*Outlines$", "", name).strip(),
                    "class": "NOT-TEXT",
                    "why": "lettering is vector artwork (mask layer), no text layer",
                    "translation_available_in": "n/a",
                })

            for ly in comps.get(comp, []):
                text = ly.get("text") or ""
                key = "%s[%s]" % (ly["comp"], ly["index"])
                rec = {"layer": key, "english": text.replace("\x03", " / ").replace("\r", " / ")}
                if not ly.get("enabled", True) or (ly["comp"], ly["index"]) in disabled:
                    rec.update({"class": "EMPTY/IRRELEVANT",
                                "why": "layer disabled in the master (does not render)",
                                "translation_available_in": "n/a"})
                    entries.append(rec)
                    continue
                if not text.strip() or not has_letters(text):
                    rec.update({"class": "EMPTY/IRRELEVANT",
                                "why": "no visible copy (blank or no letters)",
                                "translation_available_in": "n/a"})
                    entries.append(rec)
                    continue

                hit = (applied.get((slug_of.get(ly["comp"], slug), ly["comp"], ly["index"]))
                       or applied.get((ly["_slug"], ly["comp"], ly["index"])))
                if hit is None:
                    for (s, c, i), v in applied.items():
                        if c == ly["comp"] and i == ly["index"]:
                            hit = v
                            break
                if hit is not None:
                    if mnorm(hit["text"]) == mnorm(text):
                        rec.update({"class": "ENGLISH-NO-ENTRY",
                                    "why": "applied-identical-to-EN",
                                    "translation_available_in": "deck"})
                        entries.append(rec)
                        continue
                    rec.update({"class": "TRANSLATED", "why": "",
                                "translation_available_in": "deck"})
                    entries.append(rec)
                    continue

                why_del = None
                if flatten(text) in products:
                    why_del = "deliberate-product-name"
                else:
                    a = alnum(text)
                    tok = alnum(comp_product_token(ly["comp"]) or
                                comp_product_token(comp))
                    if len(a) >= 5 and tok and (a.startswith(tok) or
                                                tok.startswith(a)):
                        why_del = "deliberate-product-name"
                    elif any(len(a) >= 5 and (a.startswith(alnum(p)) or
                                              alnum(p).startswith(a))
                             for p in products):
                        why_del = "deliberate-product-name"
                    elif is_code_or_data(text):
                        why_del = "deliberate-code-or-data"
                if why_del:
                    rec.update({"class": "ENGLISH-NO-ENTRY", "why": why_del,
                                "translation_available_in": "n/a"})
                    entries.append(rec)
                    continue

                found = deck.find(text)
                if not found:
                    for seg in (ly.get("seg_text") or
                                [s["text"] for s in (ly.get("segments") or [])
                                 if isinstance(s, dict)]):
                        found = deck.find(seg)
                        if found:
                            break
                if found:
                    src, deck_en, deck_tr = found
                    why = ("recoverable-stale-apply" if orphan
                           else "recoverable-%s" % src)
                    note = ("apply file still targets the pre-rename comp '%s'"
                            % orphan_of) if orphan else ""
                    rec.update({"class": "ENGLISH-NO-ENTRY", "why": why,
                                "translation_available_in": src,
                                "deck_english": deck_en,
                                "deck_translation": deck_tr})
                    if note:
                        rec["note"] = note
                    actionable.append({
                        "product": product, "comp": comp, "lang": lang,
                        "layer": key, "english": rec["english"],
                        "deck_english": deck_en, "deck_translation": deck_tr,
                        "found_in": src, "project": slug, "note": note,
                    })
                else:
                    # a very short fragment can be a deck line that was split
                    # across layers, so the finder's miss is weaker evidence
                    frag = len(mnorm(text)) < 12
                    rec.update({"class": "ENGLISH-NO-ENTRY",
                                "why": "client-ask",
                                "confidence": "low-short-fragment" if frag
                                              else "high",
                                "translation_available_in": "none"})
                    if frag:
                        totals["client-ask-low-confidence"] += 1
                entries.append(rec)

            by_comp_lang["%s|%s" % (comp, lang)] = entries
            for e in entries:
                totals[e["class"]] += 1
                per_lang[lang][e["class"]] += 1
                per_product[product][e["class"]] += 1
                if e["class"] == "ENGLISH-NO-ENTRY":
                    totals["why:" + e["why"]] += 1
                    per_lang[lang]["why:" + e["why"]] += 1
                    per_product[product]["why:" + e["why"]] += 1

    out = {
        "generated_by": "scripts/census_untranslated.py",
        "langs": langs,
        "deliverable_comps": len(scope),
        "comps_not_in_inventory": missing_comps,
        "stale_apply_entries": stale,
        "by_comp_lang": by_comp_lang,
        "totals": dict(totals),
        "per_lang": {k: dict(v) for k, v in per_lang.items()},
        "per_product": {k: dict(v) for k, v in per_product.items()},
    }
    os.makedirs(RUNLOGS, exist_ok=True)
    with io.open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)

    actionable.sort(key=lambda r: (r["product"], r["comp"], r["lang"], r["layer"]))
    with io.open(args.csv, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["product", "comp", "lang", "layer",
                                           "english", "deck_english",
                                           "deck_translation", "found_in",
                                           "project", "note"])
        w.writeheader()
        for r in actionable:
            w.writerow(r)

    print("comps in scope: %d (%d have no inventory entry)"
          % (len(scope), len(missing_comps)))
    for k in sorted(totals):
        print("  %-52s %d" % (k, totals[k]))
    print("actionable rows: %d -> %s" % (len(actionable), args.csv))


if __name__ == "__main__":
    main()
