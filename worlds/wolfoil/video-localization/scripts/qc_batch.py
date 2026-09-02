#!/usr/bin/env python3
"""EN-comparison QC over a whole render batch (Thomas, 12 Aug).

For every localized render, compare against the client-approved EN master:
OUTSIDE the text zones the frames must match the EN design within encode
tolerance -- same animation, same icons, same artwork -- and INSIDE the
zones a change is expected (that is the translation).  One CSV row per
video, incremental (a state file skips videos already judged PASS), so the
same command can run repeatedly while a batch renders.

    python scripts/qc_batch.py                       # judge new renders
    python scripts/qc_batch.py --strict              # exit 1 on any non-PASS
    python scripts/qc_batch.py --recheck             # forget state, redo all

Verdicts: PASS | NEEDS-REVIEW | NO-CHANGE | HEADING-EN | HEADING-UNCHECKED |
NO-MASTER | NO-ZONES | ERROR.
NO-MASTER means the EN export set has no video of that comp name; NO-ZONES
means ae_qc_zones.jsx has not covered the comp yet.  Both are gaps in the
QC net and count as failures under --strict.

WHY THERE IS A SECOND, PER-ZONE PASS
------------------------------------
qc_generic's verdict is whole-video: it asks whether ANY text zone changed.
A video whose body translated while its heading layer silently rendered
English therefore came back PASS -- `EN_CH_E-PULSE MULTI E-ATF FLUID_7` NL
and `EN_CH_OEM SPECIFIC 5W30  C2_C3_0` NL both did, and both are visibly
English in the heading (13 Aug audit, run-logs/heading_audit.json).  So
every judged video now also goes through `audit_headings.heading_check`,
which applies the SAME in-zone metric PER ZONE, and a dead heading becomes
the blocking verdict `HEADING-EN`.  make_delivery.py needs no change: it
already ships only PASS or an explicit reviewed-OK override.

A heading check that cannot run (no heading zone, unreadable file, size
mismatch) turns a PASS into `HEADING-UNCHECKED` rather than leaving it --
a hole in the net blocks exactly like a defect, same rule as NO-ZONES.
"""
import argparse
import csv
import json
import os
import re
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import audit_headings                                       # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(BASE, "scripts")
OUTDIR = os.path.join(BASE, "output", "batch")
ZONES = os.path.join(BASE, "qc_zones")
REPORT = os.path.join(BASE, "delivery", "_reports", "qc_en_diff.csv")
STATE = os.path.join(BASE, "delivery", "_reports", "_qc_en_diff_state.json")
LANG_RE = re.compile(r"_(NL|FR|ES|IT|DE|RU)$")

# The incremental state caches PASS verdicts by (file, mtime).  A file that
# passed under an OLDER, weaker gate would then never be re-judged -- which is
# exactly how the two heading-EN videos kept their PASS.  The gate version is
# part of the cache key, so BUMPING THIS STRING re-judges the whole corpus.
GATE_VERSION = "2026-08-13-per-zone-heading"


# Our comp name vs the name the client's export set uses.  The designer
# renamed OEM SPECIFIC 80W90 -> PRO MTF 80W90 on 12 Aug: run-logs/
# adoption_report.json lists the comps under the new name and the master
# folder is "EN_CH_PRO MTF 80W-90 LS GL 5 ZF-N".  Our renders still carry the
# old comp name, so without this alias six finished videos read NO-MASTER and
# were never pixel-checked at all.  Prefix rewrite, applied lower-cased.
MASTER_ALIAS = [
    ("en_ch_oem specific 80w90_", "en_ch_pro mtf 80w90_"),
]


def master_index(root):
    idx = {}
    for dp, _dn, fn in os.walk(root):
        if "archive" in dp.lower():
            continue                      # designers' old versions
        for f in fn:
            if f.lower().endswith((".mp4", ".mov")):
                idx.setdefault(os.path.splitext(f)[0].lower(), os.path.join(dp, f))
    return idx


def find_master(idx, comp):
    """Exact name first, then the renamed-comp aliases above."""
    key = comp.lower()
    hit = idx.get(key)
    if hit:
        return hit
    for old, new in MASTER_ALIAS:
        if key.startswith(old):
            hit = idx.get(new + key[len(old):])
            if hit:
                return hit
    return None


