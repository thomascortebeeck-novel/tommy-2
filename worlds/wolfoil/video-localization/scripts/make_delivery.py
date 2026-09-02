#!/usr/bin/env python3
"""Batch manifest -> delivery/ tree in the client's names, ready for frame.io.

The batch names its outputs for its own convenience (`<comp>_<LANG>.mp4`, one
flat folder per language).  The client asked for something different and
specific: the EN master's name with only the language token swapped (R1), one
folder per language, and the editable project alongside the video.  Keeping
those two apart means the batch can be re-run or reorganised without ever
touching what a deliverable is called.

    python scripts/make_delivery.py --manifest jobs_first_manifest.json
    python scripts/make_delivery.py --manifest jobs_first_manifest.json --langs NL

Layout, one tree per language so a reviewer sees only their own.  Wolf Oil
asked for this shape on 10 Aug; `frameio_upload.py` mirrors whatever is here,
so this function is the only place it is decided:

    delivery/NL/CH product/CH_E-PULSE MULTI E-ATF FLUID/NL_CH_..._12.mp4
    delivery/NL/WOLF service/CONNECT/API Feed/NL_WL_AMF26_..._API Feed_6.mp4
    delivery/NL/_projects/NL_CH_AMF_2026_..._e pulse.aep

`--layout flat` restores the earlier `<LANG>/<product>/` tree, which is what the
first 126 files on frame.io went into.
"""
import argparse
import json
import os
import re
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lang_name import localize                          # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEL = os.path.join(BASE, "delivery")
CONFIG = os.path.join(BASE, "scripts", "ae_inventory_config.txt")

# Two projects are rendered from our relinked working copies, whose file names
# are ours (`CH_e_pulse_LINKED.aep`) and mean nothing to the client.  R1 is
# about the CLIENT's file name, so deliver under the original.
CLIENT_AEP = {
    "CH_e_pulse": "CH_AMF_2026_Product Display_Motion graphics_e pulse.aep",
    "WL_Connect_pillar": "WL_AMF_2026_360 Tree_Connect pillar.aep",
}


# Which projects hold PRODUCT displays.  Everything else is a service display.
# The split cannot be read off the comp name: the Wolf 360 Tree project also
# contains the ten Champion `CH_AMF_Service totem_RAS_*` frames, so a `CH_`
# prefix does not mean "Champion product".
#
# When Wolf's own product projects land, add them here and nothing else needs
# to change -- brand comes from the comp, so `WOLF product` appears by itself.
PRODUCT_PROJECTS = {
    "CH_e_pulse", "CH_Product_Pro_Racing", "CH_Product_Coolant_Gear",
    "CH_Product_Engine_oil_HD", "CH_Product_OEM_Specific",
    "CH_Product_Motion_graphics",
}

# ---- category = brand x type (14 Aug) --------------------------------------
# Wolf are adding Wolf PRODUCTS and Champion SERVICES, so the two-folder tree
# becomes four.  The two axes must be read from DIFFERENT evidence:
#
#   type  (product | service)  <- the PROJECT, via PRODUCT_PROJECTS above
#   brand (CH | WOLF)          <- the COMP's own token, never the project
#
# Deriving brand from the project is precisely the bug this fixes.  The ten
# Champion `CH_AMF_Service totem_RAS_*` frames live inside the WOLF 360 Tree
# project, so they inherited "WOLF" and have been filing under `WOLF service`
# -- recorded in CLAUDE.md as unconfirmed with the client.  They are Champion
# services, and now there is a folder that says so.
#
# The two existing names are spelled exactly as before, so nothing already
# delivered moves except those ten.
CATEGORIES = {"CH product", "CH service", "WOLF product", "WOLF service"}
LANG_PREFIX = re.compile(r"^(?:EN|NL|FR|ES|IT|DE|RU)_", re.I)
BRAND_TOKEN = re.compile(r"^(CH|WL|WOLF)[_ ]", re.I)


def brand_of(comp, project):
    """`CH` or `WOLF`, from the comp's own brand token.

    Falls back to the project only when the comp carries no token at all,
    because then the project is the only evidence there is -- the same shape
    as the pillar fallback in service_parts().
    """
    m = BRAND_TOKEN.match(LANG_PREFIX.sub("", comp or ""))
    if m:
        return "CH" if m.group(1).upper() == "CH" else "WOLF"
    return "CH" if (project or "").upper().startswith("CH") else "WOLF"


def kind_of(project):
    return "product" if project in PRODUCT_PROJECTS else "service"


def category_folder(comp, project):
    """One of CATEGORIES.  The only place the four names are constructed."""
    return "%s %s" % (brand_of(comp, project), kind_of(project))
