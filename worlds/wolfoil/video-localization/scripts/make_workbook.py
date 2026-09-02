#!/usr/bin/env python3
"""inventory/*.json -> workbooks/<LANG>.csv + workbooks/_manifest.json

One row per unique English text layer per brand.  The translator fills a single
column; the importer (ae_apply_workbook.jsx) expands each row back to every
layer it came from, so a phrase used in twenty videos is translated once and
lands identically in all twenty.

Two things travel inside the English cell, because both are decisions a
translator has to make and neither survives a separate column:

  **bold**  the words that are bold on screen.  Same convention the pilot used
            by hand, and the same one parseMarked() already understands on the
            After Effects side.
  U+23CE    a line break in the layout.  Measured across the client's projects,
            425 of 452 broken layers break in the MIDDLE of a sentence -- these
            are typographic breaks, not separate sentences, so the translator
            must be free to move them (or drop them and let the paragraph box
            reflow, which is usually the better result).

Usage:
    python scripts/make_workbook.py                # all languages
    python scripts/make_workbook.py NL RU          # a subset
"""
import csv
import json
import os
import re
import sys
from collections import OrderedDict

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INV = os.path.join(BASE, "inventory")
OUT = os.path.join(BASE, "workbooks")

LANGUAGES = ["NL", "FR", "ES", "IT", "DE", "RU"]
BREAK = "⏎"                   # shown to translators as a line-break mark

# Projects that make up the client's deliverable set.  The *_LINKED working
# copies are deliberately excluded: they are our own relinked duplicates and
# would double every string.  Replace with the frozen set after handover.
CLIENT_PROJECTS = [
    "WL_360Tree_Connect_pillar",
    "CH_360Tree_Connect_pillar",
    "CH_Product_Pro_Racing",
    "CH_Product_Coolant_Gear",
    "CH_Product_Motion_graphics",
]

BOLD_RE = re.compile(r"semibold|smbd|bold|black|heavy", re.I)
WORD_RE = re.compile(r"[A-Za-zÀ-ɏЀ-ӿ]{3,}")
# Grades, viscosities and approval codes: capitals/digits/punctuation only.
CODE_RE = re.compile(r"^[0-9A-Z][0-9A-Z\s\-/+.,:()]*$")
# Literal code on screen (the API pillar shows a JSON payload) -- translating
# it would be a visible defect, so it never reaches a translator.
CODE_SAMPLE_RE = re.compile(r"[{}]|\"\s*:|;\s*$|=>|</|/>")

# Brand and product tokens that stay in English in every market.
DO_NOT_TRANSLATE = {
    "wolf", "champion", "e-pulse", "epulse", "guardtech", "vitaltech",
    "extendtech", "ecotech", "officialtech", "wolf lubricants", "connect",
    "api", "api feed", "erp", "oem", "pdf", "url", "qr", "iso", "sae",
    "acea", "api sn", "dexos", "adblue",
}


def is_sep(code):
    return code in (3, 13, 10)


def is_bold(font):
    return bool(font and BOLD_RE.search(font))


def bold_map(text, runs):
    """Per-character bold flag, from the run styling in the master."""
    flags = [False] * len(text)
    for r in runs:
        b = is_bold(r["font"])
        for i in range(max(0, r["start"]), min(len(text), r["end"])):
            flags[i] = b
    return flags


OPEN, CLOSE = "\x01", "\x02"      # sentinels while whitespace is tidied


def render_display(layer):
    """The English cell: what is on screen, plus bold and line-break marks."""
    text = layer["text"]
    flags = bold_map(text, layer["runs"])
    body = [flags[i] for i, ch in enumerate(text) if not is_sep(ord(ch))]
    # Uniformly bold (or uniformly not) needs no markup at all -- the weight is
    # restored per layer from the inventory, so marking it would only be noise
    # and would split one phrase into two workbook rows.
    uniform = len(set(body)) <= 1

    out, open_bold = [], False
    for i, ch in enumerate(text):
        sep = is_sep(ord(ch))
        want = (not uniform) and flags[i] and not sep
        if want != open_bold:
            out.append(OPEN if want else CLOSE)
            open_bold = want
        out.append(" %s " % BREAK if sep else ch)
    if open_bold:
        out.append(CLOSE)
    s = "".join(out)
    # Markers hug words: whitespace inside a pair moves outside it.  Opening
    # and closing marks move in opposite directions, which is why they stay
    # distinguishable until this point.
    s = re.sub(r"%s(\s+)" % OPEN, r"\1" + OPEN, s)
    s = re.sub(r"(\s+)%s" % CLOSE, CLOSE + r"\1", s)
    s = re.sub(r"%s\s*%s" % (OPEN, CLOSE), "", s)
    s = s.replace(OPEN, "**").replace(CLOSE, "**")
    s = re.sub(r"[ \t]{2,}", " ", s).strip()
    # A break mark at either end describes nothing the translator can act on.
    return re.sub(r"^(?:%s\s*)+|(?:\s*%s)+$" % (BREAK, BREAK), "", s).strip()


