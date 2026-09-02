"""What did the 16 Aug rebuild actually achieve, per project and language?

The rebuild reports are the only honest record: `REBUILT|` lines name the
deliverable comps whose heading now carries the translation, `REBUILD-SKIP|`
lines name the ones it refused rather than re-draw in English.

This exists because the run LOOKED like a total failure -- phase 2 dropped all
48 jobs and logged "the rebuild did not clear the gate" -- while the reports
say E-PULSE rebuilt 9 headings per language and only Pro Racing was refused.
The projects were fixed; the apply reports that gate them were never updated.
"""
import os
import re
import sys
import glob
import collections

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]

run = sys.argv[1] if len(sys.argv) > 1 else sorted(glob.glob(os.path.join(BASE, "run-logs", "finishch_*")))[-1]
print("run:", os.path.basename(run), "\n")

for rp in sorted(glob.glob(os.path.join(run, "rebuild_*.txt"))):
    m = re.match(r"rebuild_(.+)_([A-Z]{2})\.txt$", os.path.basename(rp))
    if not m:
        continue
    proj, lang = m.group(1), m.group(2)
    rebuilt, skipped = [], []
    for line in open(rp, encoding="utf-8", errors="replace"):
        if line.startswith("REBUILT|"):
            f = line.rstrip("\n").split("|")
            rebuilt.append((f[-2], f[-1]))          # deliverable comps, source
        elif line.startswith("REBUILD-SKIP|"):
            f = line.rstrip("\n").split("|")
            skipped.append(f[-1])                    # the English wording
    print(f"{proj:24} {lang}  rebuilt={len(rebuilt):<3} skipped={len(skipped)}")
    for comps, src in rebuilt:
        for c in comps.split("+"):
            print(f"      OK   {c}   [{src}]")
    for s in collections.Counter(skipped).items():
        print(f"      SKIP {s[0]}  x{s[1]}")
    print()
