#!/usr/bin/env python3
"""Authoring worksheet for PENDING units: per unit show ukey, style-letter
alphabet (distinct styles in order of appearance), EN text sliced per run with
its letter, and the section's target-language blocks.

Usage: pending_worksheet.py LANG FAMKEY > worksheet.txt
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_jobs import (FAMILIES, KEEP, nl, norm, _recurse, distinct_styles,
                        style_key, clean_target)

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    # Windows defaults stdout to cp1252: any accented or Cyrillic string in a
    # progress line kills the run *after* the real work is done.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    lang, famkey = sys.argv[1], sys.argv[2]
    cfg = FAMILIES[famkey]
    master = json.load(open(f"{WORK}/translations_master.json", encoding="utf-8"))[cfg["master_key"]]
    inv = json.load(open(cfg["inv"], encoding="utf-8"))
    overrides = json.load(open(f"{WORK}/overrides.json", encoding="utf-8"))

    by_id = {c["id"]: c for c in inv["comps"]}
    by_name = {}
    for c in inv["comps"]:
        by_name.setdefault(c["name"], c)

    pending_keys = set()
    ptxt = open(f"{WORK}/jobs/PENDING_{lang}_{famkey}.txt", encoding="utf-8").read()
    for m in re.finditer(r"^([^\s|][^|\n]*\|[^|\n]+\|L\d+(?:\|K\d+)?):", ptxt, re.M):
        pending_keys.add(m.group(1).split(":")[0])

    seen = set()
    for sec in cfg["sections"]:
        comp = by_name.get(sec)
        if comp is None:
            continue
        units = []
        _recurse(inv, comp, seen, units, by_id, by_name)
        sec_master = master.get(sec, {"blocks": []})
        printed_blocks = False
        for u in units:
            ukey = f"{sec}|{u['comp']}|L{u['layerIndex']}" + (f"|K{u['keyIndex']}" if u["keyIndex"] else "")
            if ukey not in pending_keys:
                continue
            if not printed_blocks:
                print(f"\n{'='*100}\nSECTION {sec} — {lang} blocks:")
                for bi, b in enumerate(sec_master["blocks"]):
                    print(f"  [{bi}] EN: {json.dumps(b.get('en'), ensure_ascii=False)}")
                    print(f"      {lang}: {json.dumps(b.get(lang), ensure_ascii=False)}")
                printed_blocks = True
            print(f"\n>>> {ukey}")
            dst = distinct_styles(u)
            letters = {style_key(st): chr(65 + i) for i, st in enumerate(dst)}
            for i, st in enumerate(dst):
                print(f"    style {chr(65+i)}: {st['font']}@{round(st['size'])} lead={st.get('leading')} col={st.get('color')}")
            raw = u["text"]
            for r in (u["runs"] or []):
                Lt = letters[style_key(r)]
                print(f"    [{Lt}] {json.dumps(raw[r['s']:r['e']], ensure_ascii=False)}")


if __name__ == "__main__":
    main()
