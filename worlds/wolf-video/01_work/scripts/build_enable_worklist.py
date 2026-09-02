#!/usr/bin/env python3
"""build_enable_worklist.py - the definitive WL ENABLE feedback work list.

    python 01_work/scripts/build_enable_worklist.py

Joins THREE independent sources, because none of them is sufficient alone:

  * status  (01_work/frameio/status_enable_0827.json) - the reviewer's own
    Approved / Needs Review verdict, read from file METADATA. This is what
    SCOPES the pass: an Approved video is not touched.
  * comments (01_work/frameio_comments_enable_0827.json) - what to change.
    Status and comments are independent: a comp can be un-approved with no
    comment, or Approved carrying one.
  * FORCED  - comps Thomas explicitly ordered across all six languages
    regardless of status (2026-08-27).

Writes 01_work/enable_worklist.json:
    [{lang, comp, short, file, file_id, status, forced, comments:[...]}]
"""
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]

# Thomas 2026-08-27: "Lubriscan Oil Analysis_4 and Technical Services_3 can be
# rerendered for all languages." Technical Services_3 is Needs Review in all six
# anyway; Lubriscan_4 is APPROVED in most and carries a comment only in ES, so
# this is an explicit override of the do-not-touch-approved rule for that comp.
FORCED = ["Technical Services_3", "Lubriscan Oil Analysis_4"]


def short(comp):
    """'..._HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_1' -> 'Co-Visits_1'."""
    m = re.search(r"HOME-ENABLE-[^_]+_(.+)$", comp)
    return m.group(1) if m else comp


def main():
    status = json.load(open(os.path.join(WORK, "frameio", "status_enable_0827.json"),
                            encoding="utf-8"))
    rows = json.load(open(os.path.join(WORK, "frameio_comments_enable_0827.json"),
                          encoding="utf-8"))

    # comments, keyed by file name, WOLF service/ENABLE only
    by_file = {}
    for c in rows:
        p = c.get("path") or []
        if len(p) < 3 or p[1] != "WOLF service" or p[2] != "ENABLE":
            continue
        # the UI checkmark - the reviewer has already closed these off
        if c.get("completed"):
            continue
        by_file.setdefault(c["file"], []).append(c)

    out = []
    for s in status:
        comp = s["file"][:-4]
        if comp.startswith(s["lang"] + "_"):
            comp = comp[len(s["lang"]) + 1:]
        sh = short(comp)
        forced = sh in FORCED
        approved = (s.get("status") == "Approved")
        if approved and not forced:
            continue
        cs = by_file.get(s["file"], [])
        out.append({
            "lang": s["lang"],
            "comp": comp,
            "short": sh,
            "file": s["file"],
            "file_id": s["file_id"],
            "status": s.get("status"),
            "forced": forced,
            "n_comments": len(cs),
            "n_drawn": sum(1 for c in cs if c.get("annotation_raw")),
            "comments": [{
                "id": c.get("id"),
                "t": c.get("timestamp"),
                "author": c.get("author"),
                "text": " ".join((c.get("text") or "").split()),
                "drawn": bool(c.get("annotation_raw")),
            } for c in sorted(cs, key=lambda x: (x.get("timestamp") or 0))],
        })

    out.sort(key=lambda r: (LANGS.index(r["lang"]) if r["lang"] in LANGS else 9,
                            r["comp"]))
    path = os.path.join(WORK, "enable_worklist.json")
    json.dump(out, open(path, "w", encoding="utf-8"), indent=1, ensure_ascii=False)

    print(f"work list: {len(out)} comps, "
          f"{sum(r['n_comments'] for r in out)} open comments, "
          f"{sum(r['n_drawn'] for r in out)} of them drawn")
    for L in LANGS:
        rs = [r for r in out if r["lang"] == L]
        f = sum(1 for r in rs if r["forced"] and r["status"] == "Approved")
        print(f"  {L}: {len(rs):>3} comps  "
              f"{sum(r['n_comments'] for r in rs):>3} comments"
              + (f"  (+{f} forced-approved)" if f else ""))
    silent = [r for r in out if not r["n_comments"] and not r["forced"]]
    if silent:
        print(f"\n{len(silent)} un-approved comp(s) with NO comment "
              "(silent withholding - needs a human look):")
        for r in silent:
            print(f"  {r['lang']} {r['short']}")
    print(f"\nwrote {os.path.relpath(path, os.path.dirname(WORK))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
