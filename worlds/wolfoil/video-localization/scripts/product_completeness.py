#!/usr/bin/env python3
"""Is a product's deck COMPLETE for a language?  And if not, exactly what is missing.

Julissa, 13 Aug: "I would rather have a full deck of a product ready when
launching for review.  Now I see a few jumps between frames which will make the
review trickier."  She is right, and it is a structural consequence of how the
pipeline was gated: `make_delivery.py` clears one VIDEO at a time, so a product
reaches frame.io as frames 0, 1, 4, 7 with 2, 3, 5 and 6 still in the works.
Nothing was wrong with any single video; the unit of delivery was simply the
wrong size.

THE AUTHORITY on what a product's deck contains is Wolf's own export set --
`packages/EN-masters/CH_product_display/<product>/*.mp4` -- not our comps, not
the decks, and not the .aep files.  That is the same rule the missing-artwork
scope error taught us: a top-level comp in the designer's project is not a
deliverable; the client's export set is.  Note the master FILE names are the
truth, not the folder names: the folder says `EN_CH_PRO RACING 0W-40 MS` while
every file inside it says `EN_CH_PRO RACING ESTER 0W-40 MS_<n>`, and the file
name is what a comp, a render and a delivered mp4 are all called.

A product x language is COMPLETE when every EN master frame of that product has
a cleared localized video for that language -- "cleared" meaning it survived the
QC gate and is sitting in `delivery/<LANG>/`, which is precisely the set
`frameio_upload.py` would push.

    python scripts/product_completeness.py                # report + summary
    python scripts/product_completeness.py --incomplete   # only what is short
    python scripts/product_completeness.py --langs NL,FR

Writes `delivery/_reports/product_completeness.csv` (one row per product x
language) and `.json` (the same thing with the per-frame detail and the reason
each missing frame is missing).  That doubles as the "what is left to do per
product" table a delivery timeline needs.

`frameio_upload.py --complete-only` imports `held_products()` from here.
"""
import argparse
import csv
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lang_name import localize                             # noqa: E402
from make_delivery import product_folder                   # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MASTERS = os.path.join(BASE, "packages", "EN-masters")
DEL = os.path.join(BASE, "delivery")
REPORTS = os.path.join(DEL, "_reports")
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
SKIP_DIRS = ("_reports", "_old_flat", "_pilots", "_projects")
SAN = lambda s: re.sub(r'[\\/:*?"<>|]', "_", s)


# ---- the deliverable truth ----------------------------------------------
def master_frames():
    """{product: [comp, ...]} from Wolf's export set.

    `Archive/` subfolders hold superseded cuts and are not deliverables.
    """
    out = {}
    for dp, dirs, files in os.walk(MASTERS):
        dirs[:] = [d for d in dirs if d.lower() != "archive"]
        for f in files:
            if not f.lower().endswith(".mp4"):
                continue
            comp = os.path.splitext(f)[0]
            out.setdefault(product_folder(comp), []).append(comp)
    for p in out:
        out[p].sort(key=frame_sort)
    return out


def frame_sort(comp):
    """Order frames the way the client numbers them: _2 before _10."""
    m = re.search(r"_(\d+)([A-Za-z-]*)$", comp)
    return (int(m.group(1)), m.group(2)) if m else (10 ** 6, comp)


def product_of_delivery_name(name):
    """`NL_CH_COOLANT_8.mp4` -> `CH_COOLANT`.

    `product_folder` already drops the leading language token, so the same
    function answers for a master comp and for a delivered file.
    """
    return product_folder(os.path.splitext(os.path.basename(name))[0])


# ---- what we have -------------------------------------------------------
def delivered(langs):
    """{lang: {filename: path}} -- the cleared videos, whatever folder shape.

    Matching on the FILE name rather than the folder path sidesteps a real
    quirk: `make_delivery` does not sanitize the folder it creates, so the
    comp `... 5W30  C2/C3_0` produces a nested `C2/C3` directory while the
    file inside it is correctly `NL_CH_OEM SPECIFIC 5W30  C2_C3_0.mp4`.
    """
    out = {}
    for lang in langs:
        d = os.path.join(DEL, lang)
        got = {}
        for dp, dirs, files in os.walk(d):
            dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
            for f in files:
                if f.lower().endswith(".mp4"):
                    got[f] = os.path.join(dp, f)
        out[lang] = got
    return out


