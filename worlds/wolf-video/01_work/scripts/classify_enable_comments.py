#!/usr/bin/env python3
"""classify_enable_comments.py -- lane-classify the WL ENABLE Frame.io sweep.

Triage aid ONLY. The lane a comment lands in decides WHERE it gets fixed
(overrides.json wording vs _fit knob vs out-of-pipeline), so getting it wrong
costs a render. The DRAWING is the authority (show_annotation.py), not this
regex -- most ENABLE feedback is drawn.

Scope rules baked in, because each one was a real trap:
  - WOLF service only. The sibling "Champion service/ENABLE" tree has 137
    comments on videos this repo has no sources for.
  - a comment is OPEN unless completed_at is set (the v4 field is completed_at,
    NOT "completed" -- reading the latter returns None for every comment and
    silently marks the whole sweep unresolved).
  - a comp whose every comment is a bare "ok"/"all good" is APPROVED; that is
    how the IT reviewer signals sign-off, and those comps must not be touched.
"""
import collections
import json
import os
import re
import sys

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OK = re.compile(r"^(ok|okay|ok\.|all good)$", re.I)

LANES = [
    # (lane, where it is fixed, pattern)
    ("audio",      "OUT OF PIPELINE - raise with Thomas",
     r"\b(sound|audio)\b"),
    ("art",        "OUT OF PIPELINE - design change, raise with Thomas",
     r"\b(icons? should be changed|background animation|too bright)\b"),
    ("container",  "_fit: container edge / maxRightPx / lineWiden",
     r"(overlap\w*\s+(the\s+)?(white|light)?\s*box|out of the box|coming off|"
     r"off the (light|white) box|not enough space with sides|"
     r"overlapping (with )?the icon|doesn't overlap|avoid overlaps|"
     r"stay(ing)? within|fit in the (white|light) box|too on the edge)"),
    ("vcentre",    "_fit: recenterY / matchEnHeight",
     r"(middle of the icon|vertically (centered|align)|align.*vertical|"
     r"centered in the text block|equal spacing|middle of the icons)"),
    ("fontsize",   "_fit: group size / minFontScale",
     r"(increase the font size|increase font size|decrease font size|"
     r"reduce the font size|font size|larger|largest possible|barely readable|"
     r"much smaller)"),
    ("linebreak",  "_fit: reflow / authored line breaks",
     r"(line break|line brake|redistribute|next line|wrong line|other line|"
     r"one line up|stay in one line|on the second line|adjust text|"
     r"text distribut|randomly arranged|can be split|enlarged in order to fit|"
     r"can fit in the second line)"),
    ("wording",    "overrides.json wording payload",
     r"(replace|replate|remove|delete|change .* to|should become|"
     r"should read|just stop at|can stop at|title on the top is|"
     r"bolden|in bold)"),
]


def comp(name):
    return re.sub(r"^[A-Z]{2}_WL_AMF26_360Tree_HOME-ENABLE-"
                  r"(TECH SUP\+CONSULT|TRAINING)_", "", name).replace(".mp4", "")


def lane(text):
    t = " ".join((text or "").split())
    hits = [ln for ln, _, pat in LANES if re.search(pat, t, re.I)]
    return hits or ["unclassified"]


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        WORK, "frameio", "comments_enable_0827.json")
    rows = json.load(open(src, encoding="utf-8"))
    rows = [r for r in rows if len(r["path"]) > 1 and r["path"][1] == "WOLF service"]

    by_comp = collections.defaultdict(list)
    for r in rows:
        by_comp[(r["path"][0], comp(r["file"]))].append(r)

    approved, work = [], []
    for k, v in by_comp.items():
        if all(OK.match(" ".join(c["text"].split())) or c["completed"] for c in v):
            approved.append(k)
        else:
            work.append(k)

    tally = collections.Counter()
    per_lang = collections.defaultdict(collections.Counter)
    out = []
    for (lang, cmp_), v in sorted(by_comp.items()):
        if (lang, cmp_) in approved:
            continue
        for c in v:
            t = " ".join(c["text"].split())
            if OK.match(t) or c["completed"]:
                continue
            lns = lane(t)
            for ln in lns:
                tally[ln] += 1
                per_lang[lang][ln] += 1
            out.append({"lang": lang, "comp": cmp_, "lanes": lns,
                        "author": c["author"], "timestamp": c["timestamp"],
                        "drawn": bool(c["annotation_raw"]), "text": t,
                        "id": c["id"], "file": c["file"]})

    print(f"comps carrying comments : {len(by_comp)}")
    print(f"  APPROVED (ok-only)    : {len(approved)}  {sorted(approved)}")
    print(f"  WORK LIST             : {len(work)}")
    print(f"actionable comments     : {len(out)}\n")
    print("lane totals (a comment can hit several lanes):")
    for ln, _, _ in LANES + [("unclassified", "", "")]:
        if tally[ln]:
            where = next((w for n, w, _ in LANES if n == ln), "")
            print(f"  {ln:12s} {tally[ln]:4d}   {where}")
    print("\nper language:")
    langs = ["ES", "FR", "NL", "IT", "DE", "RU"]
    names = [ln for ln, _, _ in LANES] + ["unclassified"]
    print("  " + "lane".ljust(13) + "".join(l.rjust(5) for l in langs))
    for ln in names:
        if tally[ln]:
            print("  " + ln.ljust(13)
                  + "".join(str(per_lang[l][ln] or "").rjust(5) for l in langs))

    dst = os.path.join(WORK, "enable_comment_inventory.json")
    json.dump(out, open(dst, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"\nwrote {dst}")


if __name__ == "__main__":
    main()
