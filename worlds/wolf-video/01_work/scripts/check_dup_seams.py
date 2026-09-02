#!/usr/bin/env python3
"""check_dup_seams.py LANG [FAMILY]

Catch the "seam duplication" defect: where one on-screen sentence is split
across two text layers, the aligner can hand the same words to both, so the
render reads "...dos modos de consulta / de consulta: tu eliges."

Only reports a duplicated seam when the ENGLISH pair does NOT have the same
overlap — the EN copy legitimately repeats itself in places (e.g. Range
Analyzer_4's headline "FEWER SKUs," is echoed by its body line).

Usage:  python 01_work/scripts/check_dup_seams.py ES WLCONNECT
"""
import json
import os
import re
import sys
import unicodedata
from collections import defaultdict

LANG = sys.argv[1] if len(sys.argv) > 1 else "ES"
FAM = sys.argv[2] if len(sys.argv) > 2 else "WLCONNECT"
WORK = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# The inventory name follows the family. This used to fall back to the CONNECT
# inventory for ANY unknown family, which silently seam-checked the wrong
# project - a checker must fail loudly rather than grade the wrong thing.
INV = {"WLCONNECT": "ae_inv3_WLCONNECT.json",
       "WLENABLE": "ae_inv3_WLENABLE.json"}[FAM]
MAXK, MINK = 5, 2


def words(s):
    s = (s or "").replace("\r", " ").replace("\n", " ").lower()
    s = "".join(c for c in unicodedata.normalize("NFD", s)
                if unicodedata.category(c) != "Mn")
    return [w for w in re.split(r"[^a-z0-9]+", s) if w]


def seams(texts):
    """{(ia, ib): k} for every tail(a)==head(b) overlap, longest k first."""
    out = {}
    for ia, ta in texts.items():
        wa = words(ta)
        if not wa:
            continue
        for ib, tb in texts.items():
            if ia == ib:
                continue
            wb = words(tb)
            if not wb:
                continue
            for k in range(min(MAXK, len(wa), len(wb)), MINK - 1, -1):
                if wa[-k:] == wb[:k]:
                    out[(ia, ib)] = k
                    break
    return out


def main():
    # Windows defaults stdout to cp1252: any accented or Cyrillic string in a
    # progress line kills the run *after* the real work is done.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    inv = json.load(open(f"{WORK}/{INV}", encoding="utf-8"))
    job = json.load(open(f"{WORK}/jobs/job_{LANG}_{FAM}.json", encoding="utf-8"))

    en_by_comp = defaultdict(dict)
    for c in inv["comps"]:
        for l in c["layers"]:
            t = l.get("text")
            txt = (t.get("text") if isinstance(t, dict) else None) or ""
            if txt:
                en_by_comp[c["name"]][l["index"]] = txt

    tr_by_comp = defaultdict(dict)
    for e in job["edits"]:
        tr_by_comp[e["comp"]][e["layerIndex"]] = e["newText"]

    findings = []
    for comp, tr in tr_by_comp.items():
        en_seams = seams(en_by_comp.get(comp, {}))
        for (ia, ib), k in seams(tr).items():
            if (ia, ib) in en_seams:
                continue          # EN repeats it too -> intentional
            dup = " ".join(words(tr[ia])[-k:])
            findings.append((comp, ia, ib, k, dup, tr[ia], tr[ib]))

    findings.sort(key=lambda f: (f[0], f[1]))
    label = None
    for comp, ia, ib, k, dup, ta, tb in findings:
        if comp != label:
            label = comp
            print(f"\n{comp.split('CAT+DATA_')[-1]}")
        print(f"  L{ia} tail == L{ib} head  ({k} words: \"{dup}\")")
        print(f"     L{ia}: {ta[:90]!r}")
        print(f"     L{ib}: {tb[:90]!r}")
    if not findings:
        print(f"{LANG}/{FAM}: no seam duplications (EN-repeats excluded)")
    else:
        print(f"\n{len(findings)} candidate seam(s). TRIAGE AID, not a verdict: "
              "confirm on the render first.\nOnly pairs that form ONE on-screen "
              "sentence are real (typically adjacent layer indices, e.g. a\n"
              "headline split across two layers). A body sentence and a stat "
              "label that happen to\nshare a phrase, or two headlines shown at "
              "different times, are false positives.")


if __name__ == "__main__":
    main()