# The three service pillars.  Only CONNECT exists so far; GROW and ENABLE have
# not been delivered, so a comp that names neither falls back to its project.
PILLARS = ("CONNECT", "GROW", "ENABLE")
# Programme prefixes that carry no meaning for a reviewer looking for a service.
PROGRAMME = re.compile(r"^(?:WL|CH)_AMF\d*_(?:360Tree_)?", re.I)


def product_folder(comp):
    """`EN_CH_E-PULSE MULTI E-ATF FLUID_12` -> `CH_E-PULSE MULTI E-ATF FLUID`.

    The client's own share groups a product's frames in one folder named for
    the product, so the frame number comes off and the language prefix with
    it -- the language is already the folder above.
    """
    stem = re.sub(r"_\d+[A-Za-z-]*$", "", comp)
    stem = re.sub(r"^(?:EN|NL|FR|ES|IT|DE|RU)_", "", stem)
    return stem or "misc"


def service_parts(comp, project):
    """`..._HOME-CONNECT-CAT+DATA_API Feed_6` -> ("CONNECT", "API Feed").

    Strip the frame number and the programme prefix, then drop whichever
    segment names the pillar; what is left IS the service, which is why
    `CH_AMF_Service totem_RAS_1` comes back as "Service totem RAS" rather than
    the bare "RAS" a last-segment rule would give.
    """
    stem = re.sub(r"_\d+[A-Za-z-]*$", "", comp)
    stem = PROGRAMME.sub("", stem)
    pillar = None
    rest = []
    for seg in stem.split("_"):
        hit = next((p for p in PILLARS if p in seg.upper()), None)
        if hit and pillar is None:
            pillar = hit
            continue
        rest.append(seg)
    if pillar is None:
        # the project is the only other evidence, and it is reliable: the two
        # 360 Tree files we hold are both the Connect pillar
        pillar = next((p for p in PILLARS if p in project.upper()), "CONNECT")
    return pillar, " ".join(x for x in rest if x) or "misc"


def target_folder(comp, project, layout):
    """Relative path under `delivery/<LANG>/` for one video."""
    if layout == "flat":
        return product_folder(comp)
    cat = category_folder(comp, project)
    if kind_of(project) == "product":
        return os.path.join(cat, product_folder(comp))
    pillar, service = service_parts(comp, project)
    if brand_of(comp, project) == "CH" and not any(p in (comp or "").upper()
                                                   for p in PILLARS):
        # CONNECT / GROW / ENABLE are WOLF's 360 Tree pillars.  service_parts
        # falls back to CONNECT when the comp names none, on the grounds that
        # both 360 Tree projects we hold are the Connect pillar -- which is
        # evidence about Wolf's services, not Champion's.  A Champion service
        # that names no pillar gets no pillar level rather than an invented
        # one.  Revisit when Wolf deliver the Champion service set and we can
        # see whether it uses the same pillar structure.
        return os.path.join(cat, service)
    return os.path.join(cat, pillar, service)


