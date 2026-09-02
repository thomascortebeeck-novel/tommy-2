"""Give the rebuild the copy it refused to invent: SUSTAINABLE RACING OIL.

WHY THE REBUILD REFUSED.  EN_CH_PRO RACING ESTER 0W-40 MS_4 and 10W-60 FS_4
share one title precomp whose heading is outline art -- glyph masks, no live
text layer anywhere in the project.  ae_rebuild_outline_headings.jsx is the
only step that can CREATE a text layer, but it will not re-draw a heading it
has no verified translation for, so it skipped all six languages with
"no bound copy" rather than re-lettering the master's English.  That refusal is
correct behaviour and is why nothing shipped in English.

WHERE THE COPY COMES FROM.  Toni translated this heading; it is already in the
apply input, bound to the text layer under the artwork:

    LAYER|EN_CH_PRO RACING ESTER 10W-60 FS_4|5|TEXT BLOCK
    TEXT|DUURZAME RACE-OLIE
    SRC|SUSTAINABLE RACING OIL

The apply put it on a layer that cannot reach the screen -- that is the whole
PAINTFAIL -- but the words themselves are the client's own and need no new ask.
This script lifts them into the sidecar, which is the one channel by which copy
can enter a rebuilt heading.

WHAT IT REFUSES TO DO.  One piece of artwork cannot show two strings, so if the
two products' decks disagree in any language it stops and names the conflict
instead of picking one.  It also stops if a translation is missing, or is still
the English -- seeding English would rebuild the exact defect the gate exists to
catch.
"""
import datetime
import json
import os
import re
import shutil
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
EN_HEADING = "SUSTAINABLE RACING OIL"
# The precomp the deliverables actually embed.  The rebuild report is explicit:
# id 9814 (FS_4_title) is "embedded in: EN_CH_PRO RACING ESTER 0W-40 MS_4,
# EN_CH_PRO RACING ESTER 10W-60 FS_4", while MS_4_title id 12235 is embedded in
# nothing -- an orphan copy.  Keying on the orphan would seed a row the lookup
# never reaches.
TITLE_PRECOMP = "EN_CH_PRO RACING ESTER 10W-60 FS_4_title"
DELIVERABLES = ["EN_CH_PRO RACING ESTER 0W-40 MS_4",
                "EN_CH_PRO RACING ESTER 10W-60 FS_4"]
SIDECAR = os.path.join(BASE, "run-logs", "outline_heading_copy.json")

UNI = re.compile(r"\\u([0-9a-fA-F]{4})")


def unescape(s):
    return UNI.sub(lambda m: chr(int(m.group(1), 16)), s)


def copy_for(lang):
    """{deliverable comp: translation} for EN_HEADING in this language."""
    path = os.path.join(BASE, "ae-work", "apply",
                        "CH_Product_Pro_Racing_%s.txt" % lang)
    found = {}
    comp = text = None
    for raw in open(path, encoding="utf-8", errors="replace"):
        line = raw.rstrip("\n")
        if line.startswith("LAYER|"):
            comp, text = line.split("|")[1], None
        elif line.startswith("TEXT|"):
            text = line[5:]
        elif line.startswith("SRC|"):
            if unescape(line[4:]).strip() == EN_HEADING and comp and text:
                found[comp] = unescape(text).strip()
        elif line.startswith("ENDLAYER"):
            comp = text = None
    return found


def main():
    write = "--apply" in sys.argv
    rows, problems = {}, []
    for lang in LANGS:
        got = copy_for(lang)
        vals = {}
        for d in DELIVERABLES:
            if d not in got:
                problems.append("%s: no bound copy for %s" % (lang, d))
            else:
                vals[d] = got[d]
        distinct = set(vals.values())
        if len(distinct) > 1:
            problems.append("%s: the two products disagree -- %s"
                            % (lang, "  vs  ".join(sorted(distinct))))
            continue
        if not distinct:
            continue
        v = distinct.pop()
        if v.upper() == EN_HEADING:
            problems.append("%s: translation is still the ENGLISH heading" % lang)
            continue
        rows[lang] = v
        print("  %-3s %s" % (lang, v))

    missing = [l for l in LANGS if l not in rows]
    if missing:
        problems.append("no usable copy for: " + ",".join(missing))
    if problems:
        print("\nREFUSING TO SEED:")
        for p in problems:
            print("   ", p)
        return 1

    doc = json.load(open(SIDECAR, encoding="utf-8"))
    doc.setdefault("headings", [])
    kept = [h for h in doc["headings"]
            if not (h.get("title_precomp") == TITLE_PRECOMP and
                    h.get("deliverable_comp") in DELIVERABLES)]
    for d in DELIVERABLES:
        kept.append({
            "deliverable_comp": d,
            "title_precomp": TITLE_PRECOMP,
            "en_heading": EN_HEADING,
            "en_lines": [EN_HEADING],
            "status": "SEEDED-FROM-APPLY-INPUT",
            "note": ("Outline art with no editable text layer anywhere in the "
                     "project, so the rebuild skipped it with 'no bound copy'. "
                     "Copy lifted verbatim from the TEXT| line the apply bound "
                     "to the unreachable layer under the artwork -- the "
                     "client's own translation, not a new one. One shared "
                     "title precomp (id 9814) serves both products and both "
                     "decks give the same words in all six languages."),
            "translations": dict(rows),
        })
    doc["headings"] = kept

    if not write:
        print("\nDRY RUN -- re-run with --apply to write %s" % SIDECAR)
        return 0
    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    shutil.copy2(SIDECAR, SIDECAR.replace(".json", "_pre%s.json" % stamp))
    with open(SIDECAR, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
    print("\nwrote %d row(s) into %s" % (len(DELIVERABLES), SIDECAR))
    return 0


if __name__ == "__main__":
    sys.exit(main())
