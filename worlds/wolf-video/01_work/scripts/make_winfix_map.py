#!/usr/bin/env python3
"""Build the id -> local-path relink map for the ENABLE _WINFIX master.

Every unresolved footage item in the collected ENABLE project still points at
the designer's own machine
("C:/Users/kayleevermeiren/Library/CloudStorage/Dropbox-.../..."), because AE
never rewrote those references to the copies it collected into (Footage). So the
fix is not a path-length trick - it is a straight relink of each item onto the
collected file.

Matching is by LONGEST COMMON PATH SUFFIX, not by basename alone: several assets
share a basename across folders (WL_AMF_2026_Service Totem_Language buttons.ai
appears three times, the 495383 clip twice), and picking the wrong copy would
silently swap artwork. A basename that matches exactly one local file is
unambiguous; where several match, the candidate sharing the most trailing path
components with the original wins, and ties are reported rather than guessed.

Also flags candidates whose absolute path would exceed the Windows 260-char
limit, since those need a shorter route (the C:\\wv junction) instead.

Input:  01_work/ae_probe_missing.json   (from ae_probe_missing.jsx)
Output: 01_work/winfix_map_enable.json  {"relinks":[{"id":..,"path":..}], ...}
"""
import json
import os
import sys

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WORK)
PKG = os.path.join(ROOT, "00_source", "aep_sources",
                   "EN_WL_AMF_2026_360 Tree_Enable pillar folder")
FOOTAGE = os.path.join(PKG, "(Footage)")
# the junction keeps the deepest "Imported comps" chains under the 260-char cap
SHORT_PKG = "C:/wv/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder"
MAXLEN = 259


def parts(p):
    return [x for x in p.replace("\\", "/").split("/") if x]


def suffix_score(a, b):
    """How many trailing path components a and b share (case-insensitive)."""
    pa, pb = [x.lower() for x in parts(a)], [x.lower() for x in parts(b)]
    n = 0
    while n < min(len(pa), len(pb)) and pa[-1 - n] == pb[-1 - n]:
        n += 1
    return n


def main():
    probe = json.load(open(f"{WORK}/ae_probe_missing.json", encoding="utf-8"))

    by_base = {}
    for dirpath, _dirs, files in os.walk(FOOTAGE):
        for fn in files:
            by_base.setdefault(fn.lower(), []).append(os.path.join(dirpath, fn))

    relinks, unmatched, ambiguous, toolong = [], [], [], []
    for it in probe["items"]:
        orig = it["path"] or ""
        base = os.path.basename(orig.replace("\\", "/")).lower()
        cands = by_base.get(base, [])
        if not cands:
            unmatched.append({"id": it["id"], "name": it["name"], "orig": orig})
            continue
        if len(cands) == 1:
            best = cands[0]
        else:
            scored = sorted(((suffix_score(orig, c), c) for c in cands), reverse=True)
            if len(scored) > 1 and scored[0][0] == scored[1][0]:
                ambiguous.append({"id": it["id"], "name": it["name"], "orig": orig,
                                  "candidates": [c for _s, c in scored]})
                continue
            best = scored[0][1]

        rel = os.path.relpath(best, PKG).replace("\\", "/")
        short = f"{SHORT_PKG}/{rel}"
        if len(short) > MAXLEN:
            toolong.append({"id": it["id"], "name": it["name"],
                            "path": short, "len": len(short)})
            continue
        relinks.append({"id": it["id"], "name": it["name"], "path": short})

    out = {"relinks": relinks, "unmatched": unmatched,
           "ambiguous": ambiguous, "toolong": toolong}
    with open(f"{WORK}/winfix_map_enable.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    print(f"missing items      : {probe['missing']}")
    print(f"  relinkable       : {len(relinks)}")
    print(f"  ambiguous        : {len(ambiguous)}")
    print(f"  no local file    : {len(unmatched)}")
    print(f"  path >{MAXLEN} chars : {len(toolong)}")
    for label, rows in (("AMBIGUOUS", ambiguous), ("UNMATCHED", unmatched),
                        ("TOO LONG", toolong)):
        for r in rows[:8]:
            print(f"  {label}: {r['name']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