def project_paths():
    paths = {}
    for line in open(CONFIG, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "|" in line:
            slug, p = line.split("|", 1)
            paths[slug.strip()] = p.strip()
    return paths


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--manifest", default="jobs_first_manifest.json")
    ap.add_argument("--langs", default="")
    ap.add_argument("--out", default=DEL)
    ap.add_argument("--projects", action="store_true",
                    help="also copy the editable .aep per language")
    ap.add_argument("--layout", choices=("nested", "flat"), default="nested",
                    help="nested = the tree Wolf Oil asked for on 10 Aug")
    ap.add_argument("--prune", action="store_true",
                    help="move folders left over from the old layout into "
                         "delivery/_old_flat/ (moved, never deleted)")
    ap.add_argument("--no-qc", action="store_true",
                    help="bypass the EN-comparison QC gate (admin only; "
                         "every bypassed video is listed)")
    args = ap.parse_args()

    mp = args.manifest if os.path.isabs(args.manifest) \
        else os.path.join(BASE, args.manifest)
    state = json.load(open(mp, encoding="utf-8"))
    want = set(l.strip().upper() for l in args.langs.split(",") if l.strip())

    # QC gate: only videos judged PASS against their EN master may enter the
    # delivery tree.  No verdict counts as UNJUDGED and is held too -- the QC
    # net must have no silent holes (QC-SYSTEM.md wall 3).
    qc = {}
    if not args.no_qc:
        import csv as _csv
        qcp = os.path.join(DEL, "_reports", "qc_en_diff.csv")
        if not os.path.exists(qcp):
            sys.exit("QC gate: no verdicts at %s -- run scripts/qc_batch.py "
                     "first (or --no-qc to bypass, admin only)" % qcp)
        for row in _csv.DictReader(open(qcp, encoding="utf-8")):
            qc[(row["comp"], row["lang"])] = row["verdict"]
        # Flags that survived frame-pair review (delivery/_reports/review/)
        # are recorded with who reviewed and why -- those ship.
        rvp = os.path.join(DEL, "_reports", "qc_reviewed_ok.csv")
        if os.path.exists(rvp):
            for row in _csv.DictReader(open(rvp, encoding="utf-8")):
                qc[(row["comp"], row["lang"])] = "PASS"

    paths = project_paths()
    copied, missing, seen_projects = 0, [], set()
    per_lang, qc_held = {}, []
    for rec in state.values():
        if rec.get("state") != "done" or not rec.get("output"):
            continue
        lang = rec["lang"]
        if want and lang not in want:
            continue
        src = rec["output"]
        if not os.path.exists(src):
            missing.append(src)
            continue
        if not args.no_qc:
            # Comp names can carry filesystem-hostile chars ("... C2/C3_0");
            # every on-disk artifact (render, zone json, QC row) uses the
            # sanitized form, so the verdict lookup must too.
            qkey = re.sub(r'[\\/:*?"<>|]', "_", rec["comp"])
            verdict = qc.get((qkey, lang), "UNJUDGED")
            if verdict != "PASS":
                qc_held.append((rec["comp"], lang, verdict))
                continue
        d = os.path.join(args.out, lang,
                         target_folder(rec["comp"], rec["project"], args.layout))
        os.makedirs(d, exist_ok=True)
        # Comp names can carry path-hostile chars ("... C2/C3_0"); the render
        # sanitized them on disk, the delivery name must do the same.
        base = re.sub(r'[\\/:*?"<>|]', "_", localize(rec["comp"], lang))
        dst = os.path.join(d, base + ".mp4")
        # Only copy when the source is newer -- reruns are cheap and frequent.
        if not os.path.exists(dst) or os.path.getmtime(src) > os.path.getmtime(dst):
            shutil.copy2(src, dst)
        copied += 1
        per_lang[lang] = per_lang.get(lang, 0) + 1
        seen_projects.add((rec["project"], lang))

    if args.projects:
        for slug, lang in sorted(seen_projects):
            aep = os.path.join(BASE, "ae-work", "%s_%s.aep" % (slug, lang))
            if not os.path.exists(aep):
                missing.append(aep)
                continue
            d = os.path.join(args.out, lang, "_projects")
            os.makedirs(d, exist_ok=True)
            # name it after the CLIENT's project file, not our slug
            base = CLIENT_AEP.get(slug,
                                  os.path.basename(paths.get(slug, slug + ".aep")))
            shutil.copy2(aep, os.path.join(d, localize(base, lang)))

    if args.prune and args.layout == "nested":
        # Derived from CATEGORIES, never retyped: this set decides what counts
        # as a CURRENT folder, so a category missing from it reads as legacy
        # clutter and becomes a move/delete candidate.
        keep = CATEGORIES | {"_projects", "_reports"}
        moved = 0
        for lang in sorted(os.listdir(args.out)):
            ld = os.path.join(args.out, lang)
            if not os.path.isdir(ld) or lang.startswith("_"):
                continue
            for name in sorted(os.listdir(ld)):
                p = os.path.join(ld, name)
                if name in keep or not os.path.isdir(p):
                    continue
                # moved, not removed: the old tree is what the first 126
                # frame.io files were built from, and losing it would make the
                # two sides impossible to reconcile
                dst = os.path.join(args.out, "_old_flat", lang, name)
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                if os.path.exists(dst):
                    print("  left in place, %s already archived" % name)
                    continue
                shutil.move(p, dst)
                moved += 1
        if moved:
            print("moved %d old-layout folder(s) to delivery/_old_flat/" % moved)

    for lang in sorted(per_lang):
        print("%-4s %4d videos" % (lang, per_lang[lang]))
    print("%d file(s) in %s" % (copied, args.out))
    if missing:
        print("%d source file(s) missing:" % len(missing))
        for m in missing[:5]:
            print("   ", m)
    if qc_held:
        print("QC GATE held %d video(s) out of the delivery tree:" % len(qc_held))
        for comp, lang, verdict in qc_held:
            print("  HELD %-4s %-12s %s" % (lang, verdict, comp))
    if args.no_qc and copied:
        print("WARNING: --no-qc bypassed the EN-comparison gate for "
              "%d file(s)" % copied)


if __name__ == "__main__":
    main()