def layer_caps(layer):
    return bool(layer["runs"]) and layer["runs"][0].get("caps") == "ALL"


def apply_caps(text, layer):
    """Uppercase only the parts the master actually renders in capitals.

    Seven layers set All-Caps on some runs and not others; uppercasing the
    whole string from the first run's flag would show translators capitals
    that are not on screen.
    """
    runs = layer["runs"]
    if not runs:
        return text
    if len({r.get("caps") for r in runs}) == 1:
        return text.upper() if runs[0].get("caps") == "ALL" else text
    # Mixed: rebuild character by character against the master's own runs.
    src_len = max((r["end"] for r in runs), default=1) or 1
    out = []
    for i, ch in enumerate(text):
        p = i / max(len(text), 1) * src_len
        caps = next((r.get("caps") for r in runs
                     if r["start"] <= p < r["end"]), "NORMAL")
        out.append(ch.upper() if caps == "ALL" else ch)
    return "".join(out)


def classify(plain):
    """Whether a string needs a translator at all."""
    t = plain.replace(BREAK, " ").strip()
    if not t:
        return False, "empty"
    if not WORD_RE.search(t):
        return False, "no words (number, code or symbol)"
    if CODE_RE.match(t) and re.search(r"\d", t):
        return False, "product / specification code"
    if CODE_SAMPLE_RE.search(t):
        return False, "code sample shown on screen"
    if t.lower().strip(" .") in DO_NOT_TRANSLATE:
        return False, "brand or product name"
    return True, ""


def length_guide(layer):
    """Characters the translation can grow to before we must shrink the type.

    Derived from the layer's own geometry -- the paragraph box against the
    measured width of the English -- rather than a flat percentage.
    """
    n = len(re.sub(r"[\x03\r\n]", " ", layer["text"]).strip())
    if not n:
        return 0
    if layer.get("box") and layer.get("box_w") and layer.get("rect_w"):
        slack = layer["box_w"] / max(layer["rect_w"], 1.0)
        size = (layer["runs"][0]["size"] or 40) if layer["runs"] else 40
        if (layer.get("rect_h") or 0) > 1.6 * size:      # already multi-line
            slack = min(slack, 1.15)
        return int(n * max(1.0, min(slack, 1.35)))
    return int(n * 1.05)                                 # point text: no box


def brand_of(slug):
    return "WL" if slug.startswith("WL") else "CH"


def build_units(projects):
    """Collect every translatable layer, then fold duplicates per brand."""
    units = OrderedDict()          # (brand, display) -> unit
    counts = {"WL": 0, "CH": 0}
    stats = {"layers": 0, "videos": set(), "skipped": 0}

    for slug in projects:
        path = os.path.join(INV, slug + ".json")
        if not os.path.exists(path):
            print("  ! missing inventory: %s" % path)
            continue
        doc = json.load(open(path, encoding="utf-8"))
        brand = brand_of(slug)
        for layer in doc["layers"]:
            if not layer["text"].strip():
                stats["skipped"] += 1
                continue
            stats["layers"] += 1
            videos = [u["root"] for u in layer["usages"]]
            stats["videos"].update((slug, v) for v in videos)

            display = apply_caps(render_display(layer), layer)
            key = (brand, display)
            unit = units.get(key)
            if unit is None:
                counts[brand] += 1
                ok, why = classify(re.sub(r"\*\*", "", display))
                unit = {
                    "id": "%s-%04d" % (brand, counts[brand]),
                    "brand": brand, "display": display,
                    "caps": layer_caps(layer),
                    "translate": ok, "reason": why,
                    "max_chars": 0, "targets": [], "videos": set(),
                    "rigid_breaks": False,
                }
                units[key] = unit
            unit["max_chars"] = max(unit["max_chars"], length_guide(layer))
            if layer["separators"] and not layer["box"]:
                unit["rigid_breaks"] = True     # point text: no reflow to fall back on
            unit["targets"].append({
                "project": slug, "layer": layer["key"], "comp": layer["comp"],
                "separators": layer["separators"],
                "box": layer["box"],
            })
            unit["videos"].update(videos)
    return list(units.values()), stats