def uploaded_names():
    """Every file name frame.io has a record of, from the uploader's state."""
    p = os.path.join(REPORTS, "frameio_uploaded.json")
    if not os.path.exists(p):
        return set()
    try:
        return set(e["name"] for e in json.load(open(p, encoding="utf-8")).values())
    except (ValueError, KeyError):
        return set()


def reasons():
    """Why a frame is not cleared -- assembled from the pipeline's own state.

    Returned as (verdicts, reviewed_ok, problems, recon), all keyed on the
    SANITIZED comp name because that is what every on-disk artifact uses.
    """
    verdicts, ok, probs, recon = {}, set(), {}, {}
    p = os.path.join(REPORTS, "qc_en_diff.csv")
    if os.path.exists(p):
        for r in csv.DictReader(open(p, encoding="utf-8")):
            verdicts[(SAN(r["comp"]), r["lang"])] = r["verdict"]
    p = os.path.join(REPORTS, "qc_reviewed_ok.csv")
    if os.path.exists(p):
        for r in csv.DictReader(open(p, encoding="utf-8")):
            ok.add((SAN(r["comp"]), r["lang"]))
    p = os.path.join(BASE, "run-logs", "review_problems.txt")
    if os.path.exists(p):
        for line in open(p, encoding="utf-8"):
            m = re.match(r"PROBLEM\|([^|]+)\|([^|]+)\|(.*)", line.strip())
            if m:
                comp, lang, why = m.groups()
                for L in (LANGS if lang == "ALL" else [lang]):
                    probs[(SAN(comp), L)] = why.strip()[:120]
    p = os.path.join(BASE, "run-logs", "ch_masters_reconciliation.json")
    if os.path.exists(p):
        for cat, comps in json.load(open(p, encoding="utf-8")).items():
            for c in comps:
                recon[SAN(c)] = cat
    return verdicts, ok, probs, recon


def why_missing(comp, lang, ctx):
    verdicts, ok, probs, recon = ctx
    k = (SAN(comp), lang)
    if k in probs:
        return "held: " + probs[k]
    v = verdicts.get(k)
    if k in ok:
        return "cleared by review, not yet copied to delivery/"
    if v == "NO-CHANGE":
        return "held: untranslated (no change vs EN)"
    if v == "NEEDS-REVIEW":
        return "rendered, awaiting review"
    if v == "NO-MASTER":
        return "rendered, no EN master match for QC"
    if v:
        return "QC %s" % v
    # These two come from run-logs/ch_masters_reconciliation.json, which is a
    # SNAPSHOT (12 Aug).  The missing COUNTS above are live -- they are read
    # off the delivery tree -- but this reason may have been overtaken by the
    # Pro Racing asset drop, so it says where it came from rather than
    # asserting the frame is still blocked.
    cat = recon.get(SAN(comp))
    if cat == "asset-blocked":
        return "not rendered; asset-blocked at the last reconciliation (recheck)"
    if cat == "not-in-inventory":
        return "not in our project files at the last reconciliation (client aep)"
    return "not rendered yet"


# ---- the table ----------------------------------------------------------
def completeness(langs=None):
    """[{product, lang, total, cleared, uploaded, missing, complete, frames}]"""
    langs = langs or LANGS
    masters = master_frames()
    have = delivered(langs)
    up = uploaded_names()
    ctx = reasons()
    rows = []
    for product in sorted(masters):
        for lang in langs:
            frames, missing, n_up = [], [], 0
            for comp in masters[product]:
                name = SAN(localize(comp, lang)) + ".mp4"
                got = name in have[lang]
                if got:
                    if name in up:
                        n_up += 1
                else:
                    missing.append({"comp": comp, "file": name,
                                    "why": why_missing(comp, lang, ctx)})
                frames.append({"comp": comp, "file": name, "cleared": got,
                               "uploaded": name in up})
            rows.append({
                "product": product,
                "lang": lang,
                "total": len(masters[product]),
                "cleared": len(masters[product]) - len(missing),
                "uploaded": n_up,
                "missing": len(missing),
                "complete": not missing,
                "missing_frames": missing,
                "frames": frames,
            })
    return rows


