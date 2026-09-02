#!/usr/bin/env python3
"""run_apply_enable.py [--go] -- drive apply_enable_edits.jsx over enable_edits.json.

Dry by default: the spec's own "dryRun" is forced true unless --go is passed, so
the safe thing is what happens when you forget the flag. Prints the JSX log and
exits non-zero if anything was SKIPPED or REFUSED - a refusal here is the
word-preservation guard doing its job, not a transient error to retry past.
"""
import io
import json
import os
import subprocess
import sys
import time

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JOB = os.path.join(WORK, "enable_edits.json")
OUT = os.path.join(WORK, "enable_edits_out.txt")


def ae_exe():
    base = r"C:\Program Files\Adobe"
    for d in sorted(os.listdir(base), reverse=True):
        p = os.path.join(base, d, "Support Files", "AfterFX.exe")
        if os.path.exists(p):
            return p
    raise SystemExit("AfterFX.exe not found")


def main():
    go = "--go" in sys.argv
    with io.open(JOB, encoding="utf-8") as fh:
        spec = json.load(fh)
    spec["dryRun"] = not go
    with io.open(JOB, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(spec, ensure_ascii=False, indent=1))

    for p in (OUT, OUT + ".done"):
        if os.path.exists(p):
            os.remove(p)
    print("%s: %d edit(s), %s" % (spec["lang"], len(spec["edits"]),
                                  "APPLYING" if go else "dry run"))
    subprocess.Popen([ae_exe(), "-r",
                      os.path.join(WORK, "scripts", "apply_enable_edits.jsx")])
    for _ in range(900):
        if os.path.exists(OUT + ".done"):
            break
        time.sleep(1)
    else:
        print("TIMEOUT - no done-file. Screenshot AE; a JSX parse error returns "
              "instantly and its modal blocks every later -r call.")
        return 2
    with io.open(OUT, encoding="utf-8") as fh:
        txt = fh.read()
    print(txt)
    bad = [l for l in txt.split("\n") if l.startswith(("SKIP", "REFUSE", "ERROR"))]
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
