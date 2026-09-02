#!/usr/bin/env python3
"""es_render_status.py - one-shot progress snapshot for the ES CONNECT re-render.

Everything the 15-minute update needs, in one call: how many of the 31 expected
comps are CURRENT (mp4 newer than the aep), the pace, the ETA, and the three
machine signals that have actually killed batches on this box - free disk,
free commit, and the purge watchdog's heartbeat.

Why a script and not a shell one-liner: the render paths contain '+' and spaces
(CONNECT_CAT+DATA_Range Analyzer), which bash globbing mangles - an earlier
attempt produced a screenful of `stat: cannot stat` instead of a status line.
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(WORK)
LANG = sys.argv[1] if len(sys.argv) > 1 else "ES"
OUT = os.path.join(REPO, "02_renders", LANG, "WL_CONNECT")
LOG = os.path.join(WORK, f"render_{LANG.lower()}_0826b.log")

# Thomas accepted these three on 2026-08-26 ("leave the other 3 as is"), so they
# are deliberately NOT re-rendered and their mp4s are older than the aep. The
# staleness rule would otherwise report them as outstanding for ever.
ACCEPTED_AS_IS = {"ES": {"API Feed_1", "API Feed_2", "API Feed_4"}}.get(LANG, set())
WD = os.path.join(WORK, "purge_watchdog.ps.log")

TOOLS = ["API Feed", "Market Analyzer", "Range Analyzer", "Reco Tool", "TecDoc"]
COUNTS = {"API Feed": 6, "Market Analyzer": 6, "Range Analyzer": 7,
          "Reco Tool": 5, "TecDoc": 7}


def aep_mtime():
    for f in os.listdir(os.path.join(REPO, "00_source", "aep_sources",
                                     "EN_WL_AMF_2026_360 Tree_Connect pillar Package")):
        if f.startswith(f"{LANG}_WL_AMF_2026") and f.endswith(".aep") \
                and "preSurgical" not in f:
            return os.path.getmtime(os.path.join(
                REPO, "00_source", "aep_sources",
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package", f))
    return None


def ps(cmd):
    try:
        # Under commit pressure Windows takes many seconds just to CREATE a
        # process - a 60 s timeout here reported "?" while the render was fine.
        return subprocess.run(["powershell", "-NoProfile", "-Command", cmd],
                              capture_output=True, text=True, timeout=240).stdout.strip()
    except Exception as e:
        return f"?({e})"


def main():
    aep = aep_mtime()
    expected = []
    for t in TOOLS:
        for i in range(1, COUNTS[t] + 1):
            expected.append(f"{t}_{i}")

    # renders live in per-tool subfolders (CONNECT_CAT+DATA_{Tool}/); index the
    # whole tree once rather than globbing per comp - '+' and spaces in these
    # paths are exactly what broke the shell version.
    files = {}
    for root, _dirs, names in os.walk(OUT):
        for n in names:
            files.setdefault(n, os.path.join(root, n))

    done, stale, missing, kept = [], [], [], []
    for comp in expected:
        hits = [n for n in files
                if n.endswith(".mp4") and n[:-4].endswith("_" + comp)]
        if not hits:
            missing.append(comp)
            continue
        m = os.path.getmtime(files[hits[0]])
        if comp in ACCEPTED_AS_IS:
            kept.append((comp, m))
        elif aep is None or m > aep:
            done.append((comp, m))
        else:
            stale.append((comp, m))
    target = len(expected) - len(kept)

    done.sort(key=lambda x: x[1])
    now = dt.datetime.now()
    print(f"=== {LANG} CONNECT re-render @ {now:%H:%M:%S} ===")
    if aep:
        print(f"aep saved {dt.datetime.fromtimestamp(aep):%H:%M:%S}")
    print(f"RENDERED {len(done)} of {target}   |   left {len(stale) + len(missing)}"
          + (f"   |   kept as-is {len(kept)}" if kept else ""))

    if done:
        t0 = done[0][1]
        prev = None
        for comp, m in done[-6:]:
            d = f"{(m - prev) / 60:5.1f} min" if prev else "     -   "
            prev = m
            print(f"  {dt.datetime.fromtimestamp(m):%H:%M:%S}  {comp:<22} {d}")
        prev = done[-1][1]
        # pace from the SECOND comp on: the first includes the AE startup cost
        if len(done) > 1:
            pace = (done[-1][1] - done[0][1]) / 60 / (len(done) - 1)
            left = target - len(done)
            eta = now + dt.timedelta(minutes=pace * left)
            print(f"  pace {pace:.1f} min/comp over the last {len(done) - 1}"
                  f"  ->  {left} left, ETA ~{eta:%H:%M}")
        idle = (now.timestamp() - prev) / 60
        print(f"  last finish {idle:.0f} min ago")

    # in-flight: a growing .m4v is the only honest liveness signal (aerender.exe
    # is just a launcher, so its CPU says nothing).
    m4v = [(f, os.path.getsize(p)) for f, p in files.items() if f.endswith(".m4v")]
    for f, s in m4v:
        print(f"  in flight: {f[-46:]}  {s / 1e6:.0f} MB")

    fails = []
    if os.path.exists(LOG):
        txt = open(LOG, "rb").read().decode("utf-8", "replace")
        fails = re.findall(r"^(FAIL.*)$", txt, re.M)
        if "ALL-RENDERS-FINISHED" in txt:
            print("  *** ALL-RENDERS-FINISHED in log ***")
    print(f"  FAIL lines: {len(fails)}")
    for f in fails[-5:]:
        print(f"    {f[:100]}")

    # pagefile ALLOCATION is reported too: free disk swinging by 15 GB with the
    # watchdog purging ~0 is Windows growing pagefile.sys, not a leak, and it is
    # what took the disk to 0 MB twice on 2026-08-25. Allocation >> PeakUsage is
    # the tell that the swing is speculative rather than real demand.
    print(ps(
        "$d=Get-PSDrive C; $os=Get-CimInstance Win32_OperatingSystem;"
        "$pf=Get-CimInstance Win32_PageFileUsage;"
        "$n=@(Get-Process aerender -EA SilentlyContinue).Count;"
        "'  disk {0:N0} GB free | commit free {1:N1} GB | RAM free {2:N1} GB | "
        "pagefile {3}/{4} GB alloc/peak | aerender {5}' -f "
        "($d.Free/1GB),($os.FreeVirtualMemory/1MB),($os.FreePhysicalMemory/1MB),"
        "[math]::Round($pf.AllocatedBaseSize/1024,1),[math]::Round($pf.PeakUsage/1024,1),$n"))

    if os.path.exists(WD):
        last = open(WD, encoding="utf-8", errors="replace").read().strip().splitlines()[-1]
        mm = re.search(r"(\d{2}):(\d{2}):(\d{2})", last)
        age = "?"
        if mm:
            hb = now.replace(hour=int(mm.group(1)), minute=int(mm.group(2)),
                             second=int(mm.group(3)))
            age = f"{(now - hb).total_seconds() / 60:.0f} min ago"
        # silence means DEAD, not idle - that is the whole point of the heartbeat
        print(f"  watchdog: {last[:70]}  ({age})")


if __name__ == "__main__":
    main()
