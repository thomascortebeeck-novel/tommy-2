#!/usr/bin/env python3
"""READ-ONLY audit: which Champion text layers actually REACH THE SCREEN, and
of those, which will render English because no translation exists.

Why this exists
---------------
`census_untranslated.py` enumerates every text layer *reachable in the layer
inventory* from each deliverable comp.  The inventory's reachability walk
(`scripts/ae_inventory.jsx::walk`) descends into a precomp WITHOUT checking
whether the containing layer is enabled, so it files layers under roots that
can never paint them.  Those are DORMANT layers -- phantoms.  Counting them as
"untranslated" inflates the gap and has already produced one wrong client ask
(the COOLANT_5 "*Phosphoros Silicium" footnote).

The evidence used to separate them
----------------------------------
`scripts/ae_probe_class1_enum.jsx` emits, per project, an `edges` list built
ONLY from layers where `ly.enabled` is true:

    if (src instanceof CompItem && ly.enabled) edges.push({in: comp, src: src})

So the enabled-edge graph is an AE-measured fact, not an assumption.  A layer
reaches the screen of deliverable comp R iff

  (a) its own comp is reachable from R over ENABLED precomp edges, AND
  (b) the layer itself is enabled and is not listed in
      inventory/_disabled_targets_<slug>.json (off or guide layer).

Everything the inventory attributes to R that fails (a) or (b) is a PHANTOM.

LIMITS (stated, not hidden)
---------------------------
* Edges are keyed by comp NAME.  Where a project holds two comps with the same
  name, the enabled-edge graph cannot tell them apart, so reachability is
  optimistic for those names (reported separately as the cross-binding risk).
* Enabled-edge reachability does not model opacity 0, in/out-point windows that
  fall outside the comp, track mattes, or one layer visually occluding another.
  Those would produce further phantoms; this audit does not claim to catch them.
* No After Effects is launched.  Everything comes from the JSON the earlier AE
  probes already wrote plus the client's EN master mp4s.

Outputs (JSON to stdout unless --out).
"""
import argparse
import collections
import csv
import io
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INV = os.path.join(BASE, "inventory")
RUNLOGS = os.path.join(BASE, "run-logs")
MASTERS = os.path.join(BASE, "packages", "EN-masters", "CH_product_display")
TRACKER = os.path.join(BASE, "CH_VIDEO_TRACKER.csv")

LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]

# same ranking census_untranslated.py / import_client_copy.py use
PROJECT_PREF = [
    "WL_360Tree_Connect_pillar",
    "CH_360Tree_Connect_pillar",
    "CH_e_pulse",
    "WL_Connect_pillar",
    "CH_Product_Coolant_Gear",
    "CH_Product_Pro_Racing",
    "CH_Product_Engine_oil_HD",
    "CH_Product_OEM_Specific",
    "CH_Product_Motion_graphics",
]


def rank(slug):
    return PROJECT_PREF.index(slug) if slug in PROJECT_PREF else len(PROJECT_PREF)


