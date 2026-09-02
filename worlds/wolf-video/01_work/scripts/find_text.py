#!/usr/bin/env python3
"""find_text.py LANG FAM [--comp SUBSTR] PHRASE...

Locate the layer that renders a given phrase, so a reviewer note ("replace X by
Y" on comp N) can be turned into an `overrides.json` entry without guessing.

Prints the override KEY, the current rendered text, and whether an override
already exists for that key — which matters because an override WINS over the
deck, so editing the deck under a live override changes nothing.

    python 01_work/scripts/find_text.py FR WLCONNECT --comp "Reco Tool_4" "routinières"
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(ROOT, "01_work")


def norm(s):
    s = str(s or "")
    s = s.replace("’", "'").replace("‘", "'")
    s = s.replace("“", '"').replace("”", '"')
    s = s.replace(" ", " ").replace("–", "-").replace("—", "-")
    return re.sub(r"[\s\r\n\x03]+", " ", s).strip().lower()


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    args = sys.argv[1:]
    if len(args) < 3:
        raise SystemExit(__doc__)
    lang, fam = args[0], args[1]
    comp_filter = None
    rest = []
    i = 2
    while i < len(args):
        if args[i] == "--comp":
            comp_filter = args[i + 1]
            i += 2
            continue
        rest.append(args[i])
        i += 1

    job = json.load(open(f"{WORK}/jobs/job_{lang}_{fam}.json", encoding="utf-8"))
    ov_path = f"{WORK}/overrides.json"
    ov = json.load(open(ov_path, encoding="utf-8")) if os.path.exists(ov_path) else {}

    # An override key is "{deliverable comp}|{comp the layer lives in}|L{idx}".
    # Most edited layers sit in a SHARED precomp (Reco Tool_Benefits_EN is used by
    # several deliverables), so the owning comp cannot be read off the edit - it
    # has to come from the nesting, or the key silently addresses nothing.
    inv_path = f"{WORK}/ae_inv3_{fam}.json"
    owners = {}
    if os.path.exists(inv_path):
        inv = json.load(open(inv_path, encoding="utf-8"))
        by_name = {c["name"]: c for c in inv["comps"]}

        def nested(name, seen):
            out = set()
            c = by_name.get(name)
            if not c or name in seen:
                return out
            seen.add(name)
            for L in c["layers"]:
                sc = L.get("sourceComp")
                if sc:
                    out.add(sc)
                    out |= nested(sc, seen)
            return out

        for c in inv["comps"]:
            if "_HOME-CONNECT-" not in c["name"] and "_HOME-ENABLE-" not in c["name"]:
                continue
            owners.setdefault(c["name"], set()).add(c["name"])
            for sub in nested(c["name"], set()):
                owners.setdefault(sub, set()).add(c["name"])

    for phrase in rest:
        p = norm(phrase)
        print(f"\n=== {phrase!r} ===")
        hits = 0
        for e in job["edits"]:
            comp = e.get("comp") or ""
            cur = e.get("newText") or ""
            if p not in norm(cur):
                continue
            secs = sorted(owners.get(comp, {comp}))
            if comp_filter and not any(comp_filter in s for s in secs):
                continue
            hits += 1
            ki = e.get("keyIndex")
            suffix = f"|L{e['layerIndex']}" + (f"|K{ki}" if ki else "")
            shown = re.sub(r"[\r\n\x03]+", " / ", cur)
            print(f"  lives in : {comp}")
            print(f"  text     : {shown[:300]}")
            print(f"  source   : {e.get('source')}")
            for sec in secs:
                key = f"{sec}|{comp}{suffix}"
                has = lang in (ov.get(key) or {})
                mark = "HAS-OVERRIDE" if has else "no override"
                print(f"    key: {key}   [{mark}]")
            if len(secs) > 1:
                print(f"    NB shared by {len(secs)} deliverables - a change here "
                      f"affects all of them unless keyed per comp")
        if not hits:
            print("  (no layer renders this phrase)")


if __name__ == "__main__":
    main()
