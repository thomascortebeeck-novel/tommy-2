#!/usr/bin/env python3
"""Rebuild run-logs/ch_masters_reconciliation.json from CURRENT pipeline state.

This file classifies every Champion deliverable as queueable / asset-blocked /
not-in-inventory, and CH_VIDEO_TRACKER reads it to colour its status cells.  It
had been hand-built on 12 Aug and never regenerated, so by 13 Aug it was
telling us 21 comps were "not in our project files - need client aep" -- 126
deliverables shown as blocked on the client.  All 21 exist.  Two naming facts
defeated the hand check:

  * AE comp names may contain "/" where the exported file name has "_":
    master `...5W30  C2_C3_10` is comp `...5W30  C2/C3_10`.  Sanitise BOTH
    sides before comparing (SAN below), never compare raw.
  * The designer renamed `EN_CH_OEM SPECIFIC 80W90_*` to `EN_CH_PRO MTF
    80W90_*` in the 12-Aug package, after the hand check was written.

Being wrong in this direction is expensive: it invents a client dependency that
does not exist and hides work we could already do.  So it is derived, not typed.

    python scripts/make_reconciliation.py [--print]

Then regenerate the overview with:  python scripts/make_tracker.py
"""
import glob
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

SAN = lambda s: re.sub(r'[\\/:*?"<>|]', "_", str(s))

# One category's export set.  Champion product display is the default because
# it is the only one delivered so far; Wolf products and Champion services get
# their own sibling folders under packages/EN-masters and their own run:
#
#     python scripts/make_reconciliation.py --masters packages/EN-masters/WL_product_display \
#         --out run-logs/wl_masters_reconciliation.json
#
# Keep one output file per category -- merging them would hide which category a
# blocked master belongs to, and that is the first thing you need to know.
MASTERS = "packages/EN-masters/CH_product_display"
OUT = "run-logs/ch_masters_reconciliation.json"


def masters():
    """Wolf's own export set = the deliverable list.  Archive/ is superseded."""
    out = set()
    for dp, _dn, fn in os.walk(MASTERS):
        parts = dp.replace("\\", "/").split("/")
        if "Archive" in parts:
            continue
        for f in fn:
            if f.lower().endswith(".mp4"):
                out.add(os.path.splitext(f)[0])
    return sorted(out)


def _walk(d):
    out = []
    if isinstance(d, dict):
        for v in d.values():
            out += _walk(v)
    elif isinstance(d, list):
        for v in d:
            if isinstance(v, dict) and "comp" in v:
                out.append(v)
            else:
                out += _walk(v)
    return out


def comps():
    """Every comp name reachable in the Champion inventories, sanitised."""
    out = set()
    for f in glob.glob("inventory/CH_*.json"):
        if os.path.basename(f).startswith("_"):
            continue                       # scratch/probe files, not inventories
        try:
            d = json.load(open(f, encoding="utf-8"))
        except Exception:
            continue
        for it in _walk(d):
            out.add(SAN(it.get("comp", "")))
            for u in (it.get("usages") or []):
                out.add(SAN(u.get("root", "")))
    out.discard("")
    return out


def proxied():
    """Footage item names proxies.txt can already resolve at render time."""
    out = set()
    for ln in open("scripts/proxies.txt", encoding="utf-8"):
        ln = ln.strip()
        if ln and not ln.startswith("#") and "=" in ln:
            out.add(ln.split("=", 1)[0].strip().lower())
    return out


def missing_after_proxies():
    p = "inventory/_missing_by_comp.json"
    if not os.path.exists(p):
        return {}
    prox, out = proxied(), {}
    for r in json.load(open(p, encoding="utf-8")):
        left = [m for m in r.get("missing", []) if m.lower() not in prox]
        if left:
            out[SAN(r["comp"])] = left
    return out


def main():
    global MASTERS, OUT
    if "--masters" in sys.argv:
        MASTERS = sys.argv[sys.argv.index("--masters") + 1]
    if "--out" in sys.argv:
        OUT = sys.argv[sys.argv.index("--out") + 1]
    if not os.path.isdir(MASTERS):
        print("no such master set: %s" % MASTERS)
        return 2
    have, miss = comps(), missing_after_proxies()
    cats = {"queueable": [], "asset-blocked": [], "not-in-inventory": []}
    for m in masters():
        if m not in have:
            cats["not-in-inventory"].append(m)
        elif m in miss:
            cats["asset-blocked"].append(m)
        else:
            cats["queueable"].append(m)

    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(cats, fh, ensure_ascii=False, indent=1)

    print("%s -> %s" % (MASTERS, OUT))
    print("masters: %d" % sum(len(v) for v in cats.values()))
    for k in ("queueable", "asset-blocked", "not-in-inventory"):
        print("  %-18s %d" % (k, len(cats[k])))
    if "--print" in sys.argv:
        for k in ("asset-blocked", "not-in-inventory"):
            for c in cats[k]:
                print("  %-18s %-46s %s" % (k, c[:46], miss.get(c, [])[:3]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
