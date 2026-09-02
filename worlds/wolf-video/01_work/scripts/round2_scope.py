#!/usr/bin/env python3
"""round2_scope.py -- turn the round-2 CONNECT sweep into a work list.

    python 01_work/scripts/round2_scope.py [--json 01_work/round2_scope.json]

Reads `01_work/frameio/connect_round2.json` (status of the HEAD cut + every
comment across all version members) and answers, in this order:

  1. Which files are OUT of scope    -> status == Approved. Never touched.
  2. Which files are IN scope        -> anything else, whether or not it has a
                                        new comment. A reviewer who withholds
                                        approval silently is still withholding.
  3. Which comments are round 2      -> written on the CURRENT head cut. Round-1
                                        comments hang off superseded members and
                                        were actioned in the 08-26/27 pass.
  4. Cross-language candidates       -> a comp commented in ONE language whose
                                        siblings are un-approved and silent. The
                                        reviewers stop writing once they have
                                        made the point (usually Julissa, on ES),
                                        so the silence is a cross-reference.
  5. Repeated wording                -> near-identical comment text across comps
                                        or languages = one defect, not N.

Nothing here decides a fix. It decides what has to be LOOKED at, and in what
order -- the drawings still have to be rendered (show_annotation.py) before any
layout comment is triaged.
"""
import argparse
import collections
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(WORK, "frameio", "connect_round2.json")
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]

WORDING = ("replace", "change", "remove", "delete", "typo", "translat",
           "spelling", "wording", "vertaal", "should be", "instead of")
LAYOUT = ("font", "size", "align", "center", "centre", "fit", "box", "line",
          "space", "spacing", "position", "move", "overlap", "cut", "clip",
          "bigger", "smaller", "increase", "decrease", "margin", "shape")
HEADER = ("top left", "top-left", "linksboven", "oben links", "en haut")
OKAY = ("ok", "okay", "all good", "good", "approved", "fine", "perfect")


def comp_of(name):
    """'ES_WL_AMF26_..._Reco Tool_5.mp4' -> 'Reco Tool_5' (language-independent)."""
    stem = re.sub(r"\.mp4$", "", name, flags=re.I)
    m = re.search(r"_([A-Za-z][A-Za-z ]*?_\d+)$", stem)
    return m.group(1) if m else stem


def lane(text):
    t = (text or "").lower()
    if not t:
        return "empty"
    if t.strip(" .!|") in OKAY:
        return "signoff"
    if any(k in t for k in HEADER):
        return "header"
    if any(k in t for k in WORDING):
        return "wording"
    if any(k in t for k in LAYOUT):
        return "layout"
    return "review"


def norm(text):
    return re.sub(r"[^a-z0-9 ]+", " ", (text or "").lower()).strip()[:90]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", default=os.path.join(WORK, "round2_scope.json"))
    a = ap.parse_args()

    rows = json.load(open(SRC, encoding="utf-8"))
    for r in rows:
        r["comp"] = comp_of(r["name"])
        r["r2"] = [c for c in r["comments"] if c.get("on_head")]
        r["r1"] = [c for c in r["comments"] if not c.get("on_head")]

    # ---- 1/2. status ----------------------------------------------------
    print(f"{len(rows)} CONNECT files\n")
    per = collections.defaultdict(collections.Counter)
    for r in rows:
        per[r["lang"]][r["status"] or "(none)"] += 1
    keys = sorted({k for v in per.values() for k in v})
    print("HEAD review status:")
    print("  " + "lang".ljust(6) + "".join(k.rjust(16) for k in keys))
    for L in LANGS:
        print("  " + L.ljust(6) + "".join(str(per[L][k] or "").rjust(16) for k in keys))
    tot = collections.Counter()
    for L in LANGS:
        tot.update(per[L])
    print("  " + "TOT".ljust(6) + "".join(str(tot[k] or "").rjust(16) for k in keys))

    scope = [r for r in rows if (r["status"] or "") != "Approved"]
    print(f"\nIN SCOPE (not Approved): {len(scope)} of {len(rows)}")

    # ---- 3. round-2 comments -------------------------------------------
    print(f"\nround-2 comments (on the current head cut): "
          f"{sum(len(r['r2']) for r in rows)}")
    print(f"round-1 comments (on superseded versions):  "
          f"{sum(len(r['r1']) for r in rows)}")
    by_auth = collections.Counter(c["author"] for r in rows for c in r["r2"])
    for k, v in by_auth.most_common():
        print(f"  {v:4d}  {k}")

    print("\nround-2 comments by language x lane:")
    lanes = ["header", "wording", "layout", "review", "signoff", "empty"]
    print("  " + "lang".ljust(6) + "".join(l.rjust(10) for l in lanes) + "   drawn")
    for L in LANGS:
        cs = [c for r in rows if r["lang"] == L for c in r["r2"]]
        cc = collections.Counter(lane(c["text"]) for c in cs)
        drawn = sum(1 for c in cs if c.get("annotation_raw"))
        print("  " + L.ljust(6) + "".join(str(cc[l] or "").rjust(10) for l in lanes)
              + f"   {drawn}/{len(cs)}")

    # ---- 4. cross-language candidates -----------------------------------
    # a comp with round-2 comments in some languages, and un-approved silent
    # siblings in others -> the silent ones inherit the note
    by_comp = collections.defaultdict(dict)
    for r in rows:
        by_comp[r["comp"]][r["lang"]] = r
    xlang = []
    for comp, langs in sorted(by_comp.items()):
        spoke = [L for L, r in langs.items() if r["r2"]]
        silent = [L for L, r in langs.items()
                  if not r["r2"] and (r["status"] or "") != "Approved"]
        if spoke and silent:
            xlang.append({"comp": comp, "commented_in": sorted(spoke),
                          "silent_unapproved": sorted(silent)})
    print(f"\nCROSS-LANGUAGE candidates: {len(xlang)} comps commented in one "
          f"language with un-approved silent siblings")
    for x in xlang[:40]:
        print(f"  {x['comp']:26s} said:{','.join(x['commented_in']):15s} "
              f"silent:{','.join(x['silent_unapproved'])}")
    if len(xlang) > 40:
        print(f"  ... and {len(xlang)-40} more")

    # ---- 5. repeated wording -------------------------------------------
    groups = collections.defaultdict(list)
    for r in rows:
        for c in r["r2"]:
            if len(norm(c["text"])) >= 12:
                groups[norm(c["text"])].append(f"{r['lang']}/{r['comp']}")
    rep = sorted(((k, v) for k, v in groups.items() if len(v) > 1),
                 key=lambda kv: -len(kv[1]))
    print(f"\nREPEATED comment text ({len(rep)} groups):")
    for k, v in rep[:25]:
        print(f"  {len(v):3d}x  {k[:70]!r}")
        print(f"        {', '.join(sorted(set(v))[:12])}")

    json.dump({"scope": [{k: r[k] for k in
                          ("lang", "tool", "comp", "name", "status",
                           "head_id", "stack_id")} | {"r2": r["r2"]}
                         for r in scope],
               "cross_language": xlang}, open(a.json, "w", encoding="utf-8"),
              indent=1, ensure_ascii=False)
    print(f"\nwrote {a.json}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
