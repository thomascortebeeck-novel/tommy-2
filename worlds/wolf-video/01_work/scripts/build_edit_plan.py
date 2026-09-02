#!/usr/bin/env python3
"""build_edit_plan.py {LANG} - turn Frame.io comments into a per-layer edit plan.

    python 01_work/scripts/build_edit_plan.py DE

Most CONNECT feedback reads like a layout judgement ("Redistribute the copy in
the 3rd bullet") and was triaged that way - as something only a rendered frame
could settle. It is not. The reviewers typed the copy they want WITH the line
breaks they want:

    'Redistribute the copy of the 1st bullet to the following:\\n'
    'Echtzeitdaten, \\nkeine veralteten Informationen'

so the instruction is fully determined: set that layer's text to those lines.
Reading `text` through " ".join(split()) destroys exactly the information that
makes it actionable, which is why these looked unactionable for so long.

Resolution of WHICH layer relies on the payload being a RE-BREAK of copy that is
already there: strip every line break from both sides and compare. That is a far
stronger signal than the drawing box, because a re-break preserves the words. The
drawing is kept as a cross-check and used to break ties.

Emits {LANG}_edit_plan.json for the JSX to apply, and {LANG}_EDIT_PLAN.md to read.
Entries are NOT applied blind - anything below --min-sim, or already matching
including breaks, is reported separately rather than guessed at.
"""
import argparse
import difflib
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes, bbox  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 2160.0, 3840.0

# AE paragraph break and soft break. Named constants because writing them as
# escapes through a shell heredoc silently ate them once already.
PARA = chr(13)
SOFT_BREAK = chr(3)

# The instruction sits on line 1 and the copy follows it. Accept the wordings the
# reviewers actually used, typos included ("Redisribute", "accross").
LEAD = re.compile(
    r"^(?P<instr>[^\n]*?(?:redistribut\w*|redisribute|replace|change the structure|"
    r"change with|should be|follow the following distribution)[^\n]*?)"
    r"[:;]\s*\n(?P<body>.+)$", re.I | re.S)

# Secondary asks that ride along with the copy. They are recorded, never guessed
# at: a size change needs a measurement, not an adjective.
FLAGS = [
    ("increase_font", re.compile(r"increase (?:the )?font|enlarge the font|increase the copy|"
                                 r"increase font|font size to match|bigger", re.I)),
    ("decrease_font", re.compile(r"reduce the font|smaller|font size should be smaller", re.I)),
    ("center_vertical", re.compile(r"vertically cent|centered? .{0,25}vertical|"
                                   r"middle of the (white|grey|gray|blue) block|"
                                   r"aligned with the icon|middle of the icon", re.I)),
    ("center_horizontal", re.compile(r"cent(er|re)\w* .{0,20}horizontal|center align", re.I)),
    ("bold", re.compile(r"\bin bold\b|put .{0,40} in bold", re.I)),
    ("box_grow", re.compile(r"extend the (blue|cyan) (text )?block|same width as the ones below|"
                            r"equal width as the ones below|enxtend|extend the height", re.I)),
]

# Art that is not text in this project: the counter labels Wolf owns.
ART = re.compile(r"^\s*replace\s+(tier|years|total|others|total \d{4})\s+(by|with)\s", re.I)

# The top-left header is governed by the totem menu, which is the naming
# authority on this project and currently passes 40/40. A comment asking for
# different header wording is a decision for Thomas, not something to infer from
# one note - so these are bucketed, never applied.
HEADER = re.compile(r"top left|pillar name", re.I)

# NL writes "Replace <old copy> by <new copy>" with line breaks on BOTH sides and
# the separator inline, so there is no colon to split on. Every " by "/" with " is
# a candidate split; the right one is whichever leaves a left half that matches a
# layer already in the comp. Guessing the last occurrence would break on copy that
# contains the word.
SEP = re.compile(r"\b(?:by|with)\b", re.I)

# Words the PROJECT spells correctly and a reviewer mistyped. Their line
# DISTRIBUTION is the instruction; their orthography is not (Thomas, 2026-08-26:
# "keep the correct German").
#
# This lives in the script rather than as a hand-edit to the JSON because the
# plan is rebuilt often - the hand-edit was silently lost on the very next
# rebuild and the typo went into the project before I caught it on the log.
SPELLING_KEEP = {
    "ERSCHLIESBAREN": "ERSCHLIESSBAREN",   # erschließbaren, German sharp-s -> SS
}