# ---------------------------------------------------------------- inventories
def load_projects():
    projs = {}
    for fn in sorted(os.listdir(INV)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        d = json.load(open(os.path.join(INV, fn), encoding="utf-8"))
        projs[d["slug"]] = d
    return projs


def load_edges(slug):
    """comp name -> set(child comp names), ENABLED layers only.  None if absent."""
    p = os.path.join(INV, "_class1_enum_%s.json" % slug)
    if not os.path.exists(p):
        return None
    d = json.load(open(p, encoding="utf-8"))
    g = collections.defaultdict(set)
    for e in d.get("edges", []):
        # 'in' carries a '#n' suffix for duplicate comp names -- strip it, we
        # deliberately merge duplicates and report them as a separate risk.
        g[e["in"].split("#")[0]].add(e["src"])
    return g


def load_disabled(slug):
    p = os.path.join(INV, "_disabled_targets_%s.json" % slug)
    if not os.path.exists(p):
        return set()
    d = json.load(open(p, encoding="utf-8"))
    return {(r["comp"].split("#")[0], r["index"]) for r in d.get("disabled", [])}


def reachable(graph, root, limit=40):
    seen, stack = {root}, [root]
    while stack:
        c = stack.pop()
        if len(seen) > 4000:
            break
        for ch in graph.get(c, ()):
            if ch not in seen:
                seen.add(ch)
                stack.append(ch)
    return seen


# ------------------------------------------------------------------ scope
MP4 = re.compile(r"\.mp4$", re.I)


def master_frames():
    """product folder -> [comp names], from the client's own EN export files."""
    out = {}
    for prod in sorted(os.listdir(MASTERS)):
        d = os.path.join(MASTERS, prod)
        if not os.path.isdir(d):
            continue
        names = sorted(MP4.sub("", f) for f in os.listdir(d) if MP4.search(f))
        if names:
            out[prod] = names
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out")
    args = ap.parse_args()

    projs = load_projects()
    edges = {s: load_edges(s) for s in projs}
    disabled = {s: load_disabled(s) for s in projs}

    # comp name -> owning slug (PROJECT_PREF), and comp records per slug
    comp_slugs = collections.defaultdict(set)
    comp_ids = collections.defaultdict(list)   # (slug, name) -> [ids]
    for slug, d in projs.items():
        for c in d["comps"]:
            comp_slugs[c["name"]].add(slug)
            comp_ids[(slug, c["name"])].append(c["id"])

    layers_by_slug = {s: d["layers"] for s, d in projs.items()}

    frames = master_frames()
    master_comps = {}          # comp name -> product folder
    for prod, names in frames.items():
        for n in names:
            master_comps[n] = prod

    # ---------------- per deliverable comp: reach / phantom classification
    result = {}
    unresolved = []
    for comp, prod in sorted(master_comps.items()):
        slugs = comp_slugs.get(comp)
        if not slugs and "C2_C3" in comp:
            # make_delivery sanitises the composition name "C2/C3" for the
            # filesystem; map the export file name back onto the real comp.
            alt = comp.replace("C2_C3", "C2/C3")
            if alt in comp_slugs:
                comp, slugs = alt, comp_slugs[alt]
        if not slugs:
            unresolved.append(comp)
            continue
        slug = sorted(slugs, key=rank)[0]
        g = edges.get(slug)
        d = projs[slug]
        reach = reachable(g, comp) if g is not None else None
        recs = []
        for ly in layers_by_slug[slug]:
            roots = {u["root"] for u in (ly.get("usages") or [])}
            if comp not in roots:
                continue
            own = ly["comp"]
            if reach is None:
                verdict = "UNKNOWN-no-edge-graph"
            elif own not in reach:
                verdict = "PHANTOM-unreachable-precomp"
            elif not ly.get("enabled", True):
                verdict = "PHANTOM-layer-disabled"
            elif (own, ly["index"]) in disabled[slug]:
                verdict = "PHANTOM-layer-off-or-guide"
            else:
                verdict = "RENDERS"
            recs.append({
                "key": ly["key"],
                "comp": own,
                "comp_id": ly["comp_id"],
                "index": ly["index"],
                "name": ly["name"],
                "text": ly["text"],
                "enabled": ly.get("enabled", True),
                "verdict": verdict,
            })
        result[comp] = {
            "product": prod,
            "slug": slug,
            "edge_graph": g is not None,
            "layers": recs,
        }

    # ---------------- duplicate comp names, per project (cross-binding risk)
    dupes = {}
    for slug, d in projs.items():
        seen = collections.Counter(c["name"] for c in d["comps"])
        dd = {n: k for n, k in seen.items() if k > 1}
        if dd:
            dupes[slug] = dd

    out = {
        "generated_by": "scripts/audit_champion_render_reach.py",
        "master_products": {p: len(v) for p, v in sorted(frames.items())},
        "master_frame_total": sum(len(v) for v in frames.values()),
        "comps_not_in_any_inventory": unresolved,
        "duplicate_comp_names": dupes,
        "by_comp": result,
    }
    txt = json.dumps(out, ensure_ascii=False, indent=1)
    if args.out:
        io.open(args.out, "w", encoding="utf-8").write(txt)
        print("wrote %s (%d comps)" % (args.out, len(result)))
    else:
        sys.stdout.write(txt)


if __name__ == "__main__":
    main()
