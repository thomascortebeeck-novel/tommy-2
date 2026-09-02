# What Champion videos are still missing?
#
# The target list is the client-facing tracker, not a glob: CH_VIDEO_TRACKER.csv
# names one row per deliverable EN comp.  147 rows x 6 languages = the whole job.
# Counting output/batch/*.mp4 instead gives 921, which is confidently wrong --
# it mixes in Wolf files and pre-fix renders.
#
# Prints, per project deck: how many comp-languages exist, how many are missing,
# and writes the missing list so make_jobs can be scoped to exactly those.
import csv, json, os, sys, collections

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]

# comp -> project, read from the inventories so scoping is exact
comp_proj = {}
for fn in os.listdir(os.path.join(BASE, "inventory")):
    if not fn.endswith(".json") or fn.startswith("_"):
        continue
    proj = fn[:-5]
    try:
        data = json.load(open(os.path.join(BASE, "inventory", fn), encoding="utf-8"))
    except Exception:
        continue
    for c in data.get("comps", []):
        name = c.get("name") if isinstance(c, dict) else c
        if name:
            comp_proj.setdefault(name, proj)

rows = list(csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"), encoding="utf-8-sig")))
comps = [r["Frame (EN comp)"].strip() for r in rows if r.get("Frame (EN comp)", "").strip()]
comps = [c for c in comps if c]

missing = []
per_proj = collections.defaultdict(lambda: {"have": 0, "miss": 0, "comps": set()})
unknown_proj = set()
for c in comps:
    proj = comp_proj.get(c, "?")
    if proj == "?":
        unknown_proj.add(c)
    for lang in LANGS:
        p = os.path.join(BASE, "output", "batch", lang, f"{c}_{lang}.mp4")
        if os.path.exists(p) and os.path.getsize(p) > 100000:
            per_proj[proj]["have"] += 1
        else:
            per_proj[proj]["miss"] += 1
            per_proj[proj]["comps"].add(c)
            missing.append({"comp": c, "lang": lang, "project": proj})

print(f"tracker rows: {len(comps)} comps x {len(LANGS)} langs = {len(comps)*len(LANGS)} target videos")
print(f"{'project':38} {'have':>5} {'miss':>5}  missing comps")
for proj in sorted(per_proj):
    d = per_proj[proj]
    print(f"{proj:38} {d['have']:>5} {d['miss']:>5}  {len(d['comps'])}")
tot_h = sum(d["have"] for d in per_proj.values())
tot_m = sum(d["miss"] for d in per_proj.values())
print(f"{'TOTAL':38} {tot_h:>5} {tot_m:>5}")
if unknown_proj:
    print(f"\ncomps with no inventory match ({len(unknown_proj)}):")
    for c in sorted(unknown_proj):
        print("   ", c)

out = os.path.join(BASE, "run-logs", "ch_missing.json")
json.dump(missing, open(out, "w", encoding="utf-8"), indent=1)
print(f"\nwrote {out}")

for proj in sorted(per_proj):
    if per_proj[proj]["miss"]:
        print(f"\n--- {proj}: {per_proj[proj]['miss']} missing across {len(per_proj[proj]['comps'])} comps")
        for c in sorted(per_proj[proj]["comps"]):
            langs = sorted({m["lang"] for m in missing if m["comp"] == c})
            print(f"    {c:52} {','.join(langs)}")