def norm_words(s):
    """Line breaks removed, punctuation softened - what survives a re-break."""
    s = re.sub(r"[‘’]", "'", s or "")
    s = re.sub(r"[“”]", '"', s)
    s = s.replace(" ", " ").replace("\r", " ").replace("\x03", " ").replace("\n", " ")
    s = s.replace("–", "-").replace("—", "-")
    s = re.sub(r"[^\w\s'-]", " ", s)
    return re.sub(r"\s+", " ", s).strip().lower()


def canon(s):
    """Text as it RENDERS: soft breaks folded, trailing spaces per line dropped.

    Reviewers retype a line as "Echtzeitdaten," where the layer holds
    "Echtzeitdaten, " - a trailing space before a break changes nothing on
    screen. Comparing raw strings makes ~20 such no-ops look like real edits,
    and every no-op applied would mark its comp touched and buy an unnecessary
    4K re-render for no visible change.
    """
    s = (s or "").replace(SOFT_BREAK, PARA)
    return PARA.join(ln.strip() for ln in s.split(PARA)).strip()


def classify(cur, new):
    """identical | breaks_only | case_only | words_changed - how big is it?"""
    c, n = canon(cur), canon(new)
    if c == n:
        return "identical"
    if c.replace(PARA, " ") == n.replace(PARA, " "):
        return "breaks_only"
    if c.lower().replace(PARA, " ") == n.lower().replace(PARA, " "):
        return "case_only"
    return "words_changed"


def word_diff(cur, new):
    """The words that actually change, so a typo in a comment cannot ship.

    DE Market Analyzer_4: the reviewer typed ERSCHLIESBAREN where the project
    correctly holds ERSCHLIESSBAREN. Applying their text verbatim would have
    shipped a German spelling error on Wolf's own say-so.
    """
    import difflib as _d
    a = canon(cur).replace(PARA, " ").split()
    b = canon(new).replace(PARA, " ").split()
    out = []
    for tag, i1, i2, j1, j2 in _d.SequenceMatcher(None, a, b).get_opcodes():
        if tag == "equal":
            continue
        out.append(f"{tag}: {' '.join(a[i1:i2])!r} -> {' '.join(b[j1:j2])!r}")
    return out


# A reviewer often appends a SECOND instruction after the copy they typed:
#   "...Brengt nieuwe voertuigen in kaart\nAnd increase the font size to match"
# Everything from there on is direction, not copy, and taking it verbatim would
# literally print "And increase the font size" on the video - which this plan
# was about to do on four NL layers. Cut at the first point the reviewer starts
# giving orders again.
TAIL_INSTR = re.compile(
    r"(?:^|\s)(?:and\s+)?(?:increase|enlarge|reduce|decrease|center|centre|align|"
    r"put\s+\w+|make sure|ensure|do this|format is|provide proper spacing|"
    r"keep it|and provide|accross all|across all|for all the)\b",
    re.I)


