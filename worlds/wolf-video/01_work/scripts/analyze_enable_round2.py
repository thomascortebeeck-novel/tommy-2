#!/usr/bin/env python3
"""Scope + pattern analysis for the WL ENABLE round-2 feedback pass.

Input:  01_work/frameio/enable_round3_0831.json   (pillar_round.py ENABLE sweep)
Output: 01_work/enable_r2_worklist.json           (the scope, as a FILE not a paragraph)
        stdout: status table, round split, drawn-comment proof, cross-language patterns

Three things this exists to get right, all of them documented failures:

- **Scope by the HEAD version's review status, not by "has comments".** On a
  version-stacked tree every walker returns a row per MEMBER; the status a
  reviewer set belongs to the cut they were looking at = head_version. Approved
  files are left completely alone.
- **Separate round 1 from round 2 by created_at, not by on_head.** 69 of the 186
  files were never re-delivered on 2026-08-29 ("already current"), so their head
  is still v1 and every round-1 comment sits on the head. Reading on_head would
  put ~200 already-actioned comments back on the work list.
- **PROVE the sweep captured drawings before concluding a round has none.**
  "no drawings" and "sweep lost the drawings" both return zero. Round 1 being
  non-zero in the SAME file is what licenses trusting a zero in round 2.
"""
import collections
import datetime
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.dirname(HERE)
SRC = os.path.join(WORK, "frameio", "enable_round3_0831.json")
OUT = os.path.join(WORK, "enable_r2_worklist.json")
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]

# The ENABLE v2 delivery (upload_versions_enable.py --go). Comments written
# after this are feedback on v2 = this round's work.
DELIVERY = datetime.datetime(2026, 8, 29, 16, 0, tzinfo=datetime.timezone.utc)


def ts(s):
    if not s:
        return None
    return datetime.datetime.fromisoformat(s.replace("Z", "+00:00"))


def comp_of(name):
    """'DE_WL_AMF26_..._Co-Visits_3.mp4' -> 'Co-Visits_3'."""
    stem = name.rsplit(".", 1)[0]
    parts = stem.split("_")
    return "_".join(parts[-2:]) if len(parts) >= 2 else stem


def main():
    rows = json.load(open(SRC, encoding="utf-8"))
    print(f"{len(rows)} ENABLE files\n")

    # ---- head review status -------------------------------------------------
    per = collections.defaultdict(collections.Counter)
    for r in rows:
        per[r["lang"]][r.get("status") or "(none)"] += 1
    keys = sorted({k for v in per.values() for k in v})
    print("HEAD review status (the cut the reviewer is looking at):")
    print("  " + "lang".ljust(6) + "".join(k.rjust(15) for k in keys))
    for L in LANGS:
        print("  " + L.ljust(6) + "".join(str(per[L][k] or "-").rjust(15) for k in keys))

    # ---- round split + drawing proof ---------------------------------------
    rnd = collections.Counter()
    drawn = collections.Counter()
    for r in rows:
        for c in r["comments"]:
            t = ts(c.get("created_at"))
            k = 2 if (t and t > DELIVERY) else 1
            rnd[k] += 1
            if c.get("annotation_raw"):
                drawn[k] += 1
    print(f"\nComments: {sum(rnd.values())} total")
    for k in (1, 2):
        n = rnd[k]
        d = drawn[k]
        pct = f"{100*d//n}%" if n else "-"
        print(f"  round {k}: {n:4d}  of which drawn {d:4d} ({pct})")
    if rnd[1] and not drawn[1]:
        print("  !! round 1 has ZERO drawings -> the SWEEP is broken, not the round."
              "  Re-fetch before triaging anything.")

    # ---- the work list ------------------------------------------------------
    # Scope = files whose HEAD is not Approved. A Needs Review file with no new
    # comment is still in scope: reviewers stop writing once they have made a
    # point in one language, and the silence is the cross-reference.
    work, approved_with_new = [], []
    for r in rows:
        new = [c for c in r["comments"]
               if (ts(c.get("created_at")) or DELIVERY) > DELIVERY]
        st = r.get("status")
        rec = {
            "lang": r["lang"], "tool": r["tool"], "file": r["name"],
            "comp": comp_of(r["name"]), "status": st,
            "stack_id": r.get("stack_id"), "head_id": r.get("head_id"),
            "versions": len(r.get("members") or []),
            "new_comments": new,
        }
        if st == "Approved":
            if new:
                approved_with_new.append(rec)
            continue
        work.append(rec)

    print(f"\nWORK LIST (head status is not Approved): {len(work)} comps")
    print("  " + "lang".ljust(6) + "comps".rjust(7) + "new comments".rjust(14)
          + "  comps w/ new".rjust(15) + "  silent (no new)".rjust(17))
    for L in LANGS:
        w = [x for x in work if x["lang"] == L]
        wc = [x for x in w if x["new_comments"]]
        print("  " + L.ljust(6) + str(len(w)).rjust(7)
              + str(sum(len(x["new_comments"]) for x in w)).rjust(14)
              + str(len(wc)).rjust(15) + str(len(w) - len(wc)).rjust(17))

    if approved_with_new:
        print(f"\n!! {len(approved_with_new)} APPROVED comp(s) carry a NEW comment "
              "- approval may be contingent. Decide each with Thomas, do not "
              "silently include or exclude:")
        for r in approved_with_new:
            for c in r["new_comments"]:
                print(f"   {r['lang']} {r['comp']:26s} @{c.get('timestamp')}  "
                      f"{(c.get('text') or '')[:90]}")

    # ---- cross-language pattern: same comp flagged in several languages -----
    bycomp = collections.defaultdict(set)
    for r in work:
        if r["new_comments"]:
            bycomp[r["comp"]].add(r["lang"])
    multi = sorted(((len(v), k, v) for k, v in bycomp.items()), reverse=True)
    print("\nCROSS-LANGUAGE CLASSES (same comp flagged in >=2 languages this round)")
    print("  a class is fixed once and applied to every NON-approved instance")
    status_by = {}
    for r in rows:
        status_by[(r["lang"], comp_of(r["name"]))] = r.get("status") or "?"
    for n, comp, langs in multi:
        if n < 2:
            continue
        cells = []
        for L in LANGS:
            st = status_by.get((L, comp), "-")
            mark = {"Approved": "a", "Needs Review": "r"}.get(st, "?")
            if L in langs:
                mark = mark.upper() if mark != "?" else "!"
            cells.append(mark)
        print(f"  {n}  {comp:28s} " + " ".join(c.rjust(2) for c in cells)
              + "     (" + " ".join(LANGS) + ")")

    json.dump(work, open(OUT, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"\nwrote {OUT}  ({len(work)} comps, "
          f"{sum(len(x['new_comments']) for x in work)} new comments)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
