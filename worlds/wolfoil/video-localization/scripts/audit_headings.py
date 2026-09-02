#!/usr/bin/env python3
"""Zone-level EN-heading audit: find rendered videos whose HEADING/TITLE text
is still English while the body translated (the "silent outline-heading paint
failure", CLAUDE.md task #45 / QC-SYSTEM.md wall-3 hole).

WHY THIS EXISTS
---------------
`qc_generic.py` already compares a localized render against its EN master and
calls a video NO-CHANGE when *no* zone moved.  That is a whole-video verdict,
so a video whose body translated but whose heading layer silently rendered
English passes it.  This script applies the SAME pixel metric PER ZONE, so a
single unchanged zone inside an otherwise-changed video is caught.

THE METRIC IS qc_generic's, UNCHANGED
-------------------------------------
For a sampled timestamp t, both videos are decoded to RGB and
``d = |master - localized|.max(axis=2)``; a zone's value is ``d[zone].mean()``
(qc_generic's ``in_mean``).  A zone COUNTS AS CHANGED on that frame when the
value exceeds ``IN_MEAN_MIN`` (5.0, qc_generic's constant), and is CHANGED
overall only when that holds on at least ``max(2, n//3)`` sampled frames --
qc_generic's persistence rule, which exists because a single glow/draw-on
frame is not a translation.

The one addition is WHICH pixels of a zone are averaged: AE's bbox covers a
layer's slide-in path, so a heading band can swallow the body block beneath
it and a translated body would then mask an English heading.  A zone is
therefore scored on its EXCLUSIVE pixels (its bbox minus every other zone's
bbox) whenever at least EXCL_MIN of the bbox survives; the raw-bbox value is
kept alongside as ``metric_fullbox``.

ZONE CLASSIFICATION (mechanical, no per-comp code)
--------------------------------------------------
Zones come from ``qc_zones/<comp>.json`` (generator ``ae_qc_zones.jsx``);
each carries the EN text as ``name``, the layer path, an AE-measured bbox and
the layer's in/out times.
  * LOCKUP    - bbox ends inside the top band (y1 <= 330), which is where
                every Champion frame carries its brand/product lockup -- the
                one text R2 says must never be translated.  Never flagged.
  * HEADING   - of what is left, the topmost zone (smallest y0) and every
                zone starting within HEAD_BAND px of it, plus any zone whose
                layer path contains "TITLE".
  * BODY      - everything else.

VERDICTS
--------
  HEADING-EN        at least one HEADING zone is unchanged while some other
                    zone of the same video DID change -> body translated,
                    heading shipped English.  This is the client-visible bug.
  HEADING-EN-TOTAL  no zone changed at all -> the whole video is English
                    (the already-known untranslated-comp class), kept apart
                    so the two are never conflated.
  OK                every heading zone changed.
Unchanged BODY zones are reported separately (``body_en``) because that set
is noisy by nature: it also contains legitimately-untranslated text such as
OEM approval codes, "OAT", footnote asterisks and bare numbers.

NO EN MASTER
------------
Nine comps have no video of that name in the client's export set.  One was a
naming problem (the designer renamed OEM SPECIFIC 80W90 -> PRO MTF 80W90) and
is now resolved by `qc_batch.find_master`'s alias table.  For the rest there
is nothing to compare against, so `cross_language_check` compares the six
LANGUAGE versions with each other instead: byte-identical files, or a heading
zone that is identical in every language, means that text was never localized.
Weaker than an EN comparison and labelled as such -- but "cannot be checked"
is how English headings survived four review rounds.

WHERE THIS RUNS IN PRODUCTION
-----------------------------
`heading_check()` is called per video by `qc_batch.py`, which turns a dead
heading into the blocking verdict `HEADING-EN`.  This script is the offline
sweep over the same logic: it reports every zone, writes the JSON and the
evidence PNGs, and is the place to re-derive the victim list.

USAGE
-----
    python scripts/audit_headings.py                    # full sweep
    python scripts/audit_headings.py --comps "EN_CH_E-PULSE LC COOLANT_6"
    python scripts/audit_headings.py --langs IT DE --samples 10
    python scripts/audit_headings.py --explain          # print zone classes
    python scripts/audit_headings.py --no-evidence      # skip the PNGs

Writes ``run-logs/heading_audit.json`` (full per-zone metrics) and
side-by-side EN/localized heading crops to
``delivery/_reports/heading_audit/<comp>_<lang>.png``.
Read-only with respect to everything the render pipeline owns.
"""
import argparse
import concurrent.futures as cf
import hashlib
import json
import os
import re
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = os.path.join(BASE, "output", "batch")
ZONES = os.path.join(BASE, "qc_zones")
MASTERS = os.path.join(BASE, "packages", "EN-masters")
REPORT = os.path.join(BASE, "run-logs", "heading_audit.json")
EVIDENCE = os.path.join(BASE, "delivery", "_reports", "heading_audit")

