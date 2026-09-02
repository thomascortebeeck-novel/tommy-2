#!/usr/bin/env python3
"""run_dump_enable.py LANG [--frozen] -- dump the in-scope comps' text layers.

Drives dump_enable_r2.jsx through `AfterFX.exe -r` and waits on the done-file,
the same exchange run_localize.py uses. Comp names come from the round-2 scope
file, so the dump covers exactly what is being edited and nothing approved.

    python 01_work/scripts/run_dump_enable.py DE
    python 01_work/scripts/run_dump_enable.py DE --frozen   # the v1 baseline

Writes 01_work/dump_{LANG}_{cur,frozen}.json.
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

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(REPO)
WORK = os.path.join(REPO, "01_work")
AE = r"C:\Program Files\Adobe\Adobe After Effects 2025\Support Files\AfterFX.exe"


def ae_exe():
    if os.path.exists(AE):
        return AE
    base = r"C:\Program Files\Adobe"
    for d in sorted(os.listdir(base), reverse=True):
        p = os.path.join(base, d, "Support Files", "AfterFX.exe")
        if os.path.exists(p):
            return p
    raise SystemExit("AfterFX.exe not found")


def main():
    lang = sys.argv[1].upper()
    frozen = "--frozen" in sys.argv
    tag = "frozen" if frozen else "cur"

    comps = []
    scope = os.path.join(WORK, "scope", "enable_r2_%s.txt" % lang)
    with io.open(scope, encoding="utf-8") as fh:
        for ln in fh:
            ln = ln.strip()
            if not ln or ln.startswith("#"):
                continue
            mp4 = ln.split("|")[-1]
            comps.append(mp4[:-4] if mp4.lower().endswith(".mp4") else mp4)

    aep = "%s_WL_AMF_2026_360 Tree_Enable pillar%s.aep" % (
        lang, "_frozen_0827" if frozen else "")
    out_rel = "01_work/dump_%s_%s.json" % (lang, tag)
    job = {"aep": aep, "comps": comps, "out": out_rel}
    with io.open(os.path.join(WORK, "enable_dump_job.json"), "w", encoding="utf-8") as fh:
        fh.write(json.dumps(job, ensure_ascii=False, indent=1))

    done = os.path.join(WORK, "enable_dump_out.txt.done")
    for p in (done, os.path.join(WORK, out_rel.split("/", 1)[1])):
        if os.path.exists(p):
            os.remove(p)

    jsx = os.path.join(WORK, "scripts", "dump_enable_r2.jsx")
    print("%s %s: %d comp(s) -> %s" % (lang, tag, len(comps), out_rel))
    subprocess.Popen([ae_exe(), "-r", jsx])

    # A parse error returns instantly and never writes the done-file, so a
    # timeout here means "read enable_dump_out.txt / screenshot AE", not "retry".
    for _ in range(1200):
        if os.path.exists(done):
            break
        time.sleep(1)
    else:
        print("TIMEOUT - no done-file. Screenshot AE before assuming a wedge.")
        return 1
    with io.open(os.path.join(WORK, "enable_dump_out.txt"), encoding="utf-8") as fh:
        print(fh.read())
    return 0


if __name__ == "__main__":
    sys.exit(main())
