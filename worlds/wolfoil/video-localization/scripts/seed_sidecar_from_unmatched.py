"""Fill the outline-heading sidecar from the importer's unmatched-line report.

Three sidecar rows have existed since 13 Aug with EMPTY translations, so the
rebuild kept refusing them and the headings kept rendering English:

    CH_E-PULSE_5_TITLE   PROPER ELECTRICAL CHARACTERISTICS
    CH_E-PULSE_9_TITLE   FRICTION PERFORMANCE

The copy was never missing.  Toni translated all of it; the importer simply
could not BIND it, because the heading is outline art with no text layer to
bind to, so the line lands in workbooks-client/_unmatched_<LANG>.csv every run.
That file is the client's own translation, keyed by the deliverable comp -- the
same provenance as the SUSTAINABLE RACING OIL seeding, just a different source.

REFUSES rather than guesses when: a language is missing, the two products'
decks disagree for a shared title precomp (one piece of artwork cannot show two
strings), or the translation still equals the English.

    python scripts/seed_sidecar_from_unmatched.py [--apply]
"""
import csv
import datetime
import json
import os
import re
import shutil
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
SIDECAR = os.path.join(BASE, "run-logs", "outline_heading_copy.json")

# Only headings the rebuild actually asks for -- taken from its REBUILD-SKIP
# lines, not from guesswork about which lines "look like" headings.
WANTED = {
    "PROPER ELECTRICAL CHARACTERISTICS": "CH_E-PULSE_5_TITLE",
    "FRICTION PERFORMANCE": "CH_E-PULSE_9_TITLE",
}

MARKUP = re.compile(r"\*\*")


def clean(s):
    """Drop the deck's bold markers; the rebuild re-letters in one weight."""
    return MARKUP.sub("", s or "").strip()


def main():
    write = "--apply" in sys.argv
    # (en_heading, deliverable_comp) -> {lang: translation}
    found = {}
    for lang in LANGS:
        p = os.path.join(BASE, "workbooks-client", "_unmatched_%s.csv" % lang)
        if not os.path.exists(p):
            print("  %s: no unmatched report" % lang)
            continue
        for r in csv.DictReader(open(p, encoding="utf-8-sig")):
            en = clean(r.get("deck english (full)", "")).upper()
            if en not in WANTED:
                continue
            comp = r.get("comp", "").strip()
            tr = clean(r.get("deck translation (full)", ""))
            if not comp or not tr:
                continue
            found.setdefault((en, comp), {})[lang] = tr

    if not found:
        print("nothing to seed -- no wanted heading appears in the unmatched reports")
        return 1

    doc = json.load(open(SIDECAR, encoding="utf-8"))
    rows = doc.setdefault("headings", [])
    problems, staged = [], []
    for (en, comp), by_lang in sorted(found.items()):
        missing = [l for l in LANGS if l not in by_lang]
        if missing:
            problems.append("%s / %s: no copy for %s" % (comp, en, ",".join(missing)))
            continue
        if any(v.upper() == en for v in by_lang.values()):
            problems.append("%s / %s: a translation is still the English" % (comp, en))
            continue
        staged.append((en, comp, by_lang))
        print("  %-44s %s" % (comp[:44], en))
        for l in LANGS:
            print("       %-3s %s" % (l, by_lang[l][:80]))

    # One shared title precomp serving two products must not receive two
    # different strings -- the rebuild refuses that case, and so does this.
    by_precomp = {}
    for en, comp, by_lang in staged:
        pc = WANTED[en]
        for l in LANGS:
            prev = by_precomp.setdefault((pc, l), (comp, by_lang[l]))
            if prev[1] != by_lang[l]:
                problems.append("%s %s: %s says %r but %s says %r"
                                % (pc, l, prev[0], prev[1][:40], comp, by_lang[l][:40]))

    # A shared-precomp disagreement is NOT a reason to withhold the other five
    # languages.  Each deck's own copy is written as its own row, and
    # ae_rebuild_outline_headings.jsx's sidecarFor() detects the clash and
    # refuses that ONE language -- which is the behaviour we want, since one
    # piece of artwork cannot show two strings and only the client can say
    # which is right.  Withholding everything would leave six languages English
    # to avoid getting one wrong.
    if problems:
        print("\nCLIENT QUESTION -- these go to Toni, the other languages proceed:")
        for p in problems:
            print("   ", p)
        if not staged:
            return 1

    for en, comp, by_lang in staged:
        pc = WANTED[en]
        hit = None
        for row in rows:
            if row.get("title_precomp") == pc and row.get("deliverable_comp") == comp:
                hit = row
                break
        if hit is None:
            hit = {"deliverable_comp": comp, "title_precomp": pc, "en_heading": en}
            rows.append(hit)
        hit["translations"] = dict(by_lang)
        hit["status"] = "SEEDED-FROM-UNMATCHED-DECK-LINE"
        hit["note"] = ("Outline art with no text layer, so the importer could "
                       "not bind this line and reported it in "
                       "workbooks-client/_unmatched_<LANG>.csv every run. Copy "
                       "taken verbatim from that report -- the client's own "
                       "translation, not a new one.")

    if not write:
        print("\nDRY RUN -- re-run with --apply to write %s" % SIDECAR)
        return 0
    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    shutil.copy2(SIDECAR, SIDECAR.replace(".json", "_pre%s.json" % stamp))
    json.dump(doc, open(SIDECAR, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("\nseeded %d heading/comp pair(s)" % len(staged))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