IN_MEAN_MIN = 5.0          # qc_generic: in-zone mean that counts as "changed"
LOCKUP_Y = 330             # brand/product lockup band, top of every frame
HEAD_BAND = 120            # a zone this close under the topmost one is heading
EXCL_MIN = 0.30            # score a zone's own pixels when this much survives
SAMPLES_DEFAULT = 8        # same count for the audit and the qc_batch gate,
                           # so the two can never disagree on a verdict
LANG_RE = re.compile(r"_(NL|FR|ES|IT|DE|RU)$")

# One EN master serves six languages, so its decoded frames are worth keeping
# between calls -- but only a couple: a 1920x1706 RGB frame is 9.8 MB, so six
# samples of one master is ~59 MB.  Callers that walk videos grouped by comp
# (qc_batch.py does) get the master decoded once instead of six times.
FRAME_CACHE_MAX = 2
_FRAME_CACHE = {}


# ----------------------------------------------------------------- video io
def probe(path):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height", "-show_entries", "format=duration",
         "-of", "json", path], capture_output=True, text=True, timeout=120)
    doc = json.loads(r.stdout or "{}")
    s = (doc.get("streams") or [{}])[0]
    dur = float(doc.get("format", {}).get("duration") or 0)
    return int(s.get("width", 0)), int(s.get("height", 0)), dur


def grab(path, t, w, h):
    """One RGB frame at time t (seek-before-input, as qc_review_frames does --
    identical animation in both files means the same t is the same frame)."""
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", "%.3f" % t, "-i", path,
         "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, timeout=180)
    if len(p.stdout) != w * h * 3:
        return None
    return np.frombuffer(p.stdout, np.uint8).reshape(h, w, 3)


def grab_many(path, ts, w, h, workers=4):
    with cf.ThreadPoolExecutor(workers) as ex:
        return list(ex.map(lambda t: grab(path, t, w, h), ts))


def cached_frames(path, ts, w, h):
    key = (path, int(os.path.getmtime(path)), tuple(ts))
    hit = _FRAME_CACHE.get(key)
    if hit is not None:
        return hit
    fr = grab_many(path, ts, w, h)
    if len(_FRAME_CACHE) >= FRAME_CACHE_MAX:
        _FRAME_CACHE.clear()
    _FRAME_CACHE[key] = fr
    return fr


def sample_times(dur, samples):
    """Spread through the middle 84% -- head and tail are fades."""
    return [round(dur * (0.08 + 0.84 * i / max(1, samples - 1)), 3)
            for i in range(samples)]


# ------------------------------------------------------------------- zones
def norm(s):
    return re.sub(r"[^0-9a-z]", "", (s or "").lower())


def classify(doc, w, h):
    """-> list of dicts {name, path, box=(y0,y1,x0,x1), cls, in, out}."""
    out = []
    for z in doc["zones"]:
        x0 = max(0, int(z["x0"])); y0 = max(0, int(z["y0"]))
        x1 = min(w, int(z["x1"]) + 1); y1 = min(h, int(z["y1"]) + 1)
        if x1 <= x0 or y1 <= y0:
            continue                       # entirely off-frame (animated in)
        out.append({"name": z["name"], "path": z.get("path", ""),
                    "box": (y0, y1, x0, x1), "y0": z["y0"],
                    "in": z.get("in", 0.0), "out": z.get("out", 1e9),
                    "cls": "body"})
    body = []
    for z in out:
        # The brand/product lockup is the ONLY furniture that never translates
        # (R2) and it always sits in the top band -- verified across all 82
        # zone files.  Matching on the name instead was tried and is wrong: it
        # ate the "key benefits" heading of the 7 *-KEYBENEFITS comps, whose
        # comp name contains that very phrase.
        if z["box"][1] <= LOCKUP_Y:
            z["cls"] = "lockup"
        else:
            body.append(z)
    if body:
        top = min(z["y0"] for z in body)
        for z in body:
            if z["y0"] <= top + HEAD_BAND or "TITLE" in z["path"].upper():
                z["cls"] = "heading"
    return out


