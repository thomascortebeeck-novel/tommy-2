#!/usr/bin/env python3
"""Pre-flight: build every <project>_<LANG>.aep before any rendering starts.

`run_batch.py` applies text lazily, once per (project, language) as it meets
them.  That is right for a batch already known to be sound, but wrong as a
first move: an apply that fails -- a font that is not installed, a project that
will not open -- is then discovered after an AE launch, marked against a video,
and repeated for every other video in that language.  Applying everything first
turns half an hour into the whole answer: what got placed, what overflows, and
whether any run silently fell back to another typeface.

Rule 3 is the reason this refuses to be quiet.  A missing font does not throw;
it renders in Times New Roman and passes every other check.  So a non-zero
font-substituted count is a hard failure here, before it costs render hours.

    python scripts/apply_all.py --workbooks workbooks-client --langs NL,FR,ES,IT,DE,RU \
        --projects CH_e_pulse,CH_Product_Pro_Racing
    python scripts/apply_all.py --workbooks workbooks-client --force
"""
import argparse
import os
import re
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run_batch import BASE, SCRIPTS, run_ae            # noqa: E402

WORK = os.path.join(BASE, "ae-work")
SUMMARY_RE = re.compile(r"^SUMMARY\s+(.*)$", re.M)


def parse_report(path):
    """SUMMARY applied=N missed=N shrunk=N overflow=N font-substituted=N"""
    if not os.path.exists(path):
        return None
    txt = open(path, encoding="utf-8", errors="replace").read()
    m = SUMMARY_RE.search(txt)
    if not m:
        return None
    out = {}
    for pair in m.group(1).split():
        if "=" in pair:
            k, v = pair.split("=", 1)
            try:
                out[k] = int(v)
            except ValueError:
                out[k] = v
    out["overflow_lines"] = txt.count("\nOVERFLOW|")
    return out


def apply_one(workbooks, project, lang):
    r = subprocess.run([sys.executable, os.path.join(SCRIPTS, "make_apply.py"),
                        workbooks, lang, project],
                       capture_output=True, text=True)
    if r.returncode:
        return None, "make_apply: " + (r.stderr.strip().splitlines() or [""])[-1][:120]
    af = os.path.join(WORK, "apply", "%s_%s.txt" % (project, lang))
    if not os.path.exists(af):
        return None, "no apply file produced"
    rep = af.replace(".txt", "_report.txt")
    if os.path.exists(rep):
        os.remove(rep)                      # never read a stale report
    run_ae("ae_apply_workbook.jsx", {"AE_APPLY_FILE": af, "AE_APPLY_REPORT": rep})

    fit = os.path.join(WORK, "%s_%s__fit.aep" % (project, lang))
    dst = os.path.join(WORK, "%s_%s.aep" % (project, lang))
    if not os.path.exists(fit):
        return None, "AE produced no __fit.aep"
    # rule 1: headless AE will not overwrite, so it saves beside and we swap
    if os.path.exists(dst):
        os.remove(dst)
    os.rename(fit, dst)
    out = parse_report(rep)
    m = re.search(r"emphasis-lost=(\d+)", r.stdout or "")
    if out is not None and m and int(m.group(1)):
        out["emphasis-lost"] = int(m.group(1))
    return out, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workbooks", default="workbooks-client")
    ap.add_argument("--langs", default="NL,FR,ES,IT,DE,RU")
    ap.add_argument("--projects", default="CH_e_pulse,CH_Product_Pro_Racing,"
                                          "CH_Product_Coolant_Gear,"
                                          "CH_360Tree_Connect_pillar,"
                                          "WL_Connect_pillar")
    ap.add_argument("--force", action="store_true",
                    help="re-apply even where the .aep already exists")
    args = ap.parse_args()

    langs = [l.strip().upper() for l in args.langs.split(",") if l.strip()]
    projects = [p.strip() for p in args.projects.split(",") if p.strip()]

    print("%-28s %-4s %7s %7s %8s %6s" %
          ("project", "lang", "applied", "missed", "overflow", "subst"))
    rows, bad = [], []
    for project in projects:
        for lang in langs:
            dst = os.path.join(WORK, "%s_%s.aep" % (project, lang))
            if os.path.exists(dst) and not args.force:
                rep = parse_report(os.path.join(
                    WORK, "apply", "%s_%s_report.txt" % (project, lang)))
                print("%-28s %-4s %7s %7s %8s %6s   (kept)"
                      % (project[:28], lang,
                         (rep or {}).get("applied", "?"),
                         (rep or {}).get("missed", "?"),
                         (rep or {}).get("overflow", "?"),
                         (rep or {}).get("font-substituted", "?")))
                rows.append((project, lang, rep))
                continue
            t0 = time.time()
            rep, err = apply_one(args.workbooks, project, lang)
            if err:
                print("%-28s %-4s   FAILED  %s" % (project[:28], lang, err))
                bad.append((project, lang, err))
                continue
            subst = (rep or {}).get("font-substituted", 0)
            print("%-28s %-4s %7s %7s %8s %6s   %.0fs"
                  % (project[:28], lang, (rep or {}).get("applied", "?"),
                     (rep or {}).get("missed", "?"),
                     (rep or {}).get("overflow", "?"), subst,
                     time.time() - t0))
            rows.append((project, lang, rep))
            if subst:
                bad.append((project, lang,
                            "%d runs fell back to another font" % subst))
            rowmiss = (rep or {}).get("row-mismatch", 0)
            if rowmiss:
                bad.append((project, lang,
                            "%d layers do not occupy the EN design's rows"
                            % rowmiss))
            emph = (rep or {}).get("emphasis-lost", 0)
            if emph:
                bad.append((project, lang,
                            "%d layers lost EN's bold emphasis" % emph))
            boxclip = (rep or {}).get("box-clipped", 0)
            if boxclip:
                bad.append((project, lang,
                            "%d box-text layers still CLIP their copy "
                            "(invisible truncation)" % boxclip))
            shapewide = (rep or {}).get("shape-wide", 0)
            if shapewide:
                bad.append((project, lang,
                            "%d single-line layers wider than the EN span "
                            "(text can overrun backing artwork)" % shapewide))
            frameclip = (rep or {}).get("frame-clipped", 0)
            if frameclip:
                bad.append((project, lang,
                            "%d layers render past the comp frame edge"
                            % frameclip))
            rowgap = (rep or {}).get("row-gap", 0)
            if rowgap:
                bad.append((project, lang,
                            "%d rows crowd the row above -- accented capitals "
                            "reach past the cap height the master's leading "
                            "was drawn for (R9.6)" % rowgap))
            wordbrk = (rep or {}).get("word-broken", 0)
            if wordbrk:
                bad.append((project, lang,
                            "%d layers hold a word AE will break mid-word"
                            % wordbrk))
            paintfail = (rep or {}).get("paint-failed", 0)
            if paintfail:
                bad.append((project, lang,
                            "%d layers took a translation that cannot reach "
                            "the screen (would render ENGLISH)" % paintfail))

    tot = {}
    for _, _, rep in rows:
        for k, v in (rep or {}).items():
            if isinstance(v, int):
                tot[k] = tot.get(k, 0) + v
    print("\n%d project-languages ready" % len([r for r in rows if r[2]]))
    print("totals:", ", ".join("%s=%d" % (k, tot[k]) for k in sorted(tot)))
    if bad:
        print("\n%d PROBLEM(S) -- do not render until these are answered:" % len(bad))
        for p, l, e in bad:
            print("  %s %s: %s" % (p, l, e))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
