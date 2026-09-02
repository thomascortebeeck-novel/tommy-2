"""Write one ae_qc_zones config per (project, language), plus the EN source.

A zone derived from the ENGLISH project describes where the ENGLISH text sits.
German and Russian copy is longer, wraps to another row, and lands outside it --
and qc_generic then reads that as artwork damage outside the text zones.  This
is measurable, not theoretical: growing every zone by 120 px flips
EN_CH_E-PULSE LC COOLANT_0 DE from NEEDS-REVIEW to PASS, and 120 px is about
one and a half rows of body copy.

So each language gets its zones measured from its OWN project, into its own
tree, and union_zones.py merges them.  The union is "everywhere text may
legitimately be in any language we ship" -- which is what the gate should have
been testing all along.

    python scripts/make_zone_configs.py
"""
import csv
import json
import os
import collections

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
OUT = os.path.join(BASE, "run-logs", "_zone_cfgs")


def en_masters():
    """slug -> the client's EN master .aep, from the inventory config."""
    out = {}
    p = os.path.join(BASE, "scripts", "ae_inventory_config.txt")
    if not os.path.exists(p):
        return out
    for line in open(p, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "|" in line:
            slug, path = line.split("|", 1)
            if os.path.exists(path.strip()):
                out[slug.strip()] = path.strip()
    return out


EN_MASTERS = en_masters()


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = list(csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"),
                                    encoding="utf-8-sig")))
    want = {r["Frame (EN comp)"].strip() for r in rows
            if r.get("Frame (EN comp)", "").strip()}
    # The tracker names a comp the way a FILE can be named; After Effects names
    # it the way the designer typed it.  "EN_CH_OEM SPECIFIC 5W30  C2/C3_0" is
    # one comp in the .aep and "..._C2_C3_0" on disk, because no filesystem
    # takes a slash.  Matching the two literally silently dropped all 11 C2/C3
    # comps: no zone config, so no zones, so NO-ZONES forever on 66 videos --
    # 7.5% of the deck that could never reach PASS no matter how it rendered.
    want_by_key = {c.replace("/", "_"): c for c in want}

    # comp -> project, and project -> the EN master .aep the inventory recorded
    comp_proj, proj_aep = {}, {}
    for fn in sorted(os.listdir(os.path.join(BASE, "inventory"))):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        proj = fn[:-5]
        doc = json.load(open(os.path.join(BASE, "inventory", fn), encoding="utf-8"))
        if doc.get("aep"):
            proj_aep[proj] = doc["aep"]
        elif proj in EN_MASTERS:
            # The inventory JSON has no "aep" key -- it never did -- so this
            # silently produced "EN NO PROJECT" for every project and the
            # ENGLISH zones were never measured at all.  That is the half of
            # the picture the gate needs most: it diffs the render against the
            # EN master, so pixels differ BOTH where the translation now sits
            # and where the English used to sit.  Zoning only the language
            # positions leaves the English headline flagged forever, which
            # reads as "differs outside the text zones" on a video that is
            # perfectly correct.  ae_inventory_config.txt is where the master
            # paths actually live; make_jobs.py has been reading them all along.
            proj_aep[proj] = EN_MASTERS[proj]
        for c in doc.get("comps", []):
            name = c.get("name") if isinstance(c, dict) else c
            if not name:
                continue
            # Match on the filename-safe key, but KEEP the inventory's name:
            # ae_qc_zones.jsx looks the comp up in the .aep by that exact
            # string, and "C2_C3" does not exist there.
            if name.replace("/", "_") in want_by_key:
                comp_proj[name] = proj

    by_proj = collections.defaultdict(list)
    for comp, proj in comp_proj.items():
        by_proj[proj].append(comp)

    written = 0
    for proj, comps in sorted(by_proj.items()):
        targets = [("EN", proj_aep.get(proj))]
        for lang in LANGS:
            p = os.path.join(BASE, "ae-work", "%s_%s.aep" % (proj, lang))
            targets.append((lang, p if os.path.exists(p) else None))
        for lang, aep in targets:
            if not aep or not os.path.exists(aep):
                print("  %-26s %-3s NO PROJECT" % (proj, lang))
                continue
            cfg = os.path.join(OUT, "%s_%s.txt" % (proj, lang))
            with open(cfg, "w", encoding="utf-8") as fh:
                fh.write("# %s %s -- %d comp(s)\n" % (proj, lang, len(comps)))
                fh.write("project|%s\n" % aep.replace("\\", "/"))
                for c in sorted(comps):
                    fh.write(c + "\n")
            written += 1
        print("  %-26s %d comps, %d config(s)" % (proj, len(comps), len(targets)))

    matched_keys = {c.replace("/", "_") for c in comp_proj}
    unmatched = sorted(c for c in want if c.replace("/", "_") not in matched_keys)
    if unmatched:
        print("\n%d tracker comp(s) matched no inventory project:" % len(unmatched))
        for c in unmatched[:15]:
            print("   ", c)
    print("\nwrote %d config(s) to %s" % (written, OUT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