# -------------------------------------------------------------------- core
def exclusive_masks(zones):
    """A zone's own pixels: its bbox minus every OTHER zone's bbox.

    AE reports the bbox a text layer sweeps INCLUDING its slide-in animation,
    so a heading band can swallow the body block underneath it (measured: 6
    Champion comps, 16-28% overlap).  Scoring the raw bbox there hides an
    English heading behind a translated body -- a false NEGATIVE.  The zone's
    exclusive region is used whenever it still holds >= EXCL_MIN of the box;
    otherwise the raw box is used and the record says so.
    """
    out = []
    for i, z in enumerate(zones):
        y0, y1, x0, x1 = z["box"]
        m = np.ones((y1 - y0, x1 - x0), bool)
        for j, o in enumerate(zones):
            if i == j:
                continue
            oy0, oy1, ox0, ox1 = o["box"]
            iy0, iy1 = max(y0, oy0), min(y1, oy1)
            ix0, ix1 = max(x0, ox0), min(x1, ox1)
            if iy1 > iy0 and ix1 > ix0:
                m[iy0 - y0:iy1 - y0, ix0 - x0:ix1 - x0] = False
        out.append(m)
    return out


def measure(master_frames, cand_frames, zones, ts):
    """Per zone: the qc_generic in-zone mean on every valid sampled frame."""
    diffs = []
    for a, b in zip(master_frames, cand_frames):
        diffs.append(None if (a is None or b is None)
                     else np.abs(a.astype(np.int16) - b.astype(np.int16)).max(axis=2))
    masks = exclusive_masks(zones)
    res = []
    for z, m in zip(zones, masks):
        y0, y1, x0, x1 = z["box"]
        area = (y1 - y0) * (x1 - x0)
        keep = float(m.sum()) / area if area else 0.0
        use_excl = keep >= EXCL_MIN
        vals, evals, times = [], [], []
        for t, d in zip(ts, diffs):
            if d is None:
                continue
            if not (z["in"] - 0.05 <= t <= z["out"] + 0.05):
                continue           # layer not on screen -> not evidence
            sub = d[y0:y1, x0:x1]
            vals.append(float(sub.mean()))
            evals.append(float(sub[m].mean()) if use_excl else float(sub.mean()))
            times.append(t)
        n = len(vals)
        scored = evals if use_excl else vals
        hits = sum(1 for v in scored if v > IN_MEAN_MIN)
        changed = n > 0 and hits >= max(2, n // 3)
        res.append({"zone": z["name"], "path": z["path"], "cls": z["cls"],
                    "box": list(z["box"]), "frames": n, "hits": hits,
                    "metric": round(max(scored), 2) if scored else None,
                    "metric_median": round(float(np.median(scored)), 2) if scored else None,
                    "metric_fullbox": round(max(vals), 2) if vals else None,
                    "exclusive": use_excl, "exclusive_frac": round(keep, 2),
                    "changed": changed,
                    "best_t": round(times[int(np.argmax(scored))], 2) if scored else None})
    return res


def evidence_png(master, cand, box, t, dest):
    y0, y1, x0, x1 = box
    pad = 24
    y0 = max(0, y0 - pad); x0 = max(0, x0 - pad)
    cw, ch = (x1 - x0) + pad, (y1 - y0) + pad
    cw -= cw % 2; ch -= ch % 2
    if cw < 16 or ch < 16:
        return False
    crop = "crop=%d:%d:%d:%d" % (cw, ch, x0, y0)
    r = subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", "%.3f" % t, "-i", master,
         "-ss", "%.3f" % t, "-i", cand, "-filter_complex",
         "[0:v]%s,drawbox=color=0x00ff00:t=3[a];[1:v]%s,drawbox=color=0x00ff00:t=3[b];"
         "[a][b]hstack" % (crop, crop),
         "-frames:v", "1", dest], capture_output=True, timeout=180)
    return r.returncode == 0 and os.path.exists(dest)