def where(unit):
    v = sorted(unit["videos"])
    if not v:
        return ""
    if len(v) == 1:
        return v[0]
    return "%s  (+%d more videos)" % (v[0], len(v) - 1)


def write_lang(lang, units, out):
    path = os.path.join(out, "%s.csv" % lang)
    with open(path, "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh, lineterminator="\r\n")
        w.writerow(["id", "brand", "appears in", "english",
                    "translation (%s)" % lang, "max characters", "notes"])
        for u in units:
            notes = []
            if u["translate"]:
                translation = ""
            else:
                # Pre-filled so nothing is left blank by accident; the
                # translator only has to confirm it.
                translation = u["display"]
                notes.append("keep as is - %s" % u["reason"])
            if u["caps"]:
                notes.append("shown in CAPITALS")
            if "**" in u["display"]:
                notes.append("keep **stars** around the bold words")
            if BREAK in u["display"]:
                notes.append(
                    "%s = line break on screen; keep all of them, this text "
                    "does not re-flow" % BREAK if u["rigid_breaks"] else
                    "%s = line break on screen; move it where your language "
                    "needs it" % BREAK)
            w.writerow([u["id"], u["brand"], where(u), u["display"],
                        translation, u["max_chars"], " | ".join(notes)])
    return path


README = """# Translation workbooks

One file per language. Fill in the **translation** column only -- leave the
`id` untouched, it is how each line finds its way back into the right video.

* **english** is exactly what appears on screen.
* `**stars**` mark the words that are bold in the video. Keep them around the
  equivalent words in your language.
* `%s` marks a line break in the layout. Most of these fall in the middle of a
  sentence, so move it to wherever your language needs to break -- or leave it
  out entirely and the text will flow to fit the space by itself.
* **max characters** is the length that still fits the original layout. Going
  over is allowed -- we then reduce the type size slightly, which is why
  staying close to it keeps every language looking like the English master.
* Lines marked *keep as is* are product names, grades or codes. They are
  pre-filled; change them only if your market genuinely uses something else.
* Rows are unique phrases. A phrase used in twenty videos is translated once
  and applied to all twenty, so wording never drifts between screens.

Save as CSV (UTF-8). Do not add, delete or reorder rows.
""" % BREAK


def main():
    # --projects a,b  restricts the source set;  --out DIR  writes elsewhere.
    # Both exist so a regression workbook can be built from the *_LINKED
    # working copies without disturbing the client-facing one.
    argv, projects, out = sys.argv[1:], CLIENT_PROJECTS, OUT
    while argv and argv[0].startswith("--"):
        flag, value, argv = argv[0], argv[1], argv[2:]
        if flag == "--projects":
            projects = [p.strip() for p in value.split(",") if p.strip()]
        elif flag == "--out":
            out = value if os.path.isabs(value) else os.path.join(BASE, value)
        else:
            sys.exit("unknown option %s" % flag)
    langs = [a.upper() for a in argv] or LANGUAGES
    os.makedirs(out, exist_ok=True)
    units, stats = build_units(projects)

    for u in units:
        u["videos"] = sorted(u["videos"])
    with open(os.path.join(out, "_manifest.json"), "w", encoding="utf-8") as fh:
        json.dump({"source_projects": projects, "languages": langs,
                   "break_mark": BREAK, "num_units": len(units),
                   "units": units}, fh, ensure_ascii=False, indent=1)
    with open(os.path.join(out, "README.md"), "w", encoding="utf-8") as fh:
        fh.write(README)
    for lang in langs:
        write_lang(lang, units, out)

    todo = sum(1 for u in units if u["translate"])
    print("videos            %5d" % len(stats["videos"]))
    print("text layers       %5d   (%d empty, skipped)"
          % (stats["layers"], stats["skipped"]))
    print("unique phrases    %5d   (%d%% of layers)"
          % (len(units), 100 * len(units) / max(stats["layers"], 1)))
    print("to translate      %5d   x %d languages = %d cells"
          % (todo, len(langs), todo * len(langs)))
    print("pre-filled        %5d   (codes, grades, brand names)"
          % (len(units) - todo))
    print("written to        %s" % out)


if __name__ == "__main__":
    main()
