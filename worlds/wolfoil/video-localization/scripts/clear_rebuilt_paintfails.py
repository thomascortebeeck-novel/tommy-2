"""Open the paint gate for headings the rebuild actually rebuilt.

WHY THIS EXISTS.  ae_rebuild_outline_headings.jsx re-letters the outlined
headings and is supposed to clear the matching PAINTFAIL| lines from the apply
report it read.  On the 16 Aug run that rewrite silently did nothing: the
E-PULSE projects came out rebuilt (rebuilt=9, failed=0, in all six languages,
geometry within a third of a pixel of the master) while the reports gating them
still carried every PAINTFAIL line, stamped 15 Aug 02:25 against a project
stamped 16 Aug 04:57.  drop_paintfail_jobs.py then dropped all 36 jobs and the
run logged "the rebuild did not clear the gate" -- which read like a total
failure and was the opposite: the work was done and unreachable.

THE EVIDENCE IS THE REBUILD'S OWN REPORT, NOT THIS SCRIPT'S OPTIMISM.  Only a
(comp, lang) that appears in a `REBUILT|` line gets its PAINTFAIL cleared.  A
`REBUILD-SKIP|` -- the rebuild refusing rather than re-drawing English -- is
left standing, because that comp really would ship English.  Nothing here
decides a heading is fine; it only propagates a decision the rebuild already
made and recorded.

    python scripts/clear_rebuilt_paintfails.py [run-logs/finishch_...] [--apply]

Dry run by default.  Originals are copied to ae-work/apply/_pre_gateclear_<ts>/
before anything is written.
"""
import datetime
import glob
import os
import re
import shutil
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
REPORTS = os.path.join(BASE, "ae-work", "apply")
NAME_RE = re.compile(r"rebuild_(?P<proj>.+)_(?P<lang>NL|FR|ES|IT|DE|RU)\.txt$")


def rebuilt_pairs(run_dir):
    """{(project, lang): {comp, ...}} the rebuild reports as re-lettered."""
    done = {}
    for rp in sorted(glob.glob(os.path.join(run_dir, "rebuild_*.txt"))):
        m = NAME_RE.match(os.path.basename(rp))
        if not m:
            continue
        key = (m.group("proj"), m.group("lang"))
        for line in open(rp, encoding="utf-8", errors="replace"):
            if not line.startswith("REBUILT|"):
                continue
            # REBUILT|<title precomp>|masks|verts|fx|dL|dT|dW|dH|<words>|<comps>|<source>
            comps = line.rstrip("\n").split("|")[-2]
            for c in comps.split("+"):
                c = c.strip()
                if c:
                    done.setdefault(key, set()).add(c)
    return done


def main():
    args = [a for a in sys.argv[1:] if a != "--apply"]
    write = "--apply" in sys.argv
    runs = sorted(glob.glob(os.path.join(BASE, "run-logs", "finishch_*")))
    run_dir = args[0] if args else (runs[-1] if runs else None)
    if not run_dir or not os.path.isdir(run_dir):
        sys.exit("no rebuild run directory found")
    print("rebuild run:", os.path.basename(run_dir))

    done = rebuilt_pairs(run_dir)
    if not done:
        sys.exit("no REBUILT| lines in that run -- nothing to clear")

    backup = os.path.join(REPORTS, "_pre_gateclear_" +
                          datetime.datetime.now().strftime("%Y%m%d_%H%M%S"))
    total_cleared = total_kept = 0
    for (proj, lang), comps in sorted(done.items()):
        rp = os.path.join(REPORTS, "%s_%s_report.txt" % (proj, lang))
        if not os.path.exists(rp):
            print("  %s %s: NO REPORT at %s" % (proj, lang, rp))
            continue
        lines = open(rp, encoding="utf-8", errors="replace").read().split("\n")
        keep, cleared, kept = [], [], []
        for line in lines:
            if line.startswith("PAINTFAIL|"):
                comp = line.split("|")[1].strip()
                if comp in comps and "OUTLINEART" in line:
                    cleared.append(comp)
                    continue
                kept.append(comp)
            keep.append(line)

        # The PAINTWARN summary counts those lines.  Left alone it would claim
        # 6 unreachable layers above 0 PAINTFAIL lines -- a report that
        # contradicts itself is worse than one that is merely stale.
        out = []
        for line in keep:
            if line.startswith("PAINTWARN") and cleared:
                if not kept:
                    continue
                line = re.sub(r"^PAINTWARN \d+ layer",
                              "PAINTWARN %d layer" % len(kept), line)
            out.append(line)

        print("  %-24s %s  cleared=%-3d still held=%-3d %s"
              % (proj, lang, len(cleared), len(kept),
                 ",".join(sorted(set(kept))) if kept else ""))
        total_cleared += len(cleared)
        total_kept += len(kept)
        if write and cleared:
            os.makedirs(backup, exist_ok=True)
            shutil.copy2(rp, os.path.join(backup, os.path.basename(rp)))
            with open(rp, "w", encoding="utf-8") as fh:
                fh.write("\n".join(out))

    print("\ntotal: %d PAINTFAIL line(s) cleared, %d still held"
          % (total_cleared, total_kept))
    if write:
        print("originals in", backup)
    else:
        print("DRY RUN -- re-run with --apply to write")
    return 0


if __name__ == "__main__":
    sys.exit(main())