def heading_check(master, cand, zones_path, samples=SAMPLES_DEFAULT):
    """The whole per-video test in one call -- this is what qc_batch.py uses.

    Returns {"verdict", "note", "zones"}.  Verdicts:
      HEADING-OK          every heading zone changed
      HEADING-EN          a heading zone did not change but another zone did
                          -> body translated, heading shipped English
      HEADING-EN-TOTAL    a heading zone did not change and nothing else did
                          -> the whole video is still English
      NO-HEADING-ZONE / NO-ZONES / UNREADABLE-MASTER / UNREADABLE-CANDIDATE /
      SIZE-MISMATCH       the check could not run -- a hole in the net, which
                          the caller must treat as blocking, never as a pass
    """
    if not zones_path or not os.path.exists(zones_path):
        return {"verdict": "NO-ZONES", "note": "no zone file", "zones": []}
    doc = json.load(open(zones_path, encoding="utf-8"))
    mw, mh, mdur = probe(master)
    if not mw or not mdur:
        return {"verdict": "UNREADABLE-MASTER", "note": master, "zones": []}
    cw, ch, cdur = probe(cand)
    if not cw or not cdur:
        return {"verdict": "UNREADABLE-CANDIDATE",
                "note": "truncated / no moov atom", "zones": []}
    if (cw, ch) != (mw, mh):
        return {"verdict": "SIZE-MISMATCH",
                "note": "%dx%d vs master %dx%d" % (cw, ch, mw, mh), "zones": []}
    zones = classify(doc, mw, mh)
    if not any(z["cls"] == "heading" for z in zones):
        return {"verdict": "NO-HEADING-ZONE",
                "note": "all zones are lockup", "zones": []}

    ts = sample_times(min(mdur, cdur), samples)
    res = measure(cached_frames(master, ts, mw, mh),
                  grab_many(cand, ts, mw, mh), zones, ts)
    heads = [r for r in res if r["cls"] == "heading"]
    others = [r for r in res if r["cls"] != "lockup"]
    dead = [r for r in heads if not r["changed"] and r["frames"]]
    if not dead:
        return {"verdict": "HEADING-OK", "note": "", "zones": res}
    worst = min(dead, key=lambda r: r["metric_median"])
    note = "heading '%s' unchanged on %d/%d frames (median in-zone %.2f, thr %.1f)" % (
        worst["zone"][:32].strip(), worst["frames"] - worst["hits"],
        worst["frames"], worst["metric_median"], IN_MEAN_MIN)
    changed_any = any(r["changed"] for r in others)
    return {"verdict": "HEADING-EN" if changed_any else "HEADING-EN-TOTAL",
            "note": note, "zones": res}