def held_products(langs=None):
    """{(product, lang)} that are NOT complete -- what the upload gate holds."""
    return set((r["product"], r["lang"]) for r in completeness(langs)
               if not r["complete"])


def known_products():
    return set(master_frames())


# ---- reporting ----------------------------------------------------------
def write_reports(rows):
    os.makedirs(REPORTS, exist_ok=True)
    cp = os.path.join(REPORTS, "product_completeness.csv")
    with open(cp, "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["product", "language", "total_frames", "cleared_frames",
                    "on_frameio", "missing_count", "status", "missing_frames",
                    "first_reason"])
        for r in rows:
            w.writerow([
                r["product"], r["lang"], r["total"], r["cleared"],
                r["uploaded"], r["missing"],
                "COMPLETE" if r["complete"] else "INCOMPLETE",
                "; ".join(m["comp"] for m in r["missing_frames"]),
                r["missing_frames"][0]["why"] if r["missing_frames"] else "",
            ])
    jp = os.path.join(REPORTS, "product_completeness.json")
    with open(jp, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, indent=1)
    return cp, jp


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--langs", default=",".join(LANGS),
                    help="restrict what is PRINTED.  The report files always "
                         "cover all six languages -- a filtered run must not "
                         "be able to truncate the canonical table.")
    ap.add_argument("--incomplete", action="store_true",
                    help="print only the product x languages that are short")
    ap.add_argument("--product", metavar="SUBSTR",
                    help="restrict the printed table")
    ap.add_argument("--frames", action="store_true",
                    help="name every missing frame, not just the count")
    args = ap.parse_args()

    langs = [l.strip().upper() for l in args.langs.split(",") if l.strip()]
    rows = completeness(LANGS)
    cp, jp = write_reports(rows)

    shown = [r for r in rows
             if r["lang"] in langs
             and (not args.incomplete or not r["complete"])
             and (not args.product or args.product.lower() in r["product"].lower())]
    print("%-34s %-4s %5s %8s %8s  %s"
          % ("PRODUCT", "LANG", "total", "cleared", "missing", "status"))
    for r in shown:
        print("%-34s %-4s %5d %8d %8d  %s"
              % (r["product"][:34], r["lang"], r["total"], r["cleared"],
                 r["missing"], "COMPLETE" if r["complete"] else "INCOMPLETE"))
        if args.frames:
            for m in r["missing_frames"]:
                print("        - %-46s %s" % (m["comp"][-46:], m["why"]))

    done = [r for r in rows if r["complete"]]
    near = [r for r in rows if 0 < r["missing"] <= 2]
    print("\n%d product x language combinations: %d COMPLETE, %d incomplete "
          "(%d of them are 1-2 frames short)"
          % (len(rows), len(done), len(rows) - len(done), len(near)))
    # Per product, the same number the client will ask about: how many frames
    # are still missing, worst first.
    per = {}
    for r in rows:
        per.setdefault(r["product"], [0, 0, 0])
        per[r["product"]][0] += r["missing"]
        per[r["product"]][1] += r["total"]
        per[r["product"]][2] += 1 if r["complete"] else 0
    print("\n%-34s %7s %7s %s" % ("PRODUCT", "frames", "missing", "complete langs"))
    for p in sorted(per, key=lambda p: -per[p][0]):
        miss, tot, ok = per[p]
        print("%-34s %7d %7d %d/6" % (p[:34], tot // len(LANGS), miss, ok))
    print("\nreports: %s\n         %s" % (cp, jp))
    return 0


if __name__ == "__main__":
    sys.exit(main())
