"""Print a make_jobs --include regex naming exactly the comps a rebuild fixed.

Re-rendering a whole deck after a heading rebuild wastes hours; re-rendering a
hand-typed list silently misses whatever the rebuild also repaired.  The
rebuild's own REBUILT| lines name every deliverable comp whose heading now
carries the translation, so the render scope is derived from them.

Prints nothing and exits 1 when the rebuild fixed nothing for that project --
which the caller must treat as "do not render", not as "render everything".

    python scripts/rebuilt_include.py <run-dir> <project>
"""
import glob
import os
import re
import sys


def main():
    if len(sys.argv) < 3:
        sys.exit(2)
    run_dir, proj = sys.argv[1], sys.argv[2]
    comps = set()
    for rp in glob.glob(os.path.join(run_dir, "rebuild_%s_*.txt" % proj)):
        for line in open(rp, encoding="utf-8", errors="replace"):
            if line.startswith("REBUILT|"):
                for c in line.rstrip("\n").split("|")[-2].split("+"):
                    c = c.strip()
                    if c:
                        comps.add(c)
    if not comps:
        return 1
    print("^(" + "|".join(re.escape(c) for c in sorted(comps)) + ")$")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