def cross_language_check(langs, zones_path, samples=SAMPLES_DEFAULT):
    """Substitute check for comps the client's export set has no master for.

    Without an EN master there is nothing to compare a render against -- and
    "cannot be checked" is how English headings survived four review rounds.
    But six language versions of one comp are six comparisons we DO have: if
    a heading zone is pixel-identical in every language, that text was never
    localized (it is either untranslated or untranslatable).  That is exactly
    how the stale OEM FR/NL renders were spotted -- their files were
    byte-identical across languages.

    Weaker than an EN comparison and it says so: it cannot tell an
    untranslated heading from one that is legitimately the same in every
    language (a product name).  It is evidence, not a verdict.

    langs: [(lang, path), ...]  ->  dict with "identical_bytes" and the
    heading zones that never differ between any language pair.
    """
    out = {"languages": [l for l, _ in langs], "identical_bytes": False,
           "same_all_langs": [], "differs": [], "note": ""}
    if len(langs) < 2:
        out["note"] = "only one language rendered -- no cross-check possible"
        return out
    digests = {}
    for lang, p in langs:
        h = hashlib.sha1()
        with open(p, "rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                h.update(chunk)
        digests[lang] = h.hexdigest()
    if len(set(digests.values())) == 1:
        out["identical_bytes"] = True
        out["note"] = ("all %d language files are byte-identical -- this comp "
                       "was never localized" % len(langs))
        return out

    if not os.path.exists(zones_path):
        out["note"] = "no zone file -- byte comparison only"
        return out
    doc = json.load(open(zones_path, encoding="utf-8"))
    ref_lang, ref_path = langs[0]
    rw, rh, rdur = probe(ref_path)
    if not rw or not rdur:
        out["note"] = "reference render unreadable"
        return out
    zones = classify(doc, rw, rh)
    heads = [i for i, z in enumerate(zones) if z["cls"] == "heading"]
    if not heads:
        out["note"] = "no heading zone"
        return out
    ts = sample_times(rdur, samples)
    ref = cached_frames(ref_path, ts, rw, rh)
    changed_any = {i: False for i in heads}
    for lang, p in langs[1:]:
        cw, ch, cdur = probe(p)
        if (cw, ch) != (rw, rh) or not cdur:
            continue
        res = measure(ref, grab_many(p, ts, rw, rh), zones, ts)
        for i in heads:
            if res[i]["changed"]:
                changed_any[i] = True
    for i in heads:
        rec = {"zone": zones[i]["name"], "box": list(zones[i]["box"])}
        (out["differs"] if changed_any[i] else out["same_all_langs"]).append(rec)
    out["note"] = ("reference %s; %d heading zone(s) identical in every "
                   "language" % (ref_lang, len(out["same_all_langs"])))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--masters", default=MASTERS)
    ap.add_argument("--outdir", default=OUTDIR)
    ap.add_argument("--samples", type=int, default=SAMPLES_DEFAULT)
    ap.add_argument("--comps", nargs="*", default=[])
    ap.add_argument("--langs", nargs="*", default=[])
    ap.add_argument("--explain", action="store_true",
                    help="print the zone classification per comp and exit")
    ap.add_argument("--no-evidence", action="store_true")
    ap.add_argument("--no-cross", action="store_true",
                    help="skip the cross-language fallback for comps that "
                         "have no EN master")
    ap.add_argument("--evidence-max", type=int, default=80)
    ap.add_argument("--out", default=REPORT)
    a = ap.parse_args()

    # Imported here, not at module scope: qc_batch imports THIS module for
    # heading_check(), so a top-level import back would be a cycle.
    from qc_batch import master_index, find_master
    idx = master_index(a.masters)

    # ---- what to check: every localized render on disk, grouped by comp
    jobs = {}
    for lang in sorted(os.listdir(a.outdir)):
        d = os.path.join(a.outdir, lang)
        if not os.path.isdir(d):
            continue
        if a.langs and lang.upper() not in [x.upper() for x in a.langs]:
            continue
        for f in sorted(os.listdir(d)):
            if not f.endswith(".mp4"):
                continue
            stem = os.path.splitext(f)[0]
            comp = LANG_RE.sub("", stem)
            if a.comps and comp not in a.comps:
                continue
            jobs.setdefault(comp, []).append((lang, os.path.join(d, f)))

    if a.explain:
        for comp in sorted(jobs):
            zp = os.path.join(ZONES, comp + ".json")
            if not os.path.exists(zp):
                print("== %-52s NO ZONE FILE" % comp)
                continue
            doc = json.load(open(zp, encoding="utf-8"))
            for z in classify(doc, doc["width"], doc["height"]):
                print("%-8s %-52.52s y%5d %-30.30s %s"
                      % (z["cls"], comp, z["box"][0], z["path"], z["name"][:44]))
        return 0

    heading_en, heading_en_total, body_en = [], [], []
    ok, no_zone, no_master, errors = [], [], [], []
    per_video, checked = {}, 0
    evidence_done = 0
    os.makedirs(EVIDENCE, exist_ok=True)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)

    for comp in sorted(jobs):
        langs = jobs[comp]
        zp = os.path.join(ZONES, comp + ".json")
        master = find_master(idx, comp)
        if not master:
            # No EN master to compare against -- fall back to the six language
            # versions checked against EACH OTHER, so these are never left
            # silently unverified.
            cx = ({"note": "cross-check skipped (--no-cross)"} if a.no_cross
                  else cross_language_check(langs, zp, a.samples))
            no_master += [dict({"comp": comp, "lang": l}, **cx) for l, _ in langs]
            continue
        for lang, path in langs:
            chk = heading_check(master, path, zp, a.samples)
            v, res = chk["verdict"], chk["zones"]
            if v in ("NO-ZONES", "NO-HEADING-ZONE"):
                no_zone.append({"comp": comp, "lang": lang, "why": chk["note"]})
                continue
            if v in ("UNREADABLE-MASTER", "UNREADABLE-CANDIDATE",
                     "SIZE-MISMATCH"):
                errors.append({"comp": comp, "lang": lang, "file": path,
                               "why": "%s: %s" % (v.lower(), chk["note"])})
                continue
            checked += 1
            per_video["%s|%s" % (comp, lang)] = res

            others = [r for r in res if r["cls"] != "lockup"]
            dead_heads = [r for r in res
                          if r["cls"] == "heading" and not r["changed"] and r["frames"]]
            dead_body = [r for r in others
                         if r["cls"] == "body" and not r["changed"] and r["frames"]]

            def rec(r):
                return {"comp": comp, "lang": lang, "zone": r["zone"],
                        "path": r["path"], "metric": r["metric"],
                        "metric_median": r["metric_median"],
                        "metric_fullbox": r["metric_fullbox"],
                        "exclusive": r["exclusive"],
                        "frames": r["frames"], "hits": r["hits"],
                        "box": r["box"], "evidence_png": None}

            if v == "HEADING-EN":
                for r in dead_heads:
                    heading_en.append(rec(r))
            elif v == "HEADING-EN-TOTAL":
                for r in dead_heads:
                    heading_en_total.append(rec(r))
            else:
                ok.append({"comp": comp, "lang": lang})
            for r in dead_body:
                body_en.append(rec(r))

            # ---- evidence: crop the first dead heading, EN | localized
            if not a.no_evidence and dead_heads and evidence_done < a.evidence_max:
                r = dead_heads[0]
                safe = re.sub(r"[^0-9A-Za-z._-]+", "_", "%s_%s" % (comp, lang))
                dest = os.path.join(EVIDENCE, safe + ".png")
                t = r["best_t"] if r["best_t"] is not None else 1.0
                if evidence_png(master, path, r["box"], t, dest):
                    evidence_done += 1
                    for lst in (heading_en, heading_en_total):
                        for e in lst:
                            if e["comp"] == comp and e["lang"] == lang \
                                    and e["evidence_png"] is None:
                                e["evidence_png"] = os.path.relpath(dest, BASE)

    doc = {"generated_by": "scripts/audit_headings.py",
           "rule": ("per-zone qc_generic in-zone metric vs EN master, scored on "
                    "the zone's exclusive pixels (bbox minus other zones) when "
                    ">=%d%% survives; a zone is CHANGED when "
                    "|diff|.max(rgb).mean() > %.1f on >= max(2,n/3) sampled "
                    "frames" % (EXCL_MIN * 100, IN_MEAN_MIN)),
           "samples": a.samples,
           "checked": checked,
           "counts": {"heading_en": len(heading_en),
                      "heading_en_total": len(heading_en_total),
                      "body_en": len(body_en), "ok": len(ok),
                      "no_zone_data": len(no_zone), "no_master": len(no_master),
                      "errors": len(errors)},
           "heading_en": heading_en,
           "heading_en_total": heading_en_total,
           "body_en": body_en,
           "ok": ok,
           "no_zone_data": no_zone,
           "no_master": no_master,
           "errors": errors,
           "zone_metrics": per_video}
    with open(a.out, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=1, ensure_ascii=False)

    print("audit_headings: %d video(s) checked" % checked)
    print("  HEADING-EN        %3d" % len(heading_en))
    print("  HEADING-EN-TOTAL  %3d" % len(heading_en_total))
    print("  body-zone EN      %3d (noisy: includes untranslatable text)"
          % len(body_en))
    print("  no zone data      %3d | no EN master %3d | errors %3d"
          % (len(no_zone), len(no_master), len(errors)))
    print("  -> %s ; %d evidence png(s) in %s"
          % (a.out, evidence_done, EVIDENCE))
    return 0


if __name__ == "__main__":
    sys.exit(main())