def judge(master, cand, zones, samples):
    r = subprocess.run(
        [sys.executable, os.path.join(SCRIPTS, "qc_generic.py"),
         "--ref", master, "--cand", cand, "--zones", zones,
         "--samples", str(samples)],
        capture_output=True, text=True, timeout=300)
    out = r.stdout or ""
    verdict = "ERROR"
    if "RESULT: PASS" in out:
        verdict = "PASS"
    elif "NO CHANGE DETECTED" in out:
        verdict = "NO-CHANGE"          # nothing differs inside any text zone:
    elif "RESULT:" in out:             # the translation never applied
        verdict = "NEEDS-REVIEW"
    worst = ""
    means = re.findall(r"outside mean=\s*([0-9.]+)\s+p99\.9=\s*(\d+)", out)
    if means:
        worst = "out_mean<=%.2f p999<=%s" % (
            max(float(a) for a, _ in means), max(int(b) for _, b in means))
    note = (r.stderr or "").strip().splitlines()[-1][:80] if r.returncode and not out else ""

    # ---- second pass: the same metric, per zone (see module docstring)
    try:
        hv = audit_headings.heading_check(master, cand, zones)
    except Exception as e:                       # never fail open
        hv = {"verdict": "HEADING-ERROR", "note": str(e)[:60]}
    h = hv["verdict"]
    if h == "HEADING-EN":
        verdict, note = "HEADING-EN", hv["note"]
    elif h == "HEADING-EN-TOTAL":
        # the whole video is still English; NO-CHANGE already says so and
        # already blocks, so keep it -- but never leave this as a PASS.
        if verdict == "PASS":
            verdict = "HEADING-EN"
        note = ("heading-en-total; " + hv["note"])[:160]
    elif h != "HEADING-OK":
        if verdict == "PASS":
            verdict = "HEADING-UNCHECKED"
        note = ("%s: %s" % (h, hv["note"]))[:160]
    return verdict, worst, note


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--masters",
                    default=os.path.join(BASE, "packages", "EN-masters"))
    ap.add_argument("--samples", type=int, default=6)
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--recheck", action="store_true")
    ap.add_argument("--since", default=None,
                    help='only judge mp4s newer than "YYYY-MM-DD HH:MM"')
    ap.add_argument("--only", default=None,
                    help="judge only comps whose name contains this substring "
                         "(case-insensitive); rows for every other video are "
                         "carried over from the existing CSV, so a long sweep "
                         "can be run in chunks")
    a = ap.parse_args()

    since = time.mktime(time.strptime(a.since, "%Y-%m-%d %H:%M")) if a.since else 0
    state = {}
    if not a.recheck and os.path.exists(STATE):
        state = json.load(open(STATE, encoding="utf-8"))
    idx = master_index(a.masters)
    if not idx:
        sys.exit("no EN masters under %s" % a.masters)

    # Walk grouped by COMP, not by language folder: one EN master serves six
    # languages, and the heading pass decodes it once per group instead of
    # six times (audit_headings._FRAME_CACHE).
    todo = []
    for lang in sorted(os.listdir(OUTDIR)):
        d = os.path.join(OUTDIR, lang)
        if not os.path.isdir(d):
            continue
        for f in sorted(os.listdir(d)):
            if not f.endswith(".mp4"):
                continue
            stem = os.path.splitext(f)[0]
            todo.append((LANG_RE.sub("", stem),
                         (LANG_RE.search(stem) or [None, "?"])[1],
                         os.path.join(d, f)))

    # Rows already on disk, so a chunked or interrupted sweep keeps what it
    # had.  A judgement that costs ~15 s of ffmpeg must not be thrown away
    # because the run was killed before the single write at the end -- that
    # happened twice on 13 Aug and cost two full sweeps.
    prior = {}
    if os.path.exists(REPORT):
        for row in csv.DictReader(open(REPORT, encoding="utf-8")):
            prior[(row["comp"], row["lang"])] = (
                row["comp"], row["lang"], row["verdict"],
                row.get("outside_stats", ""), row.get("note", ""))
    live = {(c, l) for c, l, _ in todo}
    prior = {k: v for k, v in prior.items() if k in live}   # drop deleted mp4s

    def flush(judged):
        os.makedirs(os.path.dirname(REPORT), exist_ok=True)
        merged = dict(prior)
        merged.update(judged)
        tmp = REPORT + ".tmp"
        with open(tmp, "w", newline="", encoding="utf-8") as fh:
            wr = csv.writer(fh)
            wr.writerow(["comp", "lang", "verdict", "outside_stats", "note"])
            wr.writerows([merged[k] for k in sorted(merged)])
        os.replace(tmp, REPORT)                 # never a half-written report
        json.dump(state, open(STATE, "w", encoding="utf-8"))
        return merged

    judged, bad, new = {}, [], 0
    for comp, lang, path in sorted(todo):
        if a.only and a.only.lower() not in comp.lower():
            continue
        if os.path.getmtime(path) < since:
            continue
        if time.time() - os.path.getmtime(path) < 90:
            continue          # still being written -- judge next sweep
        skey = "%s|%d|%s" % (path, int(os.path.getmtime(path)), GATE_VERSION)
        if state.get(skey) == "PASS":
            judged[(comp, lang)] = (comp, lang, "PASS", "(cached)", "")
            continue
        master = find_master(idx, comp)
        zones = os.path.join(ZONES, comp + ".json")
        if not master:
            v, w, n = "NO-MASTER", "", ""
        elif not os.path.exists(zones):
            v, w, n = "NO-ZONES", "", ""
        else:
            try:
                v, w, n = judge(master, path, zones, a.samples)
            except Exception as e:
                v, w, n = "ERROR", "", str(e)[:80]
        new += 1
        state[skey] = v
        judged[(comp, lang)] = (comp, lang, v, w, n)
        if v != "PASS":
            bad.append((comp, lang, v, n))
            print("QCFAIL %s %s %s %s" % (comp, lang, v, n))
        if new % 10 == 0:
            flush(judged)

    rows = list(flush(judged).values())
    n_pass = sum(1 for r in rows if r[2] == "PASS")
    print("qc_batch: %d judged (%d new), %d PASS, %d flagged -> %s"
          % (len(rows), new, n_pass, len(rows) - n_pass, REPORT))
    return 1 if (a.strict and len(rows) - n_pass) else 0


if __name__ == "__main__":
    sys.exit(main())