def to_ae(body):
    """Reviewer newlines -> AE paragraph breaks, trailing direction stripped."""
    body = body.strip()
    m = TAIL_INSTR.search(body)
    if m and len(norm_words(body[:m.start()])) >= 8:
        body = body[:m.start()]
    # "Replace the copy with:\n<text>" splits on "with", leaving the colon at the
    # head of the payload - which would print a bare ":" as the first line.
    body = re.sub(r'^[\s:;,\-–—]+', "", body)
    lines = []
    for ln in body.split("\n"):
        # the copy is sometimes wrapped in the reviewer's own quote marks
        ln = re.sub(r'^["“”\'‘’]+|["“”\'‘’]+$',
                    "", ln.strip()).strip()
        if ln:
            lines.append(ln)
    return PARA.join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    ap.add_argument("--min-sim", type=float, default=0.60,
                    help="word-similarity floor for accepting a layer as the target")
    a = ap.parse_args()
    lang = a.lang.upper()

    dump = json.load(open(os.path.join(WORK, f"{lang.lower()}_text_dump_0826.json"),
                          encoding="utf-8"))
    bp = os.path.join(WORK, f"{lang.lower()}_layer_bounds.json")
    bounds = json.load(open(bp, encoding="utf-8")) if os.path.exists(bp) else {}
    rows = json.load(open(os.path.join(WORK, "frameio_comments_0826_drawings.json"),
                          encoding="utf-8"))

    plan, already, unresolved, art, skipped, headers = [], [], [], [], [], []
    case_only = []

    for c in rows:
        p = c.get("path") or []
        if len(p) < 2 or p[0] != lang or p[1] != "WOLF service" or "CONNECT" not in p:
            continue
        raw = c.get("text") or ""
        m = re.search(r"CAT\+DATA_(.+)\.mp4$", c.get("file") or "")
        ts = c.get("timestamp")
        if not m:
            continue
        comp = m.group(1)

        if ART.search(raw):
            art.append((comp, ts, " ".join(raw.split())[:90]))
            continue

        if HEADER.search(raw):
            headers.append((comp, ts, " ".join(raw.split())[:110]))
            continue

        layers = dump.get(comp) or {}
        live = [(k, v.get("t")) for k, v in layers.items()
                if v.get("on") and norm_words(v.get("t"))]

        def match_layer(text):
            """Best (ratio, key, current) for text against this comp's layers.

            norm_words() drops punctuation, which is right for finding the layer
            but blind in exactly the case that matters here: NL Range Analyzer_2
            holds BOTH "Totaal wagenpark" and "Totaal wagenpark:", and two
            separate comments target them - one asking for the colon, one not.
            Stripped of punctuation the two layers are identical, so the first
            one wins arbitrarily and half the time it is the wrong one. Among
            near-ties, prefer the layer whose punctuation also matches.
            """
            w = norm_words(text)
            scored = []
            for k, t in live:
                scored.append((difflib.SequenceMatcher(None, w, norm_words(t)).ratio(), k, t))
            if not scored:
                return (0.0, None, None)
            scored.sort(key=lambda z: -z[0])
            top = scored[0][0]
            ties = [z for z in scored if top - z[0] <= 0.02]
            if len(ties) > 1:
                raw = re.sub(r"\s+", " ", (text or "").replace(PARA, " ")).strip().lower()
                ties.sort(key=lambda z: -difflib.SequenceMatcher(
                    None, raw,
                    re.sub(r"\s+", " ", (z[2] or "").replace(PARA, " ")).strip().lower()).ratio())
                return ties[0]
            return scored[0]

        instr = None
        mm = LEAD.match(raw.strip())
        if mm:
            # Strategy A: instruction, colon, then the copy on its own lines.
            instr, body = mm.group("instr"), mm.group("body")
            new_text = to_ae(body)
            sim, key, cur_text = match_layer(new_text)
        else:
            # Strategy B: "Replace <old> by <new>", separator inline. Try every
            # split and keep the one whose LEFT half best matches a real layer -
            # that is the half the reviewer quoted from the screen.
            if not re.match(r"^\s*replace\b", raw, re.I):
                skipped.append((comp, ts, " ".join(raw.split())[:90]))
                continue
            best = None
            for sp in SEP.finditer(raw):
                left = raw[:sp.start()]
                right = raw[sp.end():]
                left = re.sub(r"^\s*replace\b\s*(the\s+)?", "", left, flags=re.I)
                if len(norm_words(left)) < 6 or len(norm_words(right)) < 6:
                    continue
                r, k, t = match_layer(left)
                if best is None or r > best[0]:
                    best = (r, k, t, right)
            if not best or best[0] < a.min_sim:
                skipped.append((comp, ts, " ".join(raw.split())[:90]))
                continue
            _, key, cur_text, right = best
            instr = raw.split("\n")[0][:120]
            new_text = to_ae(right)
            # score the REPLACEMENT against the layer we picked, so the report
            # says how big a change it is
            sim = difflib.SequenceMatcher(
                None, norm_words(new_text), norm_words(cur_text)).ratio()

        for wrong, right in SPELLING_KEEP.items():
            if wrong in new_text:
                new_text = new_text.replace(wrong, right)

        if len(norm_words(new_text)) < 8:
            skipped.append((comp, ts, " ".join(raw.split())[:90]))
            continue

        flags = [n for n, pat in FLAGS if pat.search(instr or "")]

        if key is None:
            unresolved.append((comp, ts, 0.0, None, new_text[:70]))
            continue

        # cross-check against the drawing when there is one and the match is weak
        drawn_layer = None
        sh = shapes(c)
        if sh and isinstance(ts, (int, float)):
            bs = [b for b in (bbox(s, W, H) for s in sh) if b]
            lay = (bounds.get(comp) or {}).get(str(int(ts))) or []
            if bs and lay:
                dx0 = min(b[0] for b in bs); dy0 = min(b[1] for b in bs)
                dx1 = max(b[2] for b in bs); dy1 = max(b[3] for b in bs)
                best = None
                for L in lay:
                    if not L.get("on") or not (L.get("text") or "").strip():
                        continue
                    ox = max(0.0, min(dx1, L["r"]) - max(dx0, L["l"]))
                    oy = max(0.0, min(dy1, L["b"]) - max(dy0, L["t"]))
                    if ox * oy <= 0:
                        continue
                    if best is None or ox * oy > best[0]:
                        best = (ox * oy, L)
                if best:
                    drawn_layer = f"L{best[1]['i']}"

        if sim < a.min_sim:
            unresolved.append((comp, ts, round(sim, 2), key, new_text[:70]))
            continue
        kind = classify(cur_text, new_text)
        if kind == "identical":
            already.append((comp, ts, key))
            continue
        if kind == "case_only":
            # A case-only difference is almost never a real instruction. These
            # headers and chips carry AE All-Caps STYLING, so the stored case is
            # invisible on screen - and the reviewer's own capitalisation in a
            # comment ('replace "fluido freni" with "liquido per i freni"') is
            # prose, not art direction. Applying it would have lower-cased a chip
            # that renders in caps. Reported, never applied.
            case_only.append((comp, ts, key, cur_text, new_text))
            continue

        plan.append({
            "comp": comp, "frame": ts, "layer": key,
            "current": cur_text, "new": new_text,
            "sim": round(sim, 3), "flags": flags,
            "kind": kind,
            "word_diff": word_diff(cur_text, new_text) if kind == "words_changed" else [],
            "drawn_layer": drawn_layer,
            "instr": " ".join(instr.split())[:120],
        })

    out = os.path.join(WORK, f"{lang}_edit_plan.json")
    json.dump(plan, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    md = [f"# {lang} CONNECT — copy/redistribution edit plan", "",
          f"{len(plan)} layer edits derived from the reviewers' own text, "
          f"{len(already)} already match, {len(unresolved)} could not be pinned to a layer, "
          f"{len(art)} are baked art, {len(skipped)} carry no quotable copy.", "",
          "> The reviewers typed the copy WITH the line breaks they want, so these are "
          "deterministic edits, not layout judgement. `sim` is how much of the wording the "
          "target layer already shares - a re-break scores high, a genuine rewrite lower.", ""]
    for e in sorted(plan, key=lambda z: (z["comp"], z["frame"] or 0)):
        md.append(f"### {e['comp']} @f{e['frame']}  `{e['layer']}`  "
                  f"**{e['kind']}**  sim {e['sim']}")
        md.append(f"- instr: {e['instr']}")
        if e["flags"]:
            md.append(f"- **also asks: {', '.join(e['flags'])}** (recorded, applied separately)")
        if e["drawn_layer"] and e["drawn_layer"] != e["layer"]:
            md.append(f"- NB drawing points at {e['drawn_layer']}, text match says {e['layer']}")
        md.append(f"- from: `{(e['current'] or '')[:150]!r}`")
        md.append(f"- to:   `{e['new'][:150]!r}`")
        for d in e.get("word_diff", []):
            md.append(f"  - WORDS {d}")
        md.append("")
    if unresolved:
        md += ["## Not pinned to a layer — need the frame", ""]
        for comp, ts, sim, key, t in sorted(unresolved):
            md.append(f"- {comp} @f{ts} best sim {sim} ({key}) <- {t}")
        md.append("")
    if case_only:
        md += ["## Case-only differences — reported, NOT applied", "",
               "> These layers carry AE All-Caps styling, so stored case is invisible; "
               "and a reviewer's capitalisation inside a sentence is prose, not "
               "direction. Applying them would lower-case chips that render in caps.", ""]
        for comp, ts, key, cur, new in sorted(case_only, key=lambda z: (z[0], z[1] or 0)):
            md.append(f"- {comp} @f{ts} `{key}`: {cur[:60]!r} -> {new[:60]!r}")
        md.append("")
    if headers:
        md += ["## Top-left header — totem menu decides, NOT applied here", "",
               "> The totem menu is the naming authority on this project and these "
               "headers currently pass 40/40 against it. Changing one because a "
               "comment asks is Thomas's decision, not an inference.", ""]
        for comp, ts, t in sorted(headers):
            md.append(f"- {comp} @f{ts}: {t}")
        md.append("")
    if art:
        md += ["## Baked art — Wolf's side, not fixable here", ""]
        for comp, ts, t in sorted(art):
            md.append(f"- {comp} @f{ts}: {t}")
        md.append("")
    open(os.path.join(WORK, f"{lang}_EDIT_PLAN.md"), "w", encoding="utf-8").write("\n".join(md) + "\n")

    print(f"{lang}: {len(plan)} edits, {len(already)} already correct, "
          f"{len(unresolved)} unresolved, {len(headers)} header, {len(art)} art, "
          f"{len(skipped)} no-copy, {len(case_only)} case-only "
          f"-> {os.path.basename(out)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
