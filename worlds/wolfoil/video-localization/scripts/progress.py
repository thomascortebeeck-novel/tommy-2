"""Where are tonight's renders?  Read-only, safe while batches run.

    python scripts/progress.py

Covers the 11 Aug CH chain (which reports per-job into
renders/_render_report.txt and encodes into output/batch/<LANG>/) and the
WL chain that follows it (state in jobs_wl_connect_dedup_manifest.json).
NOTE: renders/_batch.log + batch_status.py belong to the OLD 10 Aug
orchestrator -- they are stale for this chain, do not read them for this.
"""
import glob
import json
import os
import time

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# v3.2 pass launched 12:14 12 Aug (caps re-assert + uppercase + row anchors
# + aside leading): only v3.2 mp4s count, renders begin after the ~35 min
# apply gate.
# v4 launched 14:37 12 Aug (round-4 rules + conformance gate); renders
# begin after the ~35 min apply gate.  Only v4 mp4s count.
CH_START = time.mktime((2026, 8, 12, 15, 10, 0, 0, 0, -1))
# 294 = 282 renderable + 12 injected 12 Aug ~12:35 (COOLANT_8 + E-PULSE LC
# COOLANT_13, all languages, moved to the head of the queue for Thomas).
CH_TOTAL = 294

done = [p for p in glob.glob(os.path.join(BASE, "output", "batch", "*", "*.mp4"))
        if os.path.getmtime(p) > CH_START]
print("Champion: %d of %d videos rendered" % (len(done), CH_TOTAL))
if done:
    per = {}
    for p in done:
        per[os.path.basename(os.path.dirname(p))] = \
            per.get(os.path.basename(os.path.dirname(p)), 0) + 1
    print("  per language:", " ".join("%s=%d" % kv for kv in sorted(per.items())))
    rate_h = (time.time() - CH_START) / 3600.0
    if len(done) > 5:
        eta_h = (CH_TOTAL - len(done)) * (rate_h / len(done))
        print("  pace: %.1f/h, ~%.1f h left" % (len(done) / rate_h, eta_h))

rep = os.path.join(BASE, "renders", "_render_report.txt")
if os.path.exists(rep):
    lines = open(rep, encoding="utf-8", errors="ignore").read().strip().splitlines()
    now = [l for l in lines if l.startswith("comp") or "rendered in" in l]
    if now:
        age = (time.time() - os.path.getmtime(rep)) / 60.0
        print("  current job (%s, %.0f min ago): %s"
              % ("live" if age < 20 else "STALLED?", age, now[0][5:80]))

wl_log = os.path.join(BASE, "run-logs", "chain_wl_2026-08-11.log")
wl_man = os.path.join(BASE, "jobs_wl_connect_dedup_manifest.json")
if os.path.exists(wl_man):
    st = json.load(open(wl_man, encoding="utf-8"))
    jobs = st.get("jobs", st)
    if isinstance(jobs, dict):
        jobs = list(jobs.values())
    n = sum(1 for j in jobs if isinstance(j, dict) and j.get("state") == "done")
    print("Wolf services: %d of 196 render jobs done" % n)
elif os.path.exists(wl_log):
    print("Wolf services: chain started, see run-logs/chain_wl_2026-08-11.log")
else:
    print("Wolf services: queued (starts when the Champion chain finishes)")
