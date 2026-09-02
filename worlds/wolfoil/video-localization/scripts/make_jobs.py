#!/usr/bin/env python3
"""Build the production job list from the inventory.

One job = one comp in one language.  The job list is also where the
deliverable decision lives: several root comps are working versions
(`-REVIEWCOMP`) or long design compositions, and they account for roughly a
third of the programme's render time.  Excluding them is the cheapest
schedule lever available, so the rule is explicit and reviewable here rather
than buried in a loop.

    python scripts/make_jobs.py --langs NL,FR,ES,IT,DE,RU --out jobs.json
    python scripts/make_jobs.py --langs NL --include "E-PULSE MULTI" --estimate
"""
import argparse
import collections
import json
import os
import re

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INV = os.path.join(BASE, "inventory")
CONFIG = os.path.join(BASE, "scripts", "ae_inventory_config.txt")
MISSING = os.path.join(INV, "_missing_by_comp.json")
PROXIES = os.path.join(BASE, "scripts", "proxies.txt")

# Root comps that are not deliverable videos.  Pending confirmation from Wolf
# Oil -- see the third ask in EMAIL-FREEZE-AND-TRANSLATIONS.md.
NOT_DELIVERABLE = re.compile(r"REVIEWCOMP|^header-|_TEST$|\bOLD\b|\bCOPY\b|WIP",
                             re.I)

# A delivered video is named for its frame, and the client's own share proves
# the shape: `EN_CH_E-PULSE MULTI E-ATF FLUID_12`, `EN_CH_COOLANT_1-PURPOSE`,
# `WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_6`.  The trailing frame
# number is the whole test.
#
# It matters because a "root comp with text" is not the same thing as a video.
# The masters leave plenty of building blocks unparented -- the section
# templates (`_KEY BENEFITS`), the floating product names (`ANTIFREEZE G12+
# LL`), the nav buttons (`Button_Language_DE`), and per-frame sub-comps like
# `..._4_title` which sits beside the real `..._4`.  All of them carry text and
# all would render into a 20-second clip of one word.  On the renderable set
# that is 75 of 96 comps: six languages of noise, and a client review of it.
FRAME_NAMED = re.compile(r"_\d+(-[A-Za-z0-9&+ ]+)?$")
# Our own relinked duplicates of client projects.  They carry the same comps,
# so including them alongside the originals would double every estimate.
WORKING_COPIES = {"CH_e_pulse", "WL_Connect_pillar"}
# seconds of wall clock per megapixel-second of finished video, calibrated on
# two measured end-to-end runs (Champion 1920x1707, Wolf 2160x3840)
RATE = 3.45


