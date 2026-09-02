#!/usr/bin/env python3
r"""Split NEEDS-REVIEW into "text spilled past its zone" and "something else".

`qc_batch` says pixels deviate OUTSIDE the text zones; it cannot say whether
that is the translation being wider than the English or the artwork being
wrong.  Both look identical in `out_mean` / `p999`, and there are hundreds of
them, so the sheet stalls at "a human must look at all of these".

The discriminator is WHERE the deviation sits.  Zones are the ENGLISH layout
padded 14 px, so a longer translation deviates in a band hugging its own zone.
Damaged artwork, a dropped icon, a heading that never painted -- those deviate
somewhere with no zone near it.  Dilating every zone by MARGIN and re-asking
the same question separates the two without a judgement call:

    SPILL   every significant deviation lies within MARGIN of a text zone
    REMOTE  deviation survives the dilation -- look at this one

REMOTE is the set worth a human's (or a model's) eyes; it is small, and this
script prints the offending bounding box so the look is targeted rather than a
scrub through the video.

SPILL is NOT automatically fine -- text can spill onto artwork -- so this
never clears anything by itself.  It ranks: `spill_px` is how much ink landed
outside, and the R9.3/R9.8 rules already govern how far text may travel.  What
it removes is the need to eyeball the hundreds whose only sin is a wider word.

    python scripts/qc_triage.py                      # every non-PASS row
    python scripts/qc_triage.py --verdict NEEDS-REVIEW --margin 60
    python scripts/qc_triage.py --only COOLANT

Writes delivery/_reports/qc_triage.csv and prints the REMOTE list.
"""
import argparse
import csv
import io
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qc_generic import probe, frames, load_zones          # noqa: E402
from qc_batch import master_index, find_master            # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
OUTDIR = os.path.join("output", "batch")
REPORT = os.path.join("delivery", "_reports", "qc_en_diff.csv")
TRIAGE = os.path.join("delivery", "_reports", "qc_triage.csv")
ZONES = "qc_zones"

SAN = lambda s: "".join("_" if c in '\\/:*?"<>|' else c for c in str(s))

# A pixel differs "significantly" above this; below it is encode noise.  Same
# spirit as qc_generic's p999 threshold, applied per pixel rather than to a
# percentile, because here we care about WHERE rather than HOW MUCH.
PIXEL_DIFF = 40


def zone_paths(comp):
    p = os.path.join(ZONES, SAN(comp) + ".json")
    return [p] if os.path.exists(p) else []


def dilate(boxes, m, h, w):
    """A boolean mask that is True everywhere WITHIN m px of any zone."""
    near = np.zeros((h, w), bool)
    for (y0, y1, x0, x1) in boxes:
        near[max(0, y0 - m):min(h, y1 + m), max(0, x0 - m):min(w, x1 + m)] = True
    return near


def judge(comp, lang, master, margin, nsamples):
    loc = os.path.join(OUTDIR, lang, "%s_%s.mp4" % (comp, lang))
    if not os.path.exists(loc):
        return dict(klass="NO-RENDER", detail="", spill_px=0, remote_px=0)
    zp = zone_paths(comp)
    if not zp:
        return dict(klass="NO-ZONES", detail="", spill_px=0, remote_px=0)
    try:
        w, h, n = probe(loc)
        mw, mh, mn = probe(master)
    except Exception as e:
        return dict(klass="ERROR", detail=str(e)[:60], spill_px=0, remote_px=0)
    if (w, h) != (mw, mh):
        return dict(klass="SIZE-MISMATCH", detail="%dx%d vs %dx%d" % (w, h, mw, mh),
                    spill_px=0, remote_px=0)
    total = min(n or 0, mn or 0) or 0
    if total <= 0:
        return dict(klass="ERROR", detail="no frame count", spill_px=0, remote_px=0)
    idxs = [int(total * k / (nsamples + 1.0)) for k in range(1, nsamples + 1)]

    boxes, _names = load_zones(zp, w, h)
    inside = np.zeros((h, w), bool)
    for (y0, y1, x0, x1) in boxes:
        inside[y0:y1, x0:x1] = True
    near = dilate(boxes, margin, h, w)

    fa, fb = frames(loc, idxs, w, h), frames(master, idxs, w, h)
    spill = remote = 0
    worst = None
    for i in idxs:
        if i not in fa or i not in fb:
            continue
        d = np.abs(fa[i] - fb[i]).max(axis=2)
        hot = d > PIXEL_DIFF
        spill += int((hot & ~inside & near).sum())
        rem = hot & ~near
        c = int(rem.sum())
        remote += c
        if c and (worst is None or c > worst[0]):
            ys, xs = np.where(rem)
            worst = (c, i, int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max()))

    if remote:
        _c, fi, x0, y0, x1, y1 = worst
        return dict(klass="REMOTE", spill_px=spill, remote_px=remote,
                    detail="f%d box=%d,%d..%d,%d" % (fi, x0, y0, x1, y1))
    return dict(klass="SPILL", spill_px=spill, remote_px=0, detail="")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--masters", default="packages/EN-masters/CH_product_display")
    ap.add_argument("--verdict", default="NEEDS-REVIEW")
    ap.add_argument("--margin", type=int, default=60,
                    help="px a translation may deviate beside its own zone")
    ap.add_argument("--samples", type=int, default=5)
    ap.add_argument("--only", default="")
    a = ap.parse_args()

    if not os.path.exists(REPORT):
        sys.exit("no %s -- run qc_batch.py first" % REPORT)
    rows = [r for r in csv.DictReader(io.open(REPORT, encoding="utf-8-sig"))
            if r.get("verdict") == a.verdict
            and a.only.lower() in r.get("comp", "").lower()]
    if not rows:
        print("nothing with verdict %s" % a.verdict)
        return 0
    idx = master_index(a.masters)

    out, counts = [], {}
    for k, r in enumerate(rows, 1):
        comp, lang = r["comp"], r["lang"]
        m = find_master(idx, comp)
        if not m:
            res = dict(klass="NO-MASTER", detail="", spill_px=0, remote_px=0)
        else:
            res = judge(comp, lang, m, a.margin, a.samples)
        counts[res["klass"]] = counts.get(res["klass"], 0) + 1
        out.append(dict(comp=comp, lang=lang, **res))
        print("[%d/%d] %-46s %-3s %-8s %s"
              % (k, len(rows), comp[:46], lang, res["klass"], res["detail"]),
              flush=True)

    with io.open(TRIAGE, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, ["comp", "lang", "klass", "spill_px",
                                "remote_px", "detail"])
        w.writeheader()
        for r in out:
            w.writerow(r)

    print("\n%s -> %s" % (a.verdict, TRIAGE))
    for k in sorted(counts, key=lambda x: -counts[x]):
        print("  %-14s %d" % (k, counts[k]))
    rem = [r for r in out if r["klass"] == "REMOTE"]
    if rem:
        print("\nREMOTE (deviation with no text zone within %d px) -- look at these:"
              % a.margin)
        for r in sorted(rem, key=lambda x: -x["remote_px"])[:40]:
            print("  %-44s %-3s %7d px  %s"
                  % (r["comp"][:44], r["lang"], r["remote_px"], r["detail"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
