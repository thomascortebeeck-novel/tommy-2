#!/usr/bin/env python3
"""Every Champion video on disk -> one make_delivery manifest + a status CSV.

Thomas, 17 Aug: push everything to frame.io now, including the frames still
waiting on a re-render, and let the tracker show the whole picture.  That is a
deliberate trade -- Wolf get volume to review today, and some of what they see
will be replaced tonight -- so the ONE thing this must not do is lose track of
which is which.

Three states, and the difference matters to whoever reads the tracker next:

  CURRENT   rendered by this wave, or untouched by the copy fix, so what is on
            frame.io is what we mean to deliver.
  PRE-FIX   the file predates the wave AND its comp is still queued to be
            re-rendered, or a gate is holding it.  Uploaded at Thomas's
            instruction; it WILL be superseded.
  MISSING   no file on disk at all.

THE FRAME LIST IS WOLF'S EXPORT SET (product_completeness.master_frames), not
our comps: a top-level comp in the designer's project is not a deliverable.

    python scripts/build_push_manifest.py
    python scripts/build_push_manifest.py --products "CH_OEM SPECIFIC 0W-30"

Writes run-logs/push_all_manifest.json and run-logs/push_all_status.csv.
"""
import argparse
import csv
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, "scripts"))
os.chdir(BASE)
import build_render_scope as brs                                   # noqa: E402
import drop_paintfail_jobs as d                                    # noqa: E402
import product_completeness as pc                                  # noqa: E402

LANGS = ("NL", "FR", "ES", "IT", "DE", "RU")
PROJECTS = ("CH_Product_Engine_oil_HD", "CH_Product_OEM_Specific",
            "CH_Product_Pro_Racing", "CH_Product_Coolant_Gear", "CH_e_pulse")
WAVE = os.path.join(BASE, "run-logs", "wavecopy_20260817_024314")
# Post-fix apply inputs built with the same code for every project, so the
# not-yet-applied folders can be compared too.  Verified equal to the live
# inputs for every folder the wave has already applied.
SCRATCH = (r"C:\Users\THOMAS~1\AppData\Local\Temp\claude"
           r"\C--Users-ThomasCortebeeck-wolfoil"
           r"\41bce9ea-725f-4c1e-a0a4-0b7b3b734bbb\scratchpad\apply_now")
SAN = lambda s: re.sub(r'[\\/:*?"<>|]', "_", s)


def roots_of(project):
    p = os.path.join(BASE, "inventory", project + ".json")
    if not os.path.exists(p):
        return set()
    doc = json.load(open(p, encoding="utf-8"))
    return {u["root"] for lay in doc.get("layers", [])
            for u in (lay.get("usages") or [])
            if isinstance(u, dict) and u.get("root")}


def bound(path):
    out, comp, idx = {}, None, None
    if not os.path.exists(path):
        return None
    for raw in open(path, encoding="utf-8", errors="replace"):
        line = raw.rstrip("\n")
        if line.startswith("LAYER|"):
            f = line.split("|")
            comp, idx = f[1], f[2] if len(f) > 2 else "?"
        elif line.startswith("TEXT|") and comp:
            out[(comp, idx)] = line[5:]
    return out


def pending_scope(project):
    """Comps of this project that a later render will still change."""
    changed = set()
    for lang in LANGS:
        n = "%s_%s.txt" % (project, lang)
        old = bound(os.path.join(WAVE, "apply_before", n))
        new = bound(os.path.join(SCRATCH, n))
        if old is None or new is None:
            continue
        changed |= {k[0] for k in set(old) | set(new) if old.get(k) != new.get(k)}
    return changed | brs.refit_from(WAVE, project) | brs.missing_for(project)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--products", default="",
                    help="comma-separated product folders; default all Champion")
    args = ap.parse_args()

    masters = pc.master_frames()
    want = [p.strip() for p in args.products.split(",") if p.strip()] or sorted(masters)

    project_of, scope = {}, {}
    for proj in PROJECTS:
        scope[proj] = pending_scope(proj)
        for c in roots_of(proj):
            project_of[SAN(c)] = proj
    held = {(SAN(c), l): why for pairs, why in (
        (d.copylost_pairs(), "copy lost at import"),
        (d.frameclip_pairs("ae-work/apply"), "text past frame edge (R9.3)"),
        (d.paintfail_pairs("ae-work/apply"), "heading paint failed"))
        for (c, l) in pairs}

    # The wave directory is created before anything in it runs, so its creation
    # time is the cleanest "before this wave" line.  An mp4 newer than it was
    # rendered from the corrected copy.
    wave_start = os.path.getctime(WAVE)

    manifest, rows, counts = {}, [], {"CURRENT": 0, "PRE-FIX": 0, "MISSING": 0}
    unmapped = set()
    for product in want:
        for comp in masters.get(product, []):
            key = SAN(comp)
            proj = project_of.get(key)
            if proj is None:
                # C2/C3 frames carry a slash the inventory never saw; name is
                # unambiguous, so fall back on it rather than dropping them.
                proj = "CH_Product_OEM_Specific" if "OEM SPECIFIC" in comp \
                    else "CH_e_pulse" if "E-PULSE" in comp else PROJECTS[0]
                unmapped.add(comp)
            for lang in LANGS:
                f = os.path.join(BASE, "output", "batch", lang,
                                 "%s_%s.mp4" % (key, lang))
                exists = os.path.exists(f) and os.path.getsize(f) > 100000
                why = held.get((key, lang), "")
                if not exists:
                    state, note = "MISSING", "no file rendered yet"
                elif os.path.getmtime(f) >= wave_start:
                    state, note = "CURRENT", "rendered by the 17 Aug wave"
                elif why:
                    state, note = "PRE-FIX", why
                elif comp in scope.get(proj, ()):
                    state, note = "PRE-FIX", "queued for re-render in this wave"
                else:
                    state, note = "CURRENT", "unchanged by the copy fix"
                counts[state] += 1
                rows.append({"product": product, "comp": comp, "lang": lang,
                             "project": proj, "state": state, "note": note})
                if exists:
                    manifest["%s|%s|%s" % (proj, comp, lang)] = {
                        "comp": comp, "lang": lang, "project": proj,
                        "state": "done", "output": f}

    mp = os.path.join(BASE, "run-logs", "push_all_manifest.json")
    json.dump(manifest, open(mp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    sp = os.path.join(BASE, "run-logs", "push_all_status.csv")
    with open(sp, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    print("%d frame-language(s) considered" % len(rows))
    for k in ("CURRENT", "PRE-FIX", "MISSING"):
        print("  %-8s %4d" % (k, counts[k]))
    print("%d video(s) in the push manifest" % len(manifest))
    if unmapped:
        print("%d comp(s) had no inventory project, mapped by name" % len(unmapped))
    print("wrote %s" % os.path.relpath(mp, BASE))
    print("wrote %s" % os.path.relpath(sp, BASE))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