def project_paths():
    paths = {}
    for line in open(CONFIG, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "|" in line:
            slug, p = line.split("|", 1)
            paths[slug.strip()] = p.strip()
    return paths


def blocked_comps():
    """(project, comp) pairs that cannot render for want of artwork.

    A comp whose footage is missing fails in 0.0 s with no message (rule 4),
    so queueing it costs an AE launch and produces a failure that looks like a
    pipeline fault.  `ae_missing_by_comp.jsx` already worked out what each comp
    actually reaches; a stand-in declared in proxies.txt counts as present.
    Returns None if that scan has never been run, so the filter fails open.
    """
    if not os.path.exists(MISSING):
        return None
    proxied = set()
    if os.path.exists(PROXIES):
        for line in open(PROXIES, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                name, rel = line.split("=", 1)
                full = rel if os.path.isabs(rel) else os.path.join(BASE, rel)
                if os.path.exists(full):
                    proxied.add(name.strip())
    out = set()
    for m in json.load(open(MISSING, encoding="utf-8")):
        unmet = [f for f in m["missing"]
                 if f not in proxied and os.path.basename(f) not in proxied]
        if unmet:
            out.add((m["project"], m["comp"]))
    return out


def spread(jobs):
    """Reorder so an interrupted run still covers every product and language.

    Straight inventory order renders one product to completion first, which is
    the worst shape for a review set: stop it early and the client sees one
    product six times and nothing else.  Round-robin over (project, product)
    instead, keeping a comp's languages adjacent so QC still compares each
    language against the first render of the same comp.
    """
    groups = collections.OrderedDict()
    for j in jobs:
        # "EN_CH_PRO RACING 0W-40 MS_7" -> the product, without the frame number
        product = re.sub(r"_\d+[A-Za-z-]*$", "", j["comp"])
        groups.setdefault((j["project"], product), []).append(j)
    out, keys = [], list(groups)
    while keys:
        for k in list(keys):
            g = groups[k]
            take, n = [], 0
            while g and (not take or g[0]["comp"] == take[0]["comp"]):
                take.append(g.pop(0))
                n += 1
            out.extend(take)
            if not g:
                keys.remove(k)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--projects", default="")
    ap.add_argument("--langs", default="NL")
    ap.add_argument("--include", default="", help="only comps matching this")
    ap.add_argument("--all", action="store_true",
                    help="include working/design comps too")
    ap.add_argument("--renderable", action="store_true",
                    help="drop comps whose footage is missing (rule 4)")
    ap.add_argument("--frames", action="store_true",
                    help="only comps named as a delivery frame (see FRAME_NAMED)")
    ap.add_argument("--spread", action="store_true",
                    help="round-robin products so a partial run covers all")
    ap.add_argument("--out", default="jobs.json")
    ap.add_argument("--estimate", action="store_true")
    args = ap.parse_args()

    paths = project_paths()
    slugs = ([s.strip() for s in args.projects.split(",") if s.strip()]
             or [s for s in paths if s not in WORKING_COPIES])
    langs = [l.strip().upper() for l in args.langs.split(",") if l.strip()]
    inc = re.compile(args.include, re.I) if args.include else None
    blocked = blocked_comps() if args.renderable else None
    if args.renderable and blocked is None:
        print("  ! no inventory/_missing_by_comp.json - not filtering")

    jobs, skipped, noart, notframe, cost = [], [], [], [], 0.0
    for slug in slugs:
        p = os.path.join(INV, slug + ".json")
        if not os.path.exists(p):
            continue
        doc = json.load(open(p, encoding="utf-8"))
        with_text = set()
        for l in doc["layers"]:
            for u in l["usages"]:
                with_text.add(u["root"])
        for c in doc["comps"]:
            if c["key"] not in with_text:
                continue
            if inc and not inc.search(c["name"]):
                continue
            if not args.all and NOT_DELIVERABLE.search(c["name"]):
                skipped.append((slug, c["name"], c["duration"]))
                continue
            if blocked and (slug, c["name"]) in blocked:
                noart.append((slug, c["name"]))
                continue
            if args.frames and not FRAME_NAMED.search(c["name"]):
                notframe.append((slug, c["name"]))
                continue
            mp = c["width"] * c["height"] / 1e6
            each = RATE * mp * c["duration"]
            for lang in langs:
                jobs.append({
                    "project": slug, "aep": paths.get(slug), "comp": c["name"],
                    "lang": lang, "width": c["width"], "height": c["height"],
                    "duration": c["duration"], "fps": c["fps"],
                    "frames": int(round(c["duration"] * c["fps"])),
                    "est_seconds": round(each, 1),
                    "state": "pending",
                })
                cost += each

    if args.spread:
        jobs = spread(jobs)

    out = args.out if os.path.isabs(args.out) else os.path.join(BASE, args.out)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump({"languages": langs, "num_jobs": len(jobs), "jobs": jobs},
                  fh, ensure_ascii=False, indent=1)

    print("jobs         %5d  (%d comps x %d languages)"
          % (len(jobs), len(jobs) // max(len(langs), 1), len(langs)))
    print("excluded     %5d comps as working/design versions" % len(skipped))
    if blocked is not None:
        print("blocked      %5d comps for missing artwork" % len(noart))
    if args.frames:
        print("not a frame  %5d comps (building blocks, not videos)" % len(notframe))
        # written out because it is a judgement the client should confirm --
        # ask 3 in EMAIL-FREEZE-AND-TRANSLATIONS.md
        rep = os.path.join(BASE, "delivery", "_reports", "not_delivered.csv")
        os.makedirs(os.path.dirname(rep), exist_ok=True)
        with open(rep, "w", encoding="utf-8") as fh:
            fh.write("project,comp\n")
            for s, n in sorted(notframe):
                fh.write('%s,"%s"\n' % (s, n.replace('"', '""')))
        print("             -> %s" % os.path.relpath(rep, BASE))
    if skipped and args.estimate:
        drop = sum(RATE * 3.3 * d for _, _, d in skipped) / 3600
        for s, n, d in sorted(skipped, key=lambda x: -x[2])[:5]:
            print("               %6.0fs  %s" % (d, n[:56]))
        print("               (excluding these saves roughly %.0f h per language)"
              % drop)
    print("estimated    %5.1f h of machine time = %.1f days continuous"
          % (cost / 3600, cost / 3600 / 24))
    print("written to   %s" % out)


if __name__ == "__main__":
    main()
