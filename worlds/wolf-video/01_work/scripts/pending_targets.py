#!/usr/bin/env python3
"""Compact per-language authoring input: for every PENDING unit print its key,
the EN emphasis pattern, and the target text.

The full pending_worksheet.py output is ~850 lines per language, most of it
section context that is identical across languages. Once the emphasis DECISION
is made for one language, the only thing that changes is which target-language
phrase carries it - so this prints just that, one unit per block.

    ukey
      EN  [A]chunk [B]chunk ...
      xx  <target text, newlines shown as \\n>

Usage: pending_targets.py LANG [FAMKEY]
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_jobs import (FAMILIES, nl, norm, _recurse, distinct_styles,  # noqa: F401
                        style_key, clean_target)

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    lang = sys.argv[1]
    fam = sys.argv[2] if len(sys.argv) > 2 else "WLENABLE"
    pend = f"{WORK}/jobs/PENDING_{lang}_{fam}.txt"
    if not os.path.exists(pend):
        raise SystemExit(f"no {pend} - run build_jobs.py {lang} {fam} first")

    key = en = tgt = None
    n = 0
    for line in open(pend, encoding="utf-8"):
        line = line.rstrip("\n")
        if ": needs seg/runs override" in line or line.endswith(": UNPLACED"):
            if key:
                n += 1
                print(f"{key}\n  EN {en}\n  {lang} {tgt}\n")
            key = line.split(":")[0] if ": needs" in line else line[: -len(": UNPLACED")]
            key = line.split(": needs seg/runs override")[0] if ": needs" in line else key
            en = tgt = "(none)"
        elif line.startswith("   EN: "):
            en = line[7:]
        elif line.startswith("   ES: ") or line.startswith(f"   {lang}: "):
            tgt = line.split(": ", 1)[1]
    if key:
        n += 1
        print(f"{key}\n  EN {en}\n  {lang} {tgt}\n")
    print(f"# {n} pending units")


if __name__ == "__main__":
    main()
